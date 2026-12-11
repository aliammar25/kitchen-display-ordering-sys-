/** Staff roster manager for assigning, changing, or revoking kitchen/cashier/admin roles. */
import { useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  Add01Icon,
  Alert02Icon,
  AppIcon,
  Logout01Icon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import type { StaffMemberSummary } from "@/data/api";
import type { MemberRole } from "@/domain/contracts";
import type { AdminDashboardData } from "@/features/admin/AdminDataBridge";
import { GuestPromotionSection } from "@/features/admin/GuestPromotionSection";
import { RevokeStaffSessionsDialog } from "@/features/admin/RevokeStaffSessionsDialog";
import { StaffRoleChangeDialog } from "@/features/admin/StaffRoleChangeDialog";
import { STAFF_ROLE_META } from "@/features/staff/staff-role-meta";
import { cn } from "@/lib/utils";

interface PendingRoleChange {
  readonly member: StaffMemberSummary;
  readonly nextRole: MemberRole;
}

export function StaffRolesPanel({ data }: { readonly data: AdminDashboardData }) {
  const { locale } = useAppAppearance();
  const { account } = useKraveStore();
  const isAr = locale === "ar";

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [inviteRole, setInviteRole] = useState<"kitchen" | "floor" | "cashier" | "admin">(
    "kitchen",
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [pendingRoleChange, setPendingRoleChange] =
    useState<PendingRoleChange | null>(null);
  const [revokeSessionsTarget, setRevokeSessionsTarget] =
    useState<StaffMemberSummary | null>(null);

  const activeStaff = useMemo(
    () =>
      data.staffMembers.filter(
        (m) => m.role !== "customer" || Boolean(m.invitePendingClaim),
      ),
    [data.staffMembers],
  );

  const registeredGuests = useMemo(
    () =>
      data.staffMembers.filter(
        (m) => m.role === "customer" && !m.invitePendingClaim,
      ),
    [data.staffMembers],
  );

  const actorIsOwner = useMemo(
    () =>
      activeStaff.some((m) => m.id === account?.id && Boolean(m.isOwner)) ||
      !data.isRemoteBackend,
    [account?.id, activeStaff, data.isRemoteBackend],
  );

  const assignableStaffRoles: ReadonlyArray<MemberRole> = actorIsOwner
    ? ["kitchen", "floor", "cashier", "admin", "customer"]
    : ["kitchen", "floor", "cashier", "customer"];

  const handleInvite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const shownMember = data.staffMembers.find(
        (member) => member.email.toLowerCase() === normalizedEmail,
      );
      const res = await data.inviteStaffMember({
        email: normalizedEmail,
        role: inviteRole,
        name: name.trim() || undefined,
        expectedRole: shownMember?.role,
      });
      if (!res.ok) {
        setErrorMsg(isAr ? res.errorAr : res.errorEn);
        return;
      }
      setEmail("");
      setName("");
      toast.add({
        type: "success",
        title: isAr
          ? "تم تعيين صلاحية الموظف بنجاح"
          : "Staff member role assigned",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const executeRoleChange = async (
    member: StaffMemberSummary,
    nextRole: MemberRole,
  ) => {
    setUpdatingId(member.id);
    setErrorMsg(null);
    try {
      const res = await data.setMemberRole(member.id, nextRole, member.role);
      if (!res.ok) {
        setErrorMsg(isAr ? res.errorAr : res.errorEn);
        toast.add({
          type: "error",
          title: isAr ? res.errorAr : res.errorEn,
        });
        return;
      }
      toast.add({
        type: "success",
        title:
          nextRole === "customer"
            ? isAr
              ? `تم سحب صلاحية الطاقم من ${member.name}`
              : `Removed ${member.name} from staff team`
            : isAr
              ? `تم تحديث صلاحية ${member.name}`
              : `Updated ${member.name}'s role`,
      });
    } finally {
      setUpdatingId(null);
      setPendingRoleChange(null);
    }
  };

  const handleRemoveGuest = async (guest: StaffMemberSummary) => {
    setUpdatingId(guest.id);
    try {
      const res = await data.deleteMemberAccount(guest.id);
      if (!res.ok) {
        toast.add({
          type: "error",
          title: isAr ? "تعذر حذف الحساب" : "Could not delete the account",
          description: isAr ? res.errorAr : res.errorEn,
        });
        return;
      }
      toast.add({
        type: "success",
        title: isAr ? "تم حذف الحساب" : "Account deleted",
        description: guest.email,
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const requestRoleChange = (
    member: StaffMemberSummary,
    nextRole: MemberRole,
  ) => {
    if (member.role === nextRole) {
      return;
    }
    const needsConfirm =
      nextRole === "customer" ||
      nextRole === "admin" ||
      member.role === "admin" ||
      member.role === "customer";
    if (needsConfirm) {
      setPendingRoleChange({ member, nextRole });
      return;
    }
    void executeRoleChange(member, nextRole);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Invite / Pre-Provision Staff Card */}
      <form
        onSubmit={(e) => void handleInvite(e)}
        className="flex flex-col gap-3 rounded-[24px] bg-card p-5 shadow-card"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            {isAr ? "دعوة أو تعيين موظف جديد" : "Invite or Assign Staff"}
          </h2>
          {actorIsOwner ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-ink dark:text-primary">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
              <span>{isAr ? "المالك · صلاحية كاملة" : "Owner · Full Access"}</span>
            </span>
          ) : null}
        </div>

        {errorMsg ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-2xl bg-destructive/10 px-3 py-2 text-xs font-bold text-destructive"
          >
            <AppIcon icon={Alert02Icon} size={14} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={isAr ? "إيميل الموظف..." : "staff@krave.eg"}
            className="h-10 rounded-2xl sm:col-span-5"
          />
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isAr ? "الاسم (اختياري)" : "Name (optional)"}
            className="h-10 rounded-2xl sm:col-span-3"
          />
          <select
            value={inviteRole}
            onChange={(e) =>
              setInviteRole(e.target.value as "kitchen" | "floor" | "cashier" | "admin")
            }
            className="h-10 rounded-2xl border border-input bg-background px-3 text-xs font-bold sm:col-span-2"
          >
            <option value="kitchen">{isAr ? "مطبخ (KDS)" : "Kitchen"}</option>
            <option value="floor">{isAr ? "طاقم الصالة" : "Floor staff"}</option>
            <option value="cashier">{isAr ? "كاشير (POS)" : "Cashier"}</option>
            {actorIsOwner ? (
              <option value="admin">{isAr ? "مدير النظام" : "Admin"}</option>
            ) : null}
          </select>
          <Button
            type="submit"
            disabled={submitting}
            className="h-10 rounded-full text-xs font-bold sm:col-span-2"
          >
            <AppIcon icon={Add01Icon} size={14} data-icon="inline-start" />
            <span>{isAr ? "تعيين" : "Assign"}</span>
          </Button>
        </div>
      </form>

      {/* Active Staff Team ONLY (Zero Guests Mixed In!) */}
      <div className="overflow-hidden rounded-[24px] bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 pb-3">
          <h3 className="text-sm font-bold text-foreground tabular-price">
            {isAr
              ? `فريق العمل النشط (${activeStaff.length})`
              : `Active Staff Team (${activeStaff.length})`}
          </h3>
        </div>
        <div className="flex flex-col gap-1 p-2 pt-0">
          {activeStaff.map((member) => {
            const isSelf = account?.id === member.id;
            const roleMeta = STAFF_ROLE_META[member.role];
            const lockedByHierarchy =
              Boolean(member.isOwner) ||
              (!actorIsOwner && member.role === "admin");
            const effectiveRole =
              member.invitePendingClaim && member.invitedRole
                ? member.invitedRole
                : member.role;
            return (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3.5 py-3 transition-colors hover:bg-surface-tint/60"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <AvatarDot
                    avatarId={member.avatarId}
                    name={member.name}
                    mode={member.avatarStyle}
                    imageUrl={member.avatarImageUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="truncate text-sm font-bold text-foreground">
                        {member.name}
                      </span>
                      {isSelf ? (
                        <span className="text-xs font-bold text-muted-foreground">
                          {isAr ? "أنت" : "You"}
                        </span>
                      ) : null}
                      {member.isOwner ? (
                        <span className="text-xs font-bold text-primary-ink dark:text-primary">
                          {isAr ? "المالك" : "Owner"}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {member.email}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-xs font-bold",
                      member.invitePendingClaim
                        ? "text-primary-ink dark:text-primary"
                        : effectiveRole === "cashier"
                          ? "text-status-ready"
                          : effectiveRole === "customer"
                            ? "text-muted-foreground"
                            : "text-primary-ink dark:text-primary",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        member.invitePendingClaim
                          ? "bg-primary"
                          : effectiveRole === "cashier"
                            ? "bg-status-ready"
                            : effectiveRole === "customer"
                              ? "bg-muted-foreground"
                              : "bg-primary",
                      )}
                    />
                    <span>
                      {member.invitePendingClaim && member.invitedRole
                        ? isAr
                          ? `دعوة معلّقة · ${STAFF_ROLE_META[member.invitedRole].labelAr}`
                          : `Pending sign-in · ${STAFF_ROLE_META[member.invitedRole].labelEn}`
                        : isAr
                          ? roleMeta.labelAr
                          : roleMeta.labelEn}
                    </span>
                  </span>

                  {isSelf ? null : (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={updatingId === member.id}
                      onClick={() => setRevokeSessionsTarget(member)}
                      className="h-8 rounded-full px-3 text-xs font-bold text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    >
                      <AppIcon
                        icon={Logout01Icon}
                        size={14}
                        data-icon="inline-start"
                      />
                      <span>
                        {isAr ? "اخرج من كل الأجهزة" : "Sign out all devices"}
                      </span>
                    </Button>
                  )}

                  <select
                    aria-label={isAr ? "تغيير الصلاحية" : "Change role"}
                    disabled={
                      isSelf || lockedByHierarchy || updatingId === member.id
                    }
                    value={member.role}
                    onChange={(e) =>
                      requestRoleChange(member, e.target.value as MemberRole)
                    }
                    className="h-8 rounded-full bg-surface-tint px-3 text-xs font-bold text-foreground disabled:opacity-50"
                  >
                    {(assignableStaffRoles.includes(member.role)
                      ? assignableStaffRoles
                      : [member.role, ...assignableStaffRoles]
                    ).map((r) => (
                      <option key={r} value={r}>
                        {r === "customer"
                          ? isAr
                            ? "سحب صلاحية الطاقم (ضيف)"
                            : "Remove from Staff (Guest)"
                          : isAr
                            ? STAFF_ROLE_META[r].labelAr
                            : STAFF_ROLE_META[r].labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <GuestPromotionSection
        guests={registeredGuests}
        actorIsOwner={actorIsOwner}
        updatingId={updatingId}
        isAr={isAr}
        onPromote={requestRoleChange}
        onRemove={handleRemoveGuest}
      />

      {/* Role Change / Demotion Confirmation Modal */}
      {pendingRoleChange ? (
        <StaffRoleChangeDialog
          member={pendingRoleChange.member}
          nextRole={pendingRoleChange.nextRole}
          isAr={isAr}
          busy={updatingId === pendingRoleChange.member.id}
          onClose={() => setPendingRoleChange(null)}
          onConfirm={() =>
            executeRoleChange(
              pendingRoleChange.member,
              pendingRoleChange.nextRole,
            )
          }
        />
      ) : null}

      {/* Sign one team member out of every device (lost phone, end of shift) */}
      <RevokeStaffSessionsDialog
        member={revokeSessionsTarget}
        isAr={isAr}
        onClose={() => setRevokeSessionsTarget(null)}
        onRevoke={data.revokeMemberSessions}
      />

    </div>
  );
}
