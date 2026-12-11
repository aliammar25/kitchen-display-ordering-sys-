/**
 * Server-side authentication & role-based access control (RBAC) guards.
 *
 * Never trust the frontend for permissions: every protected Convex query/mutation calls
 * `requireMember` (any signed-in account) or `requireRole` (specific staff roles such as
 * `kitchen`, `floor`, `cashier`, or `admin`). New session tokens are hashed with SHA-256
 * before lookup; legacy plaintext sessions remain valid only until expiry.
 * Disabled/deleted accounts are rejected immediately.
 */
import { ConvexError } from "convex/values";
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import {
  isMemberActiveStaff,
  isMemberDeletedOrDisabled,
} from "./authHelpers";
import { findAuthSessionByToken } from "./authSessionTokens";

export type MemberRole = "customer" | "kitchen" | "floor" | "cashier" | "admin";

/** Roles that may use the table-floor staff functions (never payments/KDS/menu/audit). */
export const FLOOR_STAFF_ROLES: ReadonlyArray<MemberRole> = [
  "floor",
  "cashier",
  "admin",
];

export function isFloorStaffRole(role: MemberRole | undefined): boolean {
  return role !== undefined && FLOOR_STAFF_ROLES.includes(role);
}

export interface AuthenticatedMember {
  readonly memberId: Id<"members">;
  readonly name: string;
  readonly email: string;
  readonly role: MemberRole;
}

const VALID_ROLES = new Set<string>(["customer", "kitchen", "floor", "cashier", "admin"]);

export function normalizeMemberRole(raw: unknown): MemberRole {
  if (typeof raw === "string" && VALID_ROLES.has(raw)) {
    return raw as MemberRole;
  }
  return "customer";
}

export function parseBootstrapAdminEmails(
  rawEnv: string | undefined,
): ReadonlySet<string> {
  if (!rawEnv) {
    return new Set();
  }
  const emails = rawEnv
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0 && entry.includes("@"));
  return new Set(emails);
}

export function isBootstrapAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  const allowed = parseBootstrapAdminEmails(process.env.ADMIN_BOOTSTRAP_EMAILS);
  return allowed.has(normalized);
}

export async function requireMember(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string | undefined,
): Promise<AuthenticatedMember> {
  const cleaned = sessionToken?.trim();
  if (!cleaned) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      messageEn: "Authentication required.",
      messageAr: "يلزم تسجيل الدخول أولا.",
    });
  }

  const session = await findAuthSessionByToken(ctx, cleaned);

  if (!session || session.expiresAtMs < Date.now()) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      messageEn: "Your session has expired. Please sign in again.",
      messageAr: "انتهت جلستك. سجل دخول تاني.",
    });
  }

  const member = await ctx.db.get("members", session.memberId);
  if (!member || isMemberDeletedOrDisabled(member)) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      messageEn: "Account is unavailable or disabled.",
      messageAr: "هذا الحساب غير متاح أو معطّل.",
    });
  }

  return {
    memberId: member._id,
    name: member.name,
    email: member.email,
    role: normalizeMemberRole(member.role),
  };
}

export async function requireRole(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string | undefined,
  allowedRoles: ReadonlyArray<MemberRole>,
): Promise<AuthenticatedMember> {
  const actor = await requireMember(ctx, sessionToken);
  if (!allowedRoles.includes(actor.role)) {
    throw new ConvexError({
      code: "FORBIDDEN",
      messageEn: "You do not have permission for this staff workspace.",
      messageAr: "ليس لديك صلاحية للوصول إلى هذا القسم.",
    });
  }
  return actor;
}

export function countActiveAdminRecords(
  members: ReadonlyArray<{
    readonly disabled?: boolean;
    readonly deletedAtMs?: number;
    readonly invitePendingClaim?: boolean;
  }>,
): number {
  return members.filter((member) => isMemberActiveStaff(member)).length;
}

export async function countActiveAdmins(
  ctx: QueryCtx | MutationCtx,
): Promise<number> {
  const admins = await ctx.db
    .query("members")
    .withIndex("by_role", (q) => q.eq("role", "admin"))
    .take(200);
  return countActiveAdminRecords(admins);
}

export type ExpectedRoleCheck =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly errorEn: string;
      readonly errorAr: string;
    };

/**
 * Refuses a role edit when the role on the admin's screen is already out of date,
 * so two admins working from the same roster never silently overwrite each other.
 * `undefined` skips the check for callers that did not show a role.
 */
export function checkExpectedRole(
  expectedRole: MemberRole | undefined,
  currentRole: MemberRole,
): ExpectedRoleCheck {
  if (expectedRole === undefined || expectedRole === currentRole) {
    return { ok: true };
  }
  return {
    ok: false,
    errorEn:
      "This person's role was just changed by someone else. Reload and try again.",
    errorAr: "حد تاني غيّر دور الشخص ده دلوقتي. حدّث الصفحة وجرب تاني.",
  };
}

export async function writeAuditLog(
  ctx: MutationCtx,
  entry: {
    readonly actor: AuthenticatedMember;
    readonly action: string;
    readonly targetType: string;
    readonly targetId: string;
    readonly summary: string;
  },
): Promise<void> {
  await ctx.db.insert("auditLogs", {
    actorMemberId: entry.actor.memberId,
    actorName: entry.actor.name,
    actorRole: entry.actor.role,
    action: entry.action.slice(0, 80),
    targetType: entry.targetType.slice(0, 60),
    targetId: entry.targetId.slice(0, 120),
    summary: entry.summary.slice(0, 280),
    createdAtMs: Date.now(),
  });
}

export async function writeSystemAuditLog(
  ctx: MutationCtx,
  entry: {
    readonly actorName?: string;
    readonly action: string;
    readonly targetType: string;
    readonly targetId: string;
    readonly summary: string;
  },
): Promise<void> {
  await ctx.db.insert("auditLogs", {
    actorName: (entry.actorName ?? "Stripe Webhook").slice(0, 60),
    actorRole: "admin",
    action: entry.action.slice(0, 80),
    targetType: entry.targetType.slice(0, 60),
    targetId: entry.targetId.slice(0, 120),
    summary: entry.summary.slice(0, 280),
    createdAtMs: Date.now(),
  });
}

export async function hasAnotherCashierOrAdmin(
  ctx: QueryCtx | MutationCtx,
  excludeMemberId: Id<"members">,
): Promise<boolean> {
  const [cashiers, admins] = await Promise.all([
    ctx.db
      .query("members")
      .withIndex("by_role", (q) => q.eq("role", "cashier"))
      .take(50),
    ctx.db
      .query("members")
      .withIndex("by_role", (q) => q.eq("role", "admin"))
      .take(50),
  ]);
  for (const candidate of [...cashiers, ...admins]) {
    if (candidate._id !== excludeMemberId && isMemberActiveStaff(candidate)) {
      return true;
    }
  }
  return false;
}
