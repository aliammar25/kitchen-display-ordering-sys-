/** Account danger-zone row. */
import { AppIcon, Delete02Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";

export function AccountDangerZoneRow({
  isStaff,
  isAr,
  onRequestDelete,
}: {
  readonly isStaff: boolean;
  readonly isAr: boolean;
  readonly onRequestDelete: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-surface-tint px-6 py-4 sm:px-7">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-bold text-foreground">
          {isStaff
            ? isAr
              ? "صلاحية الطاقم وإدارة الحساب"
              : "Staff Role & Account Governance"
            : isAr
              ? "حذف الحساب نهائياً"
              : "Delete Account"}
        </span>
        <span className="text-xs text-muted-foreground">
          {isStaff
            ? isAr
              ? "دورك الوظيفي وحذف الحساب للطاقم يتم فقط من خلال إدارة كريف."
              : "Your staff role and account offboarding are managed exclusively by a Krave Admin."
            : isAr
              ? "يمسح ملفك والمفضلة ويلغي الحجوزات القادمة بدون استرجاع."
              : "Permanently removes your profile, favorites, and upcoming bookings."}
        </span>
      </div>

      {isStaff ? (
        <span className="inline-flex items-center rounded-full bg-raised px-3 py-1.5 text-xs font-bold text-muted-foreground">
          {isAr ? "بإشراف الإدارة" : "Admin-managed"}
        </span>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRequestDelete}
          className="rounded-full text-xs font-bold text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <AppIcon icon={Delete02Icon} size={14} data-icon="inline-start" />
          <span>{isAr ? "حذف حسابي" : "Delete Account"}</span>
        </Button>
      )}
    </div>
  );
}
