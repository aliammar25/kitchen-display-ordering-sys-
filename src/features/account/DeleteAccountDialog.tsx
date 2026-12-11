/** Typed-confirmation destructive modal for permanent member account deletion. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";

interface DeleteAccountDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly accountEmail: string;
  readonly isAr: boolean;
  readonly onDeleteAccount: () => Promise<boolean>;
  readonly onDeleted: () => void;
}

export function DeleteAccountDialog({
  open,
  onOpenChange,
  accountEmail,
  isAr,
  onDeleteAccount,
  onDeleted,
}: DeleteAccountDialogProps) {
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const isConfirmMatched =
    confirmText.trim().toUpperCase() === "DELETE" ||
    confirmText.trim() === "حذف";

  const handleConfirmDelete = async () => {
    if (!isConfirmMatched || deleting) {
      return;
    }
    setDeleting(true);
    try {
      const ok = await onDeleteAccount();
      if (ok) {
        onOpenChange(false);
        setConfirmText("");
        onDeleted();
        toast.add({
          type: "info",
          title: isAr ? "تم حذف حسابك نهائيا" : "Account permanently deleted",
          description: isAr
            ? "تم مسح بيانات حسابك وجلسات الدخول بنجاح."
            : "Your profile and active sessions have been removed.",
        });
      } else {
        toast.add({
          type: "error",
          title: isAr
            ? "تعذر حذف الحساب حاليا. جرب تاني."
            : "Could not delete account right now. Please try again.",
        });
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen) {
          setConfirmText("");
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-destructive">
            {isAr
              ? "تأكيد حذف الحساب نهائيا"
              : "Permanently delete account?"}
          </DialogTitle>
          <DialogDescription className="min-w-0 [overflow-wrap:anywhere]">
            {isAr
              ? `سيتم حذف الحساب (${accountEmail}) وكل بياناتك ومفضلتك وجلساتك فورا بدون إمكانية الاسترجاع.`
              : `Your account (${accountEmail}), saved preferences, favorites, and active sessions will be permanently erased.`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <label
            htmlFor="delete-account-confirm-input"
            className="text-xs font-bold text-foreground"
          >
            {isAr ? (
              <>
                اكتب <span className="text-destructive">حذف</span>{" "}
                أو <span className="text-destructive">DELETE</span>{" "}
                للتأكيد
              </>
            ) : (
              <>
                Type <span className="text-destructive">DELETE</span>{" "}
                to confirm
              </>
            )}
          </label>
          <Input
            id="delete-account-confirm-input"
            autoComplete="off"
            value={confirmText}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder={isAr ? "حذف أو DELETE" : "DELETE"}
          />
        </div>

        <DialogFooter>
          <DialogClose
            render={
              <Button type="button" variant="outline" disabled={deleting} />
            }
          >
            {isAr ? "إلغاء" : "Cancel"}
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={!isConfirmMatched || deleting}
            onClick={() => {
              void handleConfirmDelete();
            }}
          >
            {deleting
              ? isAr
                ? "جاري الحذف..."
                : "Deleting..."
              : isAr
                ? "تأكيد الحذف النهائي"
                : "Delete Permanently"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
