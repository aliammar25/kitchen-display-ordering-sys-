/** Confirmation that signs one team member out of every phone and tablet. */
import { useState } from "react";
import { ConfirmActionDialog } from "@/components/shared/ConfirmActionDialog";
import { toast } from "@/components/ui/toast";
import type { StaffMemberSummary } from "@/data/api";
import type { AdminMutationResult } from "@/features/admin/admin-dashboard-data";

interface RevokeStaffSessionsDialogProps {
  readonly member: StaffMemberSummary | null;
  readonly isAr: boolean;
  readonly onClose: () => void;
  readonly onRevoke: (memberId: string) => Promise<AdminMutationResult>;
}

export function RevokeStaffSessionsDialog({
  member,
  isAr,
  onClose,
  onRevoke,
}: RevokeStaffSessionsDialogProps) {
  const [busy, setBusy] = useState(false);

  if (!member) {
    return null;
  }

  const handleConfirm = async () => {
    setBusy(true);
    try {
      const res = await onRevoke(member.id);
      if (!res.ok) {
        toast.add({
          type: "error",
          title: isAr ? "تعذر تسجيل الخروج" : "Could not sign them out",
          description: isAr ? res.errorAr : res.errorEn,
        });
        return;
      }
      toast.add({
        type: "success",
        title: isAr
          ? `تم تسجيل خروج ${member.name} من كل الأجهزة`
          : `Signed ${member.name} out of all devices`,
      });
      onClose();
    } catch {
      toast.add({
        type: "error",
        title: isAr ? "تعذر تسجيل الخروج" : "Could not sign them out",
        description: isAr
          ? "حصلت مشكلة في الاتصال. جرب تاني."
          : "The connection failed. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmActionDialog
      open
      onOpenChange={(open) => !open && onClose()}
      tone="warning"
      title={
        isAr
          ? `تسجيل خروج ${member.name} من كل الأجهزة؟`
          : `Sign ${member.name} out of every device?`
      }
      description={
        isAr
          ? "كل موبايل أو تابلت داخل بحساب الموظف ده هيتسجل خروجه دلوقتي. يقدر يدخل تاني بـ Google أو كود الإيميل."
          : "Every phone and tablet signed in with this account is signed out now. They can sign in again with Google or an email code."
      }
      details={[
        {
          label: isAr ? "العضو" : "Member",
          value: `${member.name} (${member.email})`,
        },
      ]}
      warningNote={
        isAr
          ? "استخدم ده لو جهاز ضاع أو خلص الشيفت على تابلت مشترك."
          : "Use this for a lost device or at the end of a shift on a shared tablet."
      }
      confirmLabel={isAr ? "اخرج من كل الأجهزة" : "Sign out everywhere"}
      cancelLabel={isAr ? "تراجع" : "Cancel"}
      busy={busy}
      onConfirm={() => void handleConfirm()}
    />
  );
}
