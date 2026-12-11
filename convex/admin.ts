/**
 * Admin-only backend endpoints powering `/admin`.
 *
 * Security & invariants:
 * - Every query and mutation calls `requireRole(ctx, sessionToken, ["admin"])` first.
 * - Staff promotions/demotions check `countActiveAdmins` so you can never lock yourself out
 *   by demoting or deleting the last remaining admin.
 * - Every sensitive action writes an immutable entry via `writeAuditLog` (visible in the Audit tab).
 *
 * The staff-role, invite, and sign-out handlers live in `lib/auth/staffRoleAdmin.ts`;
 * the mutations here only declare validated arguments.
 */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  isMemberDeleted,
  purgeDeletedMemberData,
  resolveMemberInviteState,
} from "./lib/auth/authHelpers";
import {
  isBootstrapAdminEmail,
  normalizeMemberRole,
  requireRole,
  writeAuditLog,
} from "./lib/auth/rbac";
import {
  handleInviteStaffMember,
  handleRevokeMemberSessions,
  handleSetMemberRole,
} from "./lib/auth/staffRoleAdmin";
import { deriveStaffPassCode } from "./lib/auth/staffPassCode";
import { handleAdminRetryOrderRefund } from "./lib/orders/adminOrderMutations";
import { memberRoleValidator } from "./validators";

/** Staff roles queried via `by_role` so team members never vanish behind 150+ customers. */
export const STAFF_LIST_ROLES = [
  "admin",
  "kitchen",
  "floor",
  "cashier",
] as const;

/** Merges staff role buckets with recent members, skipping deleted rows and duplicates. */
export function mergeStaffAndRecentMembers<
  TMember extends {
    readonly _id: string;
    readonly deletedAtMs?: number;
    readonly disabled?: boolean;
  },
>(
  staffBuckets: ReadonlyArray<ReadonlyArray<TMember>>,
  recentMembers: ReadonlyArray<TMember>,
): Array<TMember> {
  const merged = new Map<string, TMember>();
  for (const bucket of staffBuckets) {
    for (const staff of bucket) {
      if (!isMemberDeleted(staff)) {
        merged.set(staff._id, staff);
      }
    }
  }
  for (const member of recentMembers) {
    if (!isMemberDeleted(member) && !merged.has(member._id)) {
      merged.set(member._id, member);
    }
  }
  return [...merged.values()];
}

export const listStaffAndMembers = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    const [admins, kitchen, floor, cashiers, recentMembers] = await Promise.all(
      [
        ctx.db
          .query("members")
          .withIndex("by_role", (q) => q.eq("role", "admin"))
          .take(100),
        ctx.db
          .query("members")
          .withIndex("by_role", (q) => q.eq("role", "kitchen"))
          .take(100),
        ctx.db
          .query("members")
          .withIndex("by_role", (q) => q.eq("role", "floor"))
          .take(100),
        ctx.db
          .query("members")
          .withIndex("by_role", (q) => q.eq("role", "cashier"))
          .take(100),
        ctx.db.query("members").order("desc").take(150),
      ],
    );
    const rows = mergeStaffAndRecentMembers(
      [admins, kitchen, floor, cashiers],
      recentMembers,
    );
    return rows.map((member) => {
      const invite = resolveMemberInviteState(member, now);
      const pendingClaim = invite.status === "active";
      const role = normalizeMemberRole(member.role);
      const isOwner = isBootstrapAdminEmail(member.email);
      return {
        id: member._id,
        email: member.email,
        name: member.name,
        role,
        isOwner,
        passCode: deriveStaffPassCode(member._id, role, isOwner),
        disabled: Boolean(member.disabled),
        invitePendingClaim: pendingClaim,
        invitedRole: pendingClaim ? invite.invitedRole : undefined,
        invitedAtMs: pendingClaim ? invite.invitedAtMs : undefined,
        avatarId: member.avatarId,
        avatarStyle: member.avatarStyle ?? "face",
        avatarImageUrl: member.avatarImageUrl,
        joinedAtMs: member.joinedAtMs,
        roleUpdatedAtMs: member.roleUpdatedAtMs,
      };
    });
  },
});

/**
 * Deletes a registered guest account on the owner's behalf.
 *
 * The account page only deletes the signed-in member, so a guest created for a
 * test could never be removed from the admin panel and its email kept showing
 * up in the guest list. The delete reuses the same privacy-preserving purge as
 * the account page: the personal data is scrubbed, the account is locked, and
 * the order and audit references stay intact.
 */
export const deleteMemberAccount = mutation({
  args: {
    sessionToken: v.string(),
    targetMemberId: v.id("members"),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
    const target = await ctx.db.get("members", args.targetMemberId);
    if (!target || isMemberDeleted(target)) {
      return {
        ok: false as const,
        errorEn: "That account no longer exists.",
        errorAr: "الحساب ده مش موجود.",
      };
    }
    // A live staff grant must be removed first: deleting the account while it
    // still holds a role would leave an access grant behind.
    if (normalizeMemberRole(target.role) !== "customer") {
      return {
        ok: false as const,
        errorEn: "Remove the staff role first, then delete the account.",
        errorAr: "شيل صلاحية الطاقم الأول، بعدين امسح الحساب.",
      };
    }
    if (isBootstrapAdminEmail(target.email)) {
      return {
        ok: false as const,
        errorEn: "The owner account cannot be deleted.",
        errorAr: "حساب المالك ما ينحذفش.",
      };
    }

    await purgeDeletedMemberData(ctx, target._id, target.email);
    await writeAuditLog(ctx, {
      actor,
      action: "staff.account_deleted",
      targetType: "member",
      targetId: target._id,
      // The email is scrubbed by the purge, so the audit trail must not keep a
      // copy of it either. The member id identifies the record.
      summary: "Deleted guest account",
    });
    return { ok: true as const };
  },
});

export const setMemberRole = mutation({
  args: {
    sessionToken: v.string(),
    targetMemberId: v.id("members"),
    role: memberRoleValidator,
    // What the admin's screen showed. Refuses the edit when someone else changed it first.
    expectedRole: v.optional(memberRoleValidator),
  },
  handler: (ctx, args) => handleSetMemberRole(ctx, args),
});

export const inviteStaffMember = mutation({
  args: {
    sessionToken: v.string(),
    email: v.string(),
    role: v.union(
      v.literal("kitchen"),
      v.literal("floor"),
      v.literal("cashier"),
      v.literal("admin"),
    ),
    name: v.optional(v.string()),
    // What the admin's screen showed. Refuses the invite when someone else changed it first.
    expectedRole: v.optional(memberRoleValidator),
  },
  handler: (ctx, args) => handleInviteStaffMember(ctx, args),
});

/** Signs a team member out of every device without touching their role. */
export const revokeMemberSessions = mutation({
  args: {
    sessionToken: v.string(),
    targetMemberId: v.id("members"),
  },
  handler: (ctx, args) => handleRevokeMemberSessions(ctx, args),
});

/** Retries a failed Stripe cancellation refund using the original idempotency keys. */
export const retryOrderRefund = mutation({
  args: {
    sessionToken: v.string(),
    ticketCode: v.string(),
  },
  handler: (ctx, args) => handleAdminRetryOrderRefund(ctx, args),
});

export const listAuditLogs = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const rows = await ctx.db
      .query("auditLogs")
      .withIndex("by_created")
      .order("desc")
      .take(80);
    return rows.map((row) => ({
      id: row._id,
      actorName: row.actorName,
      actorRole: row.actorRole,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      summary: row.summary,
      createdAtMs: row.createdAtMs,
    }));
  },
});
