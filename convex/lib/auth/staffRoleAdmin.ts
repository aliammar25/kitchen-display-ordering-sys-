/**
 * Owner/admin staff-account actions: role changes, invitations, and signing a
 * member out of every device.
 *
 * Handlers live here so `convex/admin.ts` stays a short list of validated entry
 * points. Every handler calls `requireRole(ctx, token, ["admin"])` itself.
 *
 * Invariants: the last active admin can never be demoted, the owner account can
 * never be demoted, only the owner may grant or change `admin`, and a role change
 * or account deletion ends the member's live sessions immediately.
 */
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { isValidEmailAddress } from "../security/validation";
import {
  deriveNameFromEmail,
  isMemberDeleted,
  pickDefaultAvatarId,
} from "./authHelpers";
import {
  checkExpectedRole,
  countActiveAdmins,
  isBootstrapAdminEmail,
  normalizeMemberRole,
  requireRole,
  writeAuditLog,
  type MemberRole,
} from "./rbac";

export type StaffRole = "kitchen" | "floor" | "cashier" | "admin";

export interface SetMemberRoleArgs {
  readonly sessionToken: string;
  readonly targetMemberId: Id<"members">;
  readonly role: MemberRole;
  /** What the admin's screen showed; refuses an edit from a stale screen. */
  readonly expectedRole?: MemberRole;
}

export interface InviteStaffMemberArgs {
  readonly sessionToken: string;
  readonly email: string;
  readonly role: StaffRole;
  readonly name?: string;
  /** What the admin's screen showed; refuses an invite from a stale screen. */
  readonly expectedRole?: MemberRole;
}

function isStrictlyValidStaffEmail(email: string): boolean {
  if (!isValidEmailAddress(email) || email.length > 120) {
    return false;
  }
  const [localPart, domainPart] = email.split("@");
  if (!localPart || !domainPart) {
    return false;
  }
  if (
    localPart.startsWith(".") ||
    localPart.endsWith(".") ||
    localPart.includes("..") ||
    domainPart.startsWith(".") ||
    domainPart.endsWith(".") ||
    domainPart.includes("..")
  ) {
    return false;
  }
  return true;
}

async function deleteMemberSessions(
  ctx: MutationCtx,
  memberId: Id<"members">,
): Promise<number> {
  const sessions = await ctx.db
    .query("authSessions")
    .withIndex("by_member", (q) => q.eq("memberId", memberId))
    .collect();
  for (const session of sessions) {
    await ctx.db.delete("authSessions", session._id);
  }
  return sessions.length;
}

export async function handleSetMemberRole(
  ctx: MutationCtx,
  args: SetMemberRoleArgs,
) {
  const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
  const target = await ctx.db.get("members", args.targetMemberId);
  if (!target || isMemberDeleted(target)) {
    return {
      ok: false as const,
      errorEn: "Member not found.",
      errorAr: "العضو غير موجود.",
    };
  }

  const currentRole = normalizeMemberRole(target.role);
  const expected = checkExpectedRole(args.expectedRole, currentRole);
  if (!expected.ok) {
    return expected;
  }
  const actorIsOwner = isBootstrapAdminEmail(actor.email);

  if (!actorIsOwner && (args.role === "admin" || currentRole === "admin")) {
    return {
      ok: false as const,
      errorEn:
        "Only the restaurant owner can grant or modify Admin permissions.",
      errorAr: "المالك الأساسي فقط يمكنه منح أو تعديل صلاحية الإدارة.",
    };
  }

  if (target._id === actor.memberId && args.role !== "admin") {
    return {
      ok: false as const,
      errorEn: "You cannot demote your own admin account.",
      errorAr: "لا يمكنك خفض صلاحية حسابك الإداري بنفسك.",
    };
  }

  if (isBootstrapAdminEmail(target.email) && args.role !== "admin") {
    return {
      ok: false as const,
      errorEn: "Bootstrap owner admin accounts cannot be demoted.",
      errorAr: "لا يمكن خفض صلاحية حساب المدير الأساسي.",
    };
  }

  if (currentRole === "admin" && args.role !== "admin") {
    const activeAdmins = await countActiveAdmins(ctx);
    if (activeAdmins <= 1) {
      return {
        ok: false as const,
        errorEn: "At least one active admin must remain assigned at all times.",
        errorAr: "لازم يفضل فيه حساب مدير واحد على الأقل مفعل.",
      };
    }
  }

  const now = Date.now();
  // If target has never verified via Google/Email OTP yet and is being set to a staff role,
  // keep it pending verification rather than bypassing invite claim; setting to customer revokes invite.
  const isUnverifiedAccount =
    target.invitePendingClaim === true && !target.authProvider;

  if (isUnverifiedAccount && args.role !== "customer") {
    await ctx.db.patch("members", target._id, {
      role: "customer",
      invitedRole: args.role,
      invitedByMemberId: actor.memberId,
      invitePendingClaim: true,
      invitedAtMs: now,
      roleUpdatedAtMs: now,
      roleUpdatedByMemberId: actor.memberId,
    });
  } else {
    await ctx.db.patch("members", target._id, {
      role: args.role,
      invitePendingClaim: false,
      invitedRole: undefined,
      invitedAtMs: undefined,
      roleUpdatedAtMs: now,
      roleUpdatedByMemberId: actor.memberId,
    });
  }

  if (currentRole !== "customer" && currentRole !== args.role) {
    await deleteMemberSessions(ctx, target._id);
  }

  await writeAuditLog(ctx, {
    actor,
    action:
      isUnverifiedAccount && args.role === "customer"
        ? "staff.invite_revoked"
        : "staff.role_change",
    targetType: "member",
    targetId: target.email,
    summary:
      isUnverifiedAccount && args.role === "customer"
        ? `Revoked pending staff invite for ${target.email}`
        : `Changed ${target.name} (${target.email}) role from ${currentRole} to ${args.role}`,
  });

  return { ok: true as const };
}

export async function handleInviteStaffMember(
  ctx: MutationCtx,
  args: InviteStaffMemberArgs,
) {
  const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
  const actorIsOwner = isBootstrapAdminEmail(actor.email);
  if (args.role === "admin" && !actorIsOwner) {
    return {
      ok: false as const,
      errorEn: "Only the restaurant owner can invite or promote an Admin.",
      errorAr: "المالك الأساسي فقط يمكنه دعوة أو ترقية مدير نظام.",
    };
  }
  const normalizedEmail = args.email.trim().toLowerCase().slice(0, 120);
  if (!isStrictlyValidStaffEmail(normalizedEmail)) {
    return {
      ok: false as const,
      errorEn: "Enter a valid staff email address.",
      errorAr: "اكتب بريد إلكتروني صحيح للموظف.",
    };
  }

  const existing = await ctx.db
    .query("members")
    .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
    .unique();

  const now = Date.now();

  if (existing) {
    const currentRole = normalizeMemberRole(existing.role);
    const expected = checkExpectedRole(args.expectedRole, currentRole);
    if (!expected.ok) {
      return expected;
    }
    if (!actorIsOwner && currentRole === "admin") {
      return {
        ok: false as const,
        errorEn: "Only the restaurant owner can modify an Admin account's role.",
        errorAr: "المالك الأساسي فقط يمكنه تعديل صلاحية حساب مدير نظام.",
      };
    }
    if (existing._id === actor.memberId && args.role !== "admin") {
      return {
        ok: false as const,
        errorEn: "You cannot demote your own admin account.",
        errorAr: "لا يمكنك خفض صلاحية حسابك الإداري بنفسك.",
      };
    }
    if (isBootstrapAdminEmail(existing.email) && args.role !== "admin") {
      return {
        ok: false as const,
        errorEn: "Bootstrap owner admin accounts cannot be demoted.",
        errorAr: "لا يمكن خفض صلاحية حساب المدير الأساسي.",
      };
    }
    if (currentRole === "admin" && args.role !== "admin") {
      const activeAdmins = await countActiveAdmins(ctx);
      if (activeAdmins <= 1) {
        return {
          ok: false as const,
          errorEn: "Cannot demote the last active admin.",
          errorAr: "لا يمكن خفض صلاحية آخر مدير مفعل.",
        };
      }
    }

    const isAlreadyVerified =
      Boolean(existing.authProvider) && existing.invitePendingClaim !== true;

    if (isAlreadyVerified) {
      await ctx.db.patch("members", existing._id, {
        role: args.role,
        invitePendingClaim: false,
        invitedRole: undefined,
        invitedAtMs: undefined,
        roleUpdatedAtMs: now,
        roleUpdatedByMemberId: actor.memberId,
      });

      if (currentRole !== "customer" && currentRole !== args.role) {
        await deleteMemberSessions(ctx, existing._id);
      }

      await writeAuditLog(ctx, {
        actor,
        action: "staff.assign",
        targetType: "member",
        targetId: normalizedEmail,
        summary: `Assigned verified member ${existing.name} (${normalizedEmail}) as ${args.role}`,
      });
      return {
        ok: true as const,
        created: false as const,
        pendingClaim: false as const,
      };
    }

    // Refresh unaccepted invite cleanly (requires verified Google or Email OTP sign-in to activate)
    await ctx.db.patch("members", existing._id, {
      role: "customer",
      invitedRole: args.role,
      invitedByMemberId: actor.memberId,
      invitePendingClaim: true,
      invitedAtMs: now,
      roleUpdatedAtMs: now,
      roleUpdatedByMemberId: actor.memberId,
    });

    await writeAuditLog(ctx, {
      actor,
      action: "staff.invite_refreshed",
      targetType: "member",
      targetId: normalizedEmail,
      summary: `Refreshed pending ${args.role} invite for ${normalizedEmail} (awaiting verified sign-in)`,
    });
    return {
      ok: true as const,
      created: false as const,
      pendingClaim: true as const,
    };
  }

  const displayName =
    args.name?.trim().slice(0, 24) ||
    deriveNameFromEmail(normalizedEmail).slice(0, 24);
  await ctx.db.insert("members", {
    email: normalizedEmail,
    name: displayName,
    avatarId: pickDefaultAvatarId(normalizedEmail),
    avatarStyle: "face",
    dietaryNote: "",
    favoriteDishIds: [],
    role: "customer",
    invitedRole: args.role,
    invitedByMemberId: actor.memberId,
    invitePendingClaim: true,
    invitedAtMs: now,
    roleUpdatedAtMs: now,
    roleUpdatedByMemberId: actor.memberId,
    joinedAtMs: now,
  });

  await writeAuditLog(ctx, {
    actor,
    action: "staff.invite",
    targetType: "member",
    targetId: normalizedEmail,
    summary: `Invited ${displayName} (${normalizedEmail}) as ${args.role} (pending verified Google/Email sign-in)`,
  });

  return {
    ok: true as const,
    created: true as const,
    pendingClaim: true as const,
  };
}

/**
 * Signs a team member out of every phone and tablet. The admin panel uses this
 * for a lost device or the end of a shift on a shared tablet. The member's role
 * and account stay exactly as they are, and they can sign in again normally.
 */
export async function handleRevokeMemberSessions(
  ctx: MutationCtx,
  args: { readonly sessionToken: string; readonly targetMemberId: Id<"members"> },
) {
  const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
  const target = await ctx.db.get("members", args.targetMemberId);
  if (!target || isMemberDeleted(target)) {
    return {
      ok: false as const,
      errorEn: "Member not found.",
      errorAr: "العضو غير موجود.",
    };
  }
  if (target._id === actor.memberId) {
    return {
      ok: false as const,
      errorEn:
        "You are signed in on this device. Use Sign out to end your own session.",
      errorAr: "أنت مسجل دخول على الجهاز ده. استخدم تسجيل الخروج لإنهاء جلستك.",
    };
  }
  if (isBootstrapAdminEmail(target.email) && !isBootstrapAdminEmail(actor.email)) {
    return {
      ok: false as const,
      errorEn: "Only the restaurant owner can sign the owner account out of all devices.",
      errorAr: "المالك الأساسي بس هو اللي يقدر يخرج حساب المالك من كل الأجهزة.",
    };
  }

  const signedOutDevices = await deleteMemberSessions(ctx, target._id);
  await writeAuditLog(ctx, {
    actor,
    action: "staff.sessions_revoked",
    targetType: "member",
    targetId: target.email,
    summary: `Signed ${target.name} (${target.email}) out of ${signedOutDevices} ${
      signedOutDevices === 1 ? "device" : "devices"
    }`,
  });

  return { ok: true as const, signedOutDevices };
}
