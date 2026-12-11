/** Confirmation modal for cancelling an active table reservation. */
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

export function ReservationCancelDialog({
  open,
  onOpenChange,
  code,
  cancelling,
  isAr,
  onConfirm,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly code: string;
  readonly cancelling: boolean;
  readonly isAr: boolean;
  readonly onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-[26px]">
        <DialogHeader>
          <DialogTitle>
            {isAr ? `إلغاء الحجز #${code}؟` : `Cancel booking #${code}?`}
          </DialogTitle>
          <DialogDescription>
            {isAr
              ? "عند تأكيد الإلغاء هيتم تحرير الترابيزة المخصصة ليك فورا لضيوف تانيين. تقدر تعمل حجز جديد في أي وقت."
              : "Confirming will immediately release your assigned table(s) for other guests. You can always book a new slot later."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:justify-end">
          <DialogClose
            render={
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
              />
            }
          >
            {isAr ? "الاحتفاظ بالحجز" : "Keep Booking"}
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={cancelling}
            onClick={onConfirm}
            className="rounded-full font-bold"
          >
            {cancelling
              ? isAr
                ? "جاري الإلغاء..."
                : "Cancelling..."
              : isAr
                ? "نعم، إلغاء الحجز"
                : "Yes, Cancel Booking"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
