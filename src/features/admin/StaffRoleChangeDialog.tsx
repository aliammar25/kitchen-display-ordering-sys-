/** Confirmation that changes or removes a team member's role, with the session warning. */
import { ConfirmActionDialog } from "@/components/shared/ConfirmActionDialog";
import type { StaffMemberSummary } from "@/data/api";
import type { MemberRole } from "@/domain/contracts";
import { STAFF_ROLE_META } from "@/features/staff/staff-role-meta";

interface StaffRoleChangeDialogProps {
  readonly member: StaffMemberSummary;
  readonly nextRole: MemberRole;
  readonly isAr: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void | Promise<void>;
}

export function StaffRoleChangeDialog({
  member,
  nextRole,
  isAr,
  busy,
  onClose,
  onConfirm,
}: StaffRoleChangeDialogProps) {
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(open) => !open && onClose()}
      tone={nextRole === "customer" ? "destructive" : "warning"}
      title={
        nextRole === "customer"
          ? isAr
            ? `سحب صلاحية الطاقم من ${member.name}؟`
            : `Remove ${member.name} from Staff?`
          : isAr
            ? `تغيير صلاحية ${member.name}؟`
            : `Change ${member.name}'s role?`
      }
      description={
        nextRole === "customer"
          ? isAr
            ? "سيفقد هذا الحساب الوصول فوراً لجميع شاشات الإدارة والكاشير والمطبخ."
            : "This account will immediately lose access to all FlameLink staff workspaces."
          : isAr
            ? "سيتم تحديث صلاحيات الوصول فوراً وتسجيل التغيير في سجل المراجعة."
            : "Workspace permissions update immediately and are logged in the Admin Audit Log."
      }
      details={[
        {
          label: isAr ? "العضو" : "Member",
          value: `${member.name} (${member.email})`,
        },
        {
          label: isAr ? "الصلاحية الحالية" : "Current role",
          value: isAr
            ? STAFF_ROLE_META[member.role].labelAr
            : STAFF_ROLE_META[member.role].labelEn,
        },
        {
          label: isAr ? "الصلاحية الجديدة" : "New role",
          value: isAr
            ? STAFF_ROLE_META[nextRole].labelAr
            : STAFF_ROLE_META[nextRole].labelEn,
        },
      ]}
      warningNote={
        member.role !== "customer"
          ? isAr
            ? "سيتم إنهاء جلسات تسجيل الدخول الحالية لهذا الموظف تلقائياً لإعادة التحقق بالصلاحية الجديدة."
            : "All active sessions for this team member will be signed out immediately to enforce the new permissions."
          : undefined
      }
      confirmLabel={
        nextRole === "customer"
          ? isAr
            ? "تأكيد سحب الصلاحية"
            : "Confirm Remove Staff"
          : isAr
            ? "تأكيد تغيير الصلاحية"
            : "Confirm Role Change"
      }
      cancelLabel={isAr ? "تراجع" : "Cancel"}
      busy={busy}
      onConfirm={onConfirm}
    />
  );
}
