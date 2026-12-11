/** Confirmation modal for signing out of customer accounts or ending staff shifts. */
import { useAppAppearance } from "@/app/locale-context";
import { AppIcon, Logout01Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface SignOutConfirmDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
  readonly variant?: "account" | "shift";
  readonly accountEmail?: string;
  readonly surface?: "warm" | "dark-pass";
}

export function SignOutConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  variant = "account",
  accountEmail,
  surface = "warm",
}: SignOutConfirmDialogProps) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const isShift = variant === "shift";
  const isDarkPass = surface === "dark-pass";

  const title = isShift
    ? isAr
      ? "إنهاء الشيفت وتسجيل الخروج؟"
      : "End shift and sign out?"
    : isAr
      ? "تسجيل الخروج من كريف؟"
      : "Sign out of Krave?";

  const description = isShift
    ? isAr
      ? "ستخرج من شاشة الطاقم وتحتاج لتسجيل الدخول مرة أخرى للعودة إلى مساحة العمل."
      : "You'll be signed out of the staff console and will need to sign in again to resume work."
    : accountEmail
      ? isAr
        ? `سيتم تسجيل الخروج من (${accountEmail}) على هذا الجهاز. ستظل طلباتك وحجوزاتك محفوظة بأمان عند تسجيل الدخول مجدداً.`
        : `You'll sign out of ${accountEmail} on this device. Your orders, favorites, and reservations stay safely saved for next time.`
      : isAr
        ? "ستظل طلباتك وحجوزاتك محفوظة بأمان عند تسجيل الدخول مجدداً."
        : "Your orders, favorites, and reservations stay safely saved for next time.";

  const confirmLabel = isShift
    ? isAr
      ? "إنهاء الشيفت"
      : "End Shift"
    : isAr
      ? "تسجيل الخروج"
      : "Sign Out";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        data-surface={isDarkPass ? "dark-pass" : undefined}
        className={cn(
          "gap-5 p-6 sm:max-w-sm",
          isDarkPass
            ? "bg-pass-surface text-white ring-1 ring-white/10"
            : "bg-popover text-popover-foreground",
        )}
      >
        <div className="flex flex-col items-center gap-3.5 text-center sm:items-start sm:text-start">
          <div
            className={cn(
              "flex size-11 items-center justify-center rounded-2xl",
              isDarkPass
                ? "bg-primary/10 text-primary"
                : "bg-destructive/12 text-destructive",
            )}
          >
            <AppIcon icon={Logout01Icon} size={20} />
          </div>
          <DialogHeader className="gap-1.5">
            <DialogTitle
              className={cn(
                "text-lg font-bold tracking-tight",
                isDarkPass ? "text-white" : "text-foreground",
              )}
            >
              {title}
            </DialogTitle>
            <DialogDescription
              className={cn(
                "text-sm leading-relaxed",
                isDarkPass ? "text-zinc-300" : "text-muted-foreground",
              )}
            >
              {description}
            </DialogDescription>
          </DialogHeader>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={() => onOpenChange(false)}
            className={cn(
              "h-11 w-full rounded-full font-bold sm:w-auto sm:flex-1",
              isDarkPass
                ? "bg-white/10 text-white hover:bg-white/15"
                : "bg-secondary/80 text-foreground hover:bg-secondary",
            )}
          >
            {isAr ? "إلغاء" : "Cancel"}
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="lg"
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
            className="h-11 w-full rounded-full font-bold sm:w-auto sm:flex-1"
          >
            <AppIcon icon={Logout01Icon} size={15} data-icon="inline-start" />
            <span>{confirmLabel}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
