/** Cashier desk copy helpers for unpaid orders that include held (uncaptured) card shares. */
import type { KitchenOrder } from "@/domain/contracts";

export interface CashierOrderCopySlice {
  readonly id: string;
  readonly splitShares?: KitchenOrder["splitShares"];
  readonly captureState?: "capturing" | "captured";
}

export function hasHeldCardShares(order: CashierOrderCopySlice): boolean {
  if (order.captureState === "capturing") {
    return true;
  }
  return Boolean(
    order.splitShares?.some(
      (share) =>
        share.paid &&
        (share.holdStatus === "held" || share.holdStatus === "capturing"),
    ),
  );
}

export function cashierCardPartPrefix(
  order: CashierOrderCopySlice,
  isAr: boolean,
): string {
  if (hasHeldCardShares(order)) {
    return isAr ? "محجوز بالكارت، بيتخصم سوا: " : "Card held, charged together: ";
  }
  return isAr ? "اتدفع بالكارت " : "Already paid by card: ";
}

export function cashierConfirmToastTitle(
  order: CashierOrderCopySlice,
  isAr: boolean,
): string {
  if (hasHeldCardShares(order)) {
    return isAr
      ? "اتحصّل الكاش. الكروت بتتخصم دلوقتي؛ المطبخ هيستلم الطلب أول ما تعدي."
      : "Cash taken. Cards charging now; the kitchen gets it once they go through.";
  }
  return isAr
    ? `تم تحصيل #${order.id} وإرساله للمطبخ`
    : `Paid, #${order.id} fired to Kitchen KDS`;
}
