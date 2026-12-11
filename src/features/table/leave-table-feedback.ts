/** Shared leave-table action wrapper: explains why a guest could not leave yet. */
import type { LeaveTableResult } from "@/app/store/types";
import { toast } from "@/components/ui/toast";

export type LeaveTableFn = (opts?: { readonly takeOutMyDishes?: boolean }) => Promise<LeaveTableResult>;

/** Their share in a split is still open: the caller asks before taking their dishes out. */
export interface UnpaidShareOutcome {
  readonly unpaidSharePiasters: number;
  /** Nobody else is seated: leaving cancels the waiting order instead of re-splitting it. */
  readonly lastGuest: boolean;
}

export async function leaveTableWithFeedback(
  leaveTable: LeaveTableFn,
  isAr: boolean,
  onSuccess?: () => void,
  opts?: { readonly takeOutMyDishes?: boolean },
): Promise<boolean | UnpaidShareOutcome> {
  const res = await leaveTable(opts);
  if (res.ok) {
    onSuccess?.();
    return true;
  }
  if (res.reason === "unpaid_share") {
    return { unpaidSharePiasters: res.sharePiasters ?? 0, lastGuest: res.lastGuest ?? false };
  }
  if (res.reason === "payment_in_progress") {
    toast.add({
      type: "info",
      title: isAr ? "في حد بيدفع الحساب دلوقتي" : "A tablemate is paying right now",
      description: isAr
        ? "الدفع ده فيه حصتك. ممكن ياخد لحد 3 دقايق، وبعدها تقدر تمشي."
        : "Their payment includes your share. It can take up to 3 minutes, then you can leave.",
    });
    return false;
  }
  toast.add({
    type: "error",
    title:
      res.reason === "active_kitchen_order"
        ? isAr
          ? "في طلب مدفوع لسه في المطبخ"
          : "A paid order is still in the kitchen"
        : isAr
          ? "مقدرناش نخرجك من الترابيزة"
          : "Couldn't leave the table",
    description:
      res.reason === "active_kitchen_order"
        ? isAr
          ? "الأكل اللي اتدفع لسه بيتحضر. استنى لحد ما يوصل، أو كلم الكاشير."
          : "Food that was paid for is still being made. Wait until it arrives, or ask our team."
        : isAr
          ? "جرب تاني بعد لحظة."
          : "Please try again in a moment.",
  });
  return false;
}

/** For leave buttons without the confirm step: an open share means "use Leave Table". */
export function leftOrExplainShare(result: boolean | UnpaidShareOutcome, isAr: boolean): boolean {
  if (typeof result === "boolean") {
    return result;
  }
  toast.add({
    type: "info",
    title: isAr ? "حصتك في طلب الترابيزة لسه مادفعتهاش" : "Your share of the table's order isn't paid",
    description: isAr
      ? "ادفعها، أو اختار \"مغادرة الترابيزة\" عشان تشيل أطباقك وتمشي."
      : "Pay it, or use \"Leave Table\" to take your dishes out and go.",
  });
  return false;
}
