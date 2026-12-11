/** Passwordless authentication, member profile management, and session queries/mutations. */
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  clampAvatarId,
  hashOtpCode,
  isMemberDeletedOrDisabled,
  normalizeAvatarImageUrl,
  normalizeBirthdayIso,
  purgeDeletedMemberData,
  resolveSelfDeleteBlock,
  sanitizeDisplayName,
  syncMemberActiveTableSessions,
} from "./lib/auth/authHelpers";
import {
  consumeAuthRateLimit,
  decideOtpRequestBudget,
  formatRateLimitError,
  GOOGLE_SIGNIN_EMAIL_MAX,
  GOOGLE_SIGNIN_WINDOW_MS,
  loadRateLimitSnapshot,
  OTP_REQUEST_GLOBAL_KEY,
  OTP_REQUEST_WINDOW_MS,
  recordOtpGlobalBudget,
} from "./lib/auth/authRateLimit";
import { findAuthSessionByToken } from "./lib/auth/authSessionTokens";
import { upsertMemberAndCreateSession } from "./lib/auth/authSessionDb";
import { constantTimeEqual, generateRandomHex } from "./lib/security/crypto";
import { handleClaimGuestHistory } from "./lib/auth/guestClaimDb";
import { normalizeMemberRole, type MemberRole } from "./lib/auth/rbac";
import { normalizeEgyptianMobile } from "./lib/security/validation";

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const MAX_CHALLENGE_ATTEMPTS = 5;

const memberGenderValidator = v.union(
  v.literal("male"),
  v.literal("female"),
  v.literal("prefer-not-to-say"),
);

const avatarStyleValidator = v.union(v.literal("face"), v.literal("initials"));
const authPortalValidator = v.union(v.literal("customer"), v.literal("staff"));

type MemberGender = "male" | "female" | "prefer-not-to-say";
type AvatarStyle = "face" | "initials";

export async function resolveMemberBySessionToken(
  ctx: QueryCtx | MutationCtx,
  token: string | undefined,
): Promise<{
  readonly memberId: Id<"members">;
  readonly name: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email: string;
  readonly phone?: string;
  readonly gender?: MemberGender;
  readonly birthday?: string;
  readonly avatarId: number;
  readonly avatarStyle?: AvatarStyle;
  readonly avatarImageUrl?: string;
  readonly dietaryNote: string;
  readonly favoriteDishIds: ReadonlyArray<string>;
  readonly role: MemberRole;
  readonly joinedAtMs: number;
} | null> {
  const cleaned = token?.trim();
  if (!cleaned) {
    return null;
  }
  const session = await findAuthSessionByToken(ctx, cleaned);
  if (!session || session.expiresAtMs < Date.now()) {
    return null;
  }
  const member = await ctx.db.get("members", session.memberId);
  if (!member || isMemberDeletedOrDisabled(member)) {
    return null;
  }
  return {
    memberId: member._id,
    name: member.name,
    firstName: member.firstName,
    lastName: member.lastName,
    email: member.email,
    phone: member.phone,
    gender: member.gender,
    birthday: member.birthday,
    avatarId: member.avatarId,
    avatarStyle: member.avatarStyle,
    avatarImageUrl: member.avatarImageUrl,
    dietaryNote: member.dietaryNote,
    favoriteDishIds: member.favoriteDishIds,
    role: normalizeMemberRole(member.role),
    joinedAtMs: member.joinedAtMs,
  };
}

export const getCurrentMember = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const resolved = await resolveMemberBySessionToken(ctx, args.sessionToken);
    if (!resolved) {
      return null;
    }
    return {
      id: resolved.memberId,
      name: resolved.name,
      firstName: resolved.firstName,
      lastName: resolved.lastName,
      email: resolved.email,
      phone: resolved.phone,
      gender: resolved.gender,
      birthday: resolved.birthday,
      avatarId: resolved.avatarId,
      avatarStyle: resolved.avatarStyle ?? "face",
      avatarImageUrl: resolved.avatarImageUrl,
      dietaryNote: resolved.dietaryNote,
      favoriteDishIds: [...resolved.favoriteDishIds],
      role: resolved.role,
      joinedAtIso: new Date(resolved.joinedAtMs).toISOString(),
    };
  },
});

export const createEmailChallengeInternal = internalMutation({
  args: {
    email: v.string(),
    name: v.optional(v.string()),
    code: v.string(),
    magicToken: v.string(),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    const now = Date.now();

    // Server-side OTP abuse protection, cheapest gate first: the 30s cooldown and
    // the 5-per-15m cap for this address, then the shared global budget. The
    // global slot is spent only once this address is allowed a code.
    const prior = await ctx.db
      .query("authChallenges")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .order("desc")
      .take(15);
    const latest = prior[0];
    const budget = decideOtpRequestBudget({
      global: await loadRateLimitSnapshot(ctx, OTP_REQUEST_GLOBAL_KEY),
      latestEmailRequestAtMs: latest?.createdAtMs,
      recentEmailRequestCount: prior.filter(
        (challenge) => now - challenge.createdAtMs < OTP_REQUEST_WINDOW_MS,
      ).length,
      now,
    });
    if (!budget.allowed) {
      return {
        ok: false as const,
        reason: "rate_limited" as const,
        retryAfterSec: budget.retryAfterSec,
      };
    }
    await recordOtpGlobalBudget(ctx, budget.nextGlobal, now);

    // Expire previous unconsumed challenges for this email
    for (const challenge of prior) {
      if (!challenge.consumedAtMs) {
        await ctx.db.patch("authChallenges", challenge._id, {
          consumedAtMs: now,
          consumedVia: "superseded",
        });
      }
    }

    const codeSalt = generateRandomHex(16);
    const codeHash = await hashOtpCode(args.code, codeSalt);

    await ctx.db.insert("authChallenges", {
      email: normalizedEmail,
      codeHash,
      codeSalt,
      magicToken: args.magicToken,
      name: args.name?.trim().slice(0, 40) || undefined,
      attempts: 0,
      createdAtMs: now,
      expiresAtMs: now + CHALLENGE_TTL_MS,
    });

    return { ok: true as const };
  },
});

export const verifyEmailCode = mutation({
  args: {
    email: v.string(),
    code: v.string(),
    guestFavorites: v.optional(v.array(v.string())),
    portal: v.optional(authPortalValidator),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    const cleanedCode = args.code.replaceAll(/\D/g, "").slice(0, 6);
    if (cleanedCode.length !== 6) {
      return {
        ok: false as const,
        errorEn: "Enter the 6-digit code sent to your email.",
        errorAr: "اكتب الكود المكون من 6 أرقام اللي وصلك على الإيميل.",
      };
    }
    // Guessing is capped per code (MAX_CHALLENGE_ATTEMPTS) and new codes are rate-limited
    // per email. No per-email verify lock: a stranger could trip it to lock the owner out.
    const now = Date.now();

    const challenges = await ctx.db
      .query("authChallenges")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .order("desc")
      .take(5);
    const active = challenges.find((c) => !c.consumedAtMs);

    if (!active) {
      const newest = challenges[0];
      if (newest && newest.consumedAtMs && newest.expiresAtMs >= now) {
        const candidateHash = await hashOtpCode(cleanedCode, newest.codeSalt);
        if (constantTimeEqual(candidateHash, newest.codeHash)) {
          if (newest.consumedVia === "magic_link") {
            return {
              ok: false as const,
              errorCode: "already_signed_in_via_link" as const,
              errorEn:
                "You already signed in using the email link in another tab or device. Refresh your account, or tap Resend code to sign in here.",
              errorAr:
                "تم تسجيل دخولك بالفعل من رابط الإيميل في تبويب أو جهاز تاني. حدّث الصفحة أو اطلب كود جديد للدخول من هنا.",
            };
          }
          if (newest.consumedVia === "otp_code") {
            return {
              ok: false as const,
              errorCode: "already_used" as const,
              errorEn:
                "This code was already used to sign in. Request a fresh code if you need to sign in again.",
              errorAr:
                "تم استخدام الكود ده بالفعل. اطلب كود جديد لو محتاج تسجل دخول تاني.",
            };
          }
        }
      }
      return {
        ok: false as const,
        errorCode: "expired" as const,
        errorEn: "This sign-in code has expired. Request a new code.",
        errorAr: "انتهت صلاحية الكود. اطلب كود جديد.",
      };
    }

    if (active.expiresAtMs < now) {
      return {
        ok: false as const,
        errorCode: "expired" as const,
        errorEn: "This sign-in code has expired. Request a new code.",
        errorAr: "انتهت صلاحية الكود. اطلب كود جديد.",
      };
    }

    if (active.attempts >= MAX_CHALLENGE_ATTEMPTS) {
      await ctx.db.patch("authChallenges", active._id, {
        consumedAtMs: now,
        consumedVia: "superseded",
      });
      return {
        ok: false as const,
        errorCode: "too_many_attempts" as const,
        errorEn: "Too many incorrect attempts. Request a fresh sign-in code.",
        errorAr: "محاولات خاطئة كثيرة. اطلب كود دخول جديد.",
      };
    }

    const candidateHash = await hashOtpCode(cleanedCode, active.codeSalt);
    if (!constantTimeEqual(candidateHash, active.codeHash)) {
      await ctx.db.patch("authChallenges", active._id, {
        attempts: active.attempts + 1,
      });
      return {
        ok: false as const,
        errorCode: "invalid_code" as const,
        errorEn: "Incorrect 6-digit code. Please double-check and try again.",
        errorAr: "الكود غير صحيح. راجعه وجرب تاني.",
      };
    }

    await ctx.db.patch("authChallenges", active._id, {
      consumedAtMs: now,
      consumedVia: "otp_code",
    });

    return upsertMemberAndCreateSession(ctx, {
      email: normalizedEmail,
      name: active.name,
      provider: "email",
      guestFavorites: args.guestFavorites,
      portal: args.portal,
    });
  },
});

export const verifyMagicLink = mutation({
  args: {
    magicToken: v.string(),
    guestFavorites: v.optional(v.array(v.string())),
    portal: v.optional(authPortalValidator),
  },
  handler: async (ctx, args) => {
    const cleanedToken = args.magicToken.trim();
    // Links carry 192 random bits, so they cannot be guessed; a shared "bad link"
    // lock would only let one person block every sign-in link.
    const now = Date.now();
    if (!cleanedToken) {
      return { ok: false as const, errorEn: "Invalid sign-in link.", errorAr: "رابط الدخول غير صالح." };
    }

    const challenge = await ctx.db
      .query("authChallenges")
      .withIndex("by_magic_token", (q) => q.eq("magicToken", cleanedToken))
      .unique();

    if (!challenge || challenge.consumedAtMs || challenge.expiresAtMs < now) {
      return {
        ok: false as const,
        errorEn: "This sign-in link has expired or was already used.",
        errorAr: "رابط الدخول انتهت صلاحيته أو تم استخدامه بالفعل.",
      };
    }

    await ctx.db.patch("authChallenges", challenge._id, {
      consumedAtMs: now,
      consumedVia: "magic_link",
    });

    return upsertMemberAndCreateSession(ctx, {
      email: challenge.email,
      name: challenge.name,
      provider: "email",
      guestFavorites: args.guestFavorites,
      portal: args.portal,
    });
  },
});

export const completeGoogleSignInInternal = internalMutation({
  args: {
    email: v.string(),
    name: v.optional(v.string()),
    googleSub: v.string(),
    guestFavorites: v.optional(v.array(v.string())),
    portal: v.optional(authPortalValidator),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    const googleLimit = await consumeAuthRateLimit(
      ctx,
      `google_signin:${normalizedEmail}`,
      { maxAttempts: GOOGLE_SIGNIN_EMAIL_MAX, windowMs: GOOGLE_SIGNIN_WINDOW_MS },
      Date.now(),
    );
    if (!googleLimit.allowed) {
      return formatRateLimitError(googleLimit.retryAfterSec);
    }
    return upsertMemberAndCreateSession(ctx, {
      email: args.email,
      name: args.name,
      provider: "google",
      googleSub: args.googleSub,
      guestFavorites: args.guestFavorites,
      portal: args.portal,
    });
  },
});

export const signOut = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    const existing = await findAuthSessionByToken(ctx, args.sessionToken);
    if (existing) {
      await ctx.db.delete("authSessions", existing._id);
    }
    return { ok: true as const };
  },
});

interface MemberProfilePatch {
  name?: string;
  firstName?: string | undefined;
  lastName?: string | undefined;
  phone?: string | undefined;
  gender?: MemberGender | undefined;
  birthday?: string | undefined;
  avatarId?: number;
  avatarStyle?: AvatarStyle;
  avatarImageUrl?: string | undefined;
  dietaryNote?: string;
}

export const updateProfile = mutation({
  args: {
    sessionToken: v.string(),
    name: v.optional(v.string()),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    phone: v.optional(v.string()),
    gender: v.optional(v.union(memberGenderValidator, v.literal(""))),
    birthday: v.optional(v.string()),
    avatarId: v.optional(v.number()),
    avatarStyle: v.optional(avatarStyleValidator),
    avatarImageUrl: v.optional(v.string()),
    dietaryNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const resolved = await resolveMemberBySessionToken(ctx, args.sessionToken);
    if (!resolved) {
      return {
        ok: false as const,
        errorEn: "Session expired. Please sign in again.",
        errorAr: "انتهت الجلسة. سجل دخول تاني.",
      };
    }
    const patch: MemberProfilePatch = {};

    if (typeof args.name === "string" && args.name.trim().length > 0) {
      const cleanedDisplay = sanitizeDisplayName(args.name);
      if (cleanedDisplay.length > 0) {
        patch.name = cleanedDisplay;
      }
    }
    if (typeof args.firstName === "string") {
      const cleanedFirst = args.firstName.trim().slice(0, 40);
      patch.firstName = cleanedFirst || undefined;
    }
    if (typeof args.lastName === "string") {
      const cleanedLast = args.lastName.trim().slice(0, 40);
      patch.lastName = cleanedLast || undefined;
    }
    if (typeof args.phone === "string") {
      const trimmedPhone = args.phone.trim();
      if (trimmedPhone === "") {
        patch.phone = undefined;
      } else {
        const normalizedPhone = normalizeEgyptianMobile(trimmedPhone);
        if (!normalizedPhone) {
          return {
            ok: false as const,
            errorEn:
              "Enter a real Egyptian mobile number (e.g. 010 2345 6789). Repeated or placeholder digits are not accepted.",
            errorAr:
              "اكتب رقم موبايل مصري حقيقي (مثال: 010 2345 6789). الأرقام المكررة أو الوهمية غير مقبولة.",
          };
        }
        patch.phone = normalizedPhone;
      }
    }
    if (args.gender !== undefined) {
      patch.gender = args.gender === "" ? undefined : args.gender;
    }
    if (typeof args.birthday === "string") {
      const trimmedBirthday = args.birthday.trim();
      if (trimmedBirthday === "") {
        patch.birthday = undefined;
      } else {
        const normalizedBirthday = normalizeBirthdayIso(trimmedBirthday);
        if (!normalizedBirthday) {
          return {
            ok: false as const,
            errorEn: "Enter a valid birth date (YYYY-MM-DD).",
            errorAr: "اختر تاريخ ميلاد صحيح.",
          };
        }
        patch.birthday = normalizedBirthday;
      }
    }
    if (typeof args.avatarId === "number") {
      patch.avatarId = clampAvatarId(args.avatarId);
    }
    if (args.avatarStyle) {
      patch.avatarStyle = args.avatarStyle;
    }
    if (typeof args.avatarImageUrl === "string") {
      const normalizedImg = normalizeAvatarImageUrl(args.avatarImageUrl);
      if (normalizedImg === null) {
        return {
          ok: false as const,
          errorEn: "Photo is too large or unsupported. Choose a smaller image.",
          errorAr: "الصورة كبيرة جدا أو غير مدعومة. اختار صورة أصغر.",
        };
      }
      patch.avatarImageUrl = normalizedImg === "" ? undefined : normalizedImg;
    }
    if (typeof args.dietaryNote === "string") {
      patch.dietaryNote = args.dietaryNote.trim().slice(0, 160);
    }

    await ctx.db.patch("members", resolved.memberId, patch);

    if (
      patch.name !== undefined ||
      patch.avatarId !== undefined ||
      patch.avatarStyle !== undefined ||
      "avatarImageUrl" in patch
    ) {
      await syncMemberActiveTableSessions(ctx, resolved.memberId, {
        name: patch.name,
        avatarId: patch.avatarId,
        avatarStyle: patch.avatarStyle,
        avatarImageUrl: patch.avatarImageUrl,
        hasAvatarImageUrlUpdate: "avatarImageUrl" in patch,
      });
    }

    return { ok: true as const };
  },
});

export const deleteAccount = mutation({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const resolved = await resolveMemberBySessionToken(ctx, args.sessionToken);
    if (!resolved) {
      return { ok: false as const };
    }
    const selfDeleteBlock = resolveSelfDeleteBlock(resolved.role);
    if (selfDeleteBlock) {
      return { ok: false as const, ...selfDeleteBlock };
    }

    await purgeDeletedMemberData(ctx, resolved.memberId, resolved.email);
    return { ok: true as const };
  },
});

export const toggleFavorite = mutation({
  args: {
    sessionToken: v.string(),
    dishId: v.string(),
  },
  handler: async (ctx, args) => {
    const resolved = await resolveMemberBySessionToken(ctx, args.sessionToken);
    if (!resolved) {
      return { ok: false as const };
    }
    const hasDish = resolved.favoriteDishIds.includes(args.dishId);
    const nextFavorites = hasDish
      ? resolved.favoriteDishIds.filter((id) => id !== args.dishId)
      : [...resolved.favoriteDishIds, args.dishId];
    await ctx.db.patch("members", resolved.memberId, {
      favoriteDishIds: nextFavorites,
    });
    return { ok: true as const, favoriteDishIds: nextFavorites };
  },
});

export const claimGuestHistory = mutation({
  args: {
    sessionToken: v.string(),
    activeSessionId: v.optional(v.id("tableSessions")),
    dinerToken: v.optional(v.string()),
    trackingTokens: v.optional(
      v.array(
        v.object({
          ticketCode: v.string(),
          trackingToken: v.string(),
        }),
      ),
    ),
    guestFavorites: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const resolved = await resolveMemberBySessionToken(ctx, args.sessionToken);
    if (!resolved) {
      return {
        ok: false as const,
        claimedOrders: 0,
        claimedReservations: 0,
        linkedSession: false,
        mergedFavorites: 0,
      };
    }
    return handleClaimGuestHistory(ctx, resolved, {
      activeSessionId: args.activeSessionId,
      dinerToken: args.dinerToken,
      trackingTokens: args.trackingTokens,
      guestFavorites: args.guestFavorites,
    });
  },
});
