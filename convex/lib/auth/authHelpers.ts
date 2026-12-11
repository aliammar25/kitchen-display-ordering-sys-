/** Pure auth normalization, OTP formatting, and email/redirect safety helpers. */
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { bytesToHex } from "../security/crypto";
import { cancelReleaseJobSafely } from "../reservations/reservationDb";
import { reconcileOrdersForClosingSession } from "../orders/orderLifecycle";
import { takeDinerOutOfSplit, waitingSharesFor } from "../orders/splitAdjustDb";
import { closeTableSession } from "../tables/tableSessionClose";

export const AVATAR_PRESET_COUNT = 8;
export const STAFF_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_AVATAR_DATA_URL_LENGTH = 48_000;
const STAFF_INVITE_ROLES = new Set<string>(["kitchen", "floor", "cashier", "admin"]);

export type StaffInviteRole = "kitchen" | "floor" | "cashier" | "admin";

export type MemberInviteState =
  | { readonly status: "none" }
  | { readonly status: "expired" }
  | {
      readonly status: "active";
      readonly invitedRole: StaffInviteRole;
      readonly invitedAtMs: number;
    };

export function isMemberDeleted(member: {
  readonly deletedAtMs?: number;
}): boolean {
  return member.deletedAtMs !== undefined;
}

export function isMemberDeletedOrDisabled(member: {
  readonly disabled?: boolean;
  readonly deletedAtMs?: number;
}): boolean {
  return member.disabled === true || isMemberDeleted(member);
}

export function isMemberActiveStaff(member: {
  readonly disabled?: boolean;
  readonly deletedAtMs?: number;
  readonly invitePendingClaim?: boolean;
}): boolean {
  return (
    !isMemberDeletedOrDisabled(member) && member.invitePendingClaim !== true
  );
}

export function resolveMemberInviteState(
  member: {
    readonly invitePendingClaim?: boolean;
    readonly invitedRole?: string;
    readonly invitedAtMs?: number;
  },
  now: number = Date.now(),
): MemberInviteState {
  if (member.invitePendingClaim !== true) {
    return { status: "none" };
  }
  if (
    !member.invitedAtMs ||
    now - member.invitedAtMs > STAFF_INVITE_TTL_MS ||
    !member.invitedRole ||
    !STAFF_INVITE_ROLES.has(member.invitedRole)
  ) {
    return { status: "expired" };
  }
  return {
    status: "active",
    invitedRole: member.invitedRole as StaffInviteRole,
    invitedAtMs: member.invitedAtMs,
  };
}

export function buildAnonymizedMemberPatch(
  memberId: string,
  now: number,
) {
  return {
    name: "Former Guest",
    email: `deleted+${memberId}@deleted.local`,
    firstName: undefined,
    lastName: undefined,
    phone: undefined,
    gender: undefined,
    birthday: undefined,
    authProvider: undefined,
    googleSub: undefined,
    avatarId: 0,
    avatarStyle: "initials" as const,
    avatarImageUrl: undefined,
    dietaryNote: "",
    favoriteDishIds: [] as Array<string>,
    role: "customer" as const,
    disabled: true,
    invitePendingClaim: false,
    invitedRole: undefined,
    invitedAtMs: undefined,
    deletedAtMs: now,
  };
}

// Words that belong with the next word ("Abd" + "El" + "Rahman", "عبد" + "الله").
const NAME_JOIN_NEXT = new Set([
  "abd",
  "abdel",
  "abdul",
  "abu",
  "abo",
  "el",
  "al",
  "عبد",
  "ابو",
  "أبو",
]);
// Words that belong with the previous word ("Nour" + "Eldin", "نور" + "الدين").
const NAME_JOIN_PREVIOUS = new Set([
  "eldin",
  "eddin",
  "uddin",
  "allah",
  "الدين",
  "الله",
  "الإسلام",
  "الاسلام",
]);

/**
 * Splits a name into parts, keeping compound names together so they are never
 * cut in half: "Youssef Abd El Rahman" → ["Youssef", "Abd El Rahman"],
 * "عبد الله محمود" → ["عبد الله", "محمود"].
 */
function groupNameParts(raw: string): Array<string> {
  const parts: Array<string> = [];
  let joinNext = false;
  for (const word of raw.trim().split(/\s+/).filter(Boolean)) {
    const lower = word.toLowerCase();
    const last = parts.length - 1;
    if (last >= 0 && (joinNext || NAME_JOIN_PREVIOUS.has(lower))) {
      parts[last] = `${parts[last]} ${word}`;
    } else {
      parts.push(word);
    }
    joinNext = NAME_JOIN_NEXT.has(lower);
  }
  return parts;
}

export const MAX_DISPLAY_NAME_LENGTH = 24;

/**
 * Same rule as the client: at most 2 name parts (compound names stay whole) and
 * 24 characters, cut only between words. A single over-long word is cut.
 */
export function sanitizeDisplayName(raw: string): string {
  const parts = groupNameParts(raw).slice(0, 2);
  let name = "";
  for (const part of parts) {
    const next = name ? `${name} ${part}` : part;
    if (Array.from(next).length > MAX_DISPLAY_NAME_LENGTH) {
      break;
    }
    name = next;
  }
  return (
    name ||
    Array.from(parts[0] ?? "")
      .slice(0, MAX_DISPLAY_NAME_LENGTH)
      .join("")
      .replace(/[\u200d\p{M}]+$/u, "")
      .trim()
  );
}

export function clampAvatarId(raw: number): number {
  if (!Number.isFinite(raw)) {
    return 0;
  }
  return Math.min(AVATAR_PRESET_COUNT - 1, Math.max(0, Math.round(raw)));
}

export function normalizeAvatarImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }
  if (trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) {
    return null;
  }
  if (
    /^data:image\/(?:webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

export function normalizeBirthdayIso(raw: string): string | null {
  const cleaned = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  const maxYear = new Date().getUTCFullYear() - 10;
  if (year < 1920 || year > maxYear || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return cleaned;
}

export async function hashOtpCode(code: string, saltHex: string): Promise<string> {
  const data = new TextEncoder().encode(`${saltHex}:${code}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bytesToHex(new Uint8Array(digest));
}

export function pickDefaultAvatarId(email: string): number {
  let hash = 0;
  for (let i = 0; i < email.length; i += 1) {
    hash = (hash * 31 + email.charCodeAt(i)) >>> 0;
  }
  return hash % AVATAR_PRESET_COUNT;
}

export function deriveNameFromEmail(email: string): string {
  const localPart = email.split("@")[0] ?? "Guest";
  const cleaned = localPart
    .replaceAll(/[._-]+/g, " ")
    .replaceAll(/\d+/g, "")
    .trim();
  if (!cleaned) {
    return "Krave Guest";
  }
  return cleaned
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ")
    .slice(0, 40);
}

export interface SplitNameResult {
  readonly firstName?: string;
  readonly lastName?: string;
}

export function splitFullName(fullName: string): SplitNameResult {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return {};
  }
  if (parts.length === 1) {
    return { firstName: parts[0]!.slice(0, 40) };
  }
  return {
    firstName: parts[0]!.slice(0, 40),
    lastName: parts.slice(1).join(" ").slice(0, 40),
  };
}

export async function purgeDeletedMemberData(
  ctx: MutationCtx,
  memberId: Id<"members">,
  email: string,
): Promise<void> {
  const now = Date.now();
  const activeSessions = await ctx.db
    .query("tableSessions")
    .withIndex("by_status", (q) => q.eq("status", "active"))
    .take(64);

  for (const tableSession of activeSessions) {
    const matchingDiners = tableSession.diners.filter((d) => d.memberId === memberId);
    if (matchingDiners.length === 0) {
      continue;
    }
    for (const diner of matchingDiners) {
      const dinerLines = await ctx.db
        .query("cartItems")
        .withIndex("by_session_and_owner", (q) =>
          q.eq("sessionId", tableSession._id).eq("ownerDinerId", diner.id),
        )
        .take(100);
      for (const line of dinerLines) {
        await ctx.db.delete("cartItems", line._id);
      }
    }
    const remainingDiners = tableSession.diners.filter((d) => d.memberId !== memberId);
    if (remainingDiners.length === 0) {
      // Same as the last guest leaving: unpaid orders are cancelled (paid shares refunded).
      await reconcileOrdersForClosingSession(ctx, tableSession._id, {
        mode: "table_closed",
        actorName: "Account Deleted",
        now,
      });
      await closeTableSession(ctx, tableSession, { now });
    } else {
      // Same as leaving: their dishes come out of a split still waiting on their share.
      for (const diner of matchingDiners) {
        for (const order of await waitingSharesFor(ctx, tableSession._id, diner.id)) {
          await takeDinerOutOfSplit(ctx, order, diner.id, { now, actorName: "Account Deleted" });
        }
      }
      await ctx.db.patch("tableSessions", tableSession._id, { diners: remainingDiners });
    }
  }

  const memberReservations = await ctx.db
    .query("reservations")
    .withIndex("by_member", (q) => q.eq("memberId", memberId))
    .take(100);
  for (const res of memberReservations) {
    if (res.status === "confirmed") {
      await cancelReleaseJobSafely(ctx, res.releaseJobId);
    }
    await ctx.db.patch("reservations", res._id, {
      status: res.status === "confirmed" ? "cancelled" : res.status,
      releaseJobId: res.status === "confirmed" ? undefined : res.releaseJobId,
      updatedAtMs: now,
    });
  }

  const sessions = await ctx.db
    .query("authSessions")
    .withIndex("by_member", (q) => q.eq("memberId", memberId))
    .collect();
  for (const sess of sessions) {
    await ctx.db.delete("authSessions", sess._id);
  }

  const challenges = await ctx.db
    .query("authChallenges")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  for (const challenge of challenges) {
    await ctx.db.delete("authChallenges", challenge._id);
  }

  const waitlistEntry = await ctx.db
    .query("waitlist")
    .withIndex("by_email", (q) => q.eq("email", email))
    .unique();
  if (waitlistEntry) {
    await ctx.db.delete("waitlist", waitlistEntry._id);
  }

  const memberReviews = await ctx.db
    .query("dishReviews")
    .withIndex("by_author_member", (q) => q.eq("authorMemberId", memberId))
    .take(200);
  for (const review of memberReviews) {
    await ctx.db.patch("dishReviews", review._id, {
      authorName: "Former Guest",
      authorNameAr: "ضيف سابق",
      authorAvatarStyle: "initials",
      authorAvatarImageUrl: undefined,
    });
  }

  // Privacy-preserving soft-delete: scrub PII & lock account while keeping the
  // anonymized member document so orders, auditLogs, and menuItems references never dangle.
  await ctx.db.patch(
    "members",
    memberId,
    buildAnonymizedMemberPatch(memberId, now),
  );
}

export async function syncMemberActiveTableSessions(
  ctx: MutationCtx,
  memberId: Id<"members">,
  patch: {
    readonly name?: string;
    readonly avatarId?: number;
    readonly avatarStyle?: "face" | "initials";
    readonly avatarImageUrl?: string | undefined;
    readonly hasAvatarImageUrlUpdate: boolean;
  },
): Promise<void> {
  const activeSessions = await ctx.db
    .query("tableSessions")
    .withIndex("by_status", (q) => q.eq("status", "active"))
    .take(32);
  for (const tableSession of activeSessions) {
    if (!tableSession.diners.some((d) => d.memberId === memberId)) {
      continue;
    }
    const nextDiners = tableSession.diners.map((d) =>
      d.memberId === memberId
        ? {
            ...d,
            name: patch.name ?? d.name,
            avatarId: patch.avatarId ?? d.avatarId,
            avatarStyle: patch.avatarStyle ?? d.avatarStyle,
            avatarImageUrl: patch.hasAvatarImageUrlUpdate
              ? patch.avatarImageUrl
              : d.avatarImageUrl,
          }
        : d,
    );
    await ctx.db.patch("tableSessions", tableSession._id, {
      diners: nextDiners,
    });
  }
}

export type SelfDeleteBlockCode =
  | "admin_cannot_self_delete"
  | "staff_cannot_self_delete";

export interface SelfDeleteBlock {
  readonly errorCode: SelfDeleteBlockCode;
  readonly errorEn: string;
  readonly errorAr: string;
}

/**
 * Blocks self-deletion for any active staff account.
 *
 * Staff offboarding is a privileged action: only an admin can revoke a role, so a
 * kitchen or cashier member must never be able to erase their own access trail
 * (and an admin must downgrade themselves before the account can be removed).
 */
export function resolveSelfDeleteBlock(
  role: "customer" | "kitchen" | "floor" | "cashier" | "admin",
): SelfDeleteBlock | null {
  if (role === "admin") {
    return {
      errorCode: "admin_cannot_self_delete",
      errorEn:
        "Admin accounts cannot be self-deleted. Assign another admin and downgrade this account first.",
      errorAr:
        "لا يمكن لحساب المدير حذف نفسه مباشرة. عيّن مديراً آخر وخفّض صلاحية الحساب أولاً.",
    };
  }
  if (role !== "customer") {
    return {
      errorCode: "staff_cannot_self_delete",
      errorEn:
        "Active staff accounts cannot be self-deleted. Ask a Krave admin to remove your staff access first.",
      errorAr:
        "لا يمكن لحساب طاقم نشط حذف نفسه مباشرة. اطلب من مدير كريف سحب صلاحية الطاقم أولاً.",
    };
  }
  return null;
}
