/**
 * Member sign-in, session token issuance, and session revocation helpers.
 *
 * Security design:
 * - New raw session tokens are returned once to the browser; only their SHA-256
 *   hash is persisted in `authSessions`. Legacy plaintext sessions remain valid
 *   only until their existing 30-day expiry.
 * - Signing in automatically claims any prior guest reservations matching the verified email
 *   and applies staff/admin role promotions only from server-trusted invites or `ADMIN_BOOTSTRAP_EMAILS`.
 */
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import {
  deriveNameFromEmail,
  isMemberDeletedOrDisabled,
  pickDefaultAvatarId,
  resolveMemberInviteState,
  sanitizeDisplayName,
  splitFullName,
} from "./authHelpers";
import {
  canEnterStaffPortal,
  formatRateLimitError,
  getActiveLockoutRetrySec,
  recordDeniedStaffLogin,
  type AuthPortal,
} from "./authRateLimit";
import { generateRandomHex } from "../security/crypto";
import {
  hashAuthSessionToken,
  tagAuthSessionTokenHash,
} from "./authSessionTokens";
import { claimGuestReservationsByEmail } from "./guestClaimDb";
import {
  isBootstrapAdminEmail,
  normalizeMemberRole,
  type MemberRole,
} from "./rbac";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type MemberGender = "male" | "female" | "prefer-not-to-say";
type AvatarStyle = "face" | "initials";

interface MemberSignInPatch {
  favoriteDishIds?: Array<string>;
  googleSub?: string;
  authProvider?: "google" | "email";
  role?: MemberRole;
  roleUpdatedAtMs?: number;
  invitePendingClaim?: boolean;
  invitedRole?: MemberRole | undefined;
  invitedAtMs?: number | undefined;
}

export async function upsertMemberAndCreateSession(
  ctx: MutationCtx,
  params: {
    readonly email: string;
    readonly name?: string;
    readonly provider: "google" | "email";
    readonly googleSub?: string;
    readonly guestFavorites?: ReadonlyArray<string>;
    readonly portal?: AuthPortal;
  },
) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const now = Date.now();
  const guestFavs = params.guestFavorites ?? [];
  const shouldBootstrapAdmin = isBootstrapAdminEmail(normalizedEmail);

  const existing = await ctx.db
    .query("members")
    .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
    .unique();

  if (existing && isMemberDeletedOrDisabled(existing)) {
    return {
      ok: false as const,
      errorEn: "This account has been disabled. Please contact management.",
      errorAr: "تم تعطيل هذا الحساب. يرجى التواصل مع الإدارة.",
    };
  }

  if (params.portal === "staff") {
    const lockoutSec = await getActiveLockoutRetrySec(
      ctx,
      `staff_denied:${normalizedEmail}`,
      now,
    );
    if (lockoutSec > 0) {
      return formatRateLimitError(lockoutSec);
    }
    const existingInvite = existing
      ? resolveMemberInviteState(existing, now)
      : { status: "none" as const };
    const existingRole = existing
      ? normalizeMemberRole(existing.role)
      : undefined;
    if (
      !canEnterStaffPortal({
        isBootstrapAdmin: shouldBootstrapAdmin,
        existingRole,
        activeInviteRole:
          existingInvite.status === "active"
            ? existingInvite.invitedRole
            : undefined,
      })
    ) {
      return recordDeniedStaffLogin(ctx, {
        email: normalizedEmail,
        actorName: existing?.name ?? params.name ?? normalizedEmail,
        provider: params.provider,
        now,
      });
    }
  }

  let memberId: Id<"members">;
  let memberName: string;
  let firstName: string | undefined;
  let lastName: string | undefined;
  let phone: string | undefined;
  let gender: MemberGender | undefined;
  let birthday: string | undefined;
  let avatarId: number;
  let avatarStyle: AvatarStyle | undefined;
  let avatarImageUrl: string | undefined;
  let dietaryNote = "";
  let joinedAtMs = now;
  let role: MemberRole = shouldBootstrapAdmin ? "admin" : "customer";

  if (existing) {
    memberId = existing._id;
    memberName = existing.name;
    firstName = existing.firstName;
    lastName = existing.lastName;
    phone = existing.phone;
    gender = existing.gender;
    birthday = existing.birthday;
    avatarId = existing.avatarId;
    avatarStyle = existing.avatarStyle;
    avatarImageUrl = existing.avatarImageUrl;
    dietaryNote = existing.dietaryNote;
    joinedAtMs = existing.joinedAtMs;
    role = shouldBootstrapAdmin ? "admin" : normalizeMemberRole(existing.role);

    const mergedFavorites = [
      ...new Set([...existing.favoriteDishIds, ...guestFavs]),
    ].slice(0, 40);

    const patch: MemberSignInPatch = {};

    if (mergedFavorites.length !== existing.favoriteDishIds.length) {
      patch.favoriteDishIds = mergedFavorites;
    }
    if (params.googleSub && !existing.googleSub) {
      patch.googleSub = params.googleSub;
    }
    if (!existing.authProvider) {
      patch.authProvider = params.provider;
    }
    if (shouldBootstrapAdmin && existing.role !== "admin") {
      patch.role = "admin";
      patch.roleUpdatedAtMs = now;
    }

    const invite = resolveMemberInviteState(existing, now);
    // A staff invite is claimed only through the staff sign-in, so a customer
    // sign-in never hands out kitchen or cashier access ahead of time.
    if (invite.status === "active" && params.portal === "staff") {
      role = shouldBootstrapAdmin ? "admin" : invite.invitedRole;
      patch.role = role;
      patch.roleUpdatedAtMs = now;
      patch.invitePendingClaim = false;
      patch.invitedRole = undefined;
      patch.invitedAtMs = undefined;
    } else if (invite.status === "expired") {
      role = shouldBootstrapAdmin ? "admin" : "customer";
      patch.role = role;
      patch.invitePendingClaim = false;
      patch.invitedRole = undefined;
      patch.invitedAtMs = undefined;
    }

    if (Object.keys(patch).length > 0) {
      await ctx.db.patch("members", existing._id, patch);
    }
  } else {
    const rawName = params.name?.trim() || deriveNameFromEmail(normalizedEmail);
    const parsedNames = splitFullName(rawName);
    firstName = parsedNames.firstName;
    lastName = parsedNames.lastName;
    memberName = sanitizeDisplayName(rawName) || "Krave Guest";
    avatarId = pickDefaultAvatarId(normalizedEmail);
    avatarStyle = "face";
    const uniqueFavs = [...new Set(guestFavs)].slice(0, 40);

    memberId = await ctx.db.insert("members", {
      email: normalizedEmail,
      name: memberName,
      firstName,
      lastName,
      authProvider: params.provider,
      googleSub: params.googleSub,
      avatarId,
      avatarStyle,
      dietaryNote: "",
      favoriteDishIds: uniqueFavs,
      role,
      joinedAtMs: now,
    });
  }

  await claimGuestReservationsByEmail(ctx, memberId, normalizedEmail);

  const token = generateRandomHex(32);
  const tokenHash = await hashAuthSessionToken(token);
  await ctx.db.insert("authSessions", {
    token: tagAuthSessionTokenHash(tokenHash),
    memberId,
    createdAtMs: now,
    expiresAtMs: now + SESSION_TTL_MS,
  });

  return {
    ok: true as const,
    sessionToken: token,
    account: {
      id: memberId,
      name: memberName,
      firstName,
      lastName,
      email: normalizedEmail,
      phone,
      gender,
      birthday,
      avatarId,
      avatarStyle: avatarStyle ?? "face",
      avatarImageUrl,
      dietaryNote,
      role,
      joinedAtIso: new Date(joinedAtMs).toISOString(),
    },
  };
}
