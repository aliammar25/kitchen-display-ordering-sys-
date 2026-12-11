/** Bilingual heading and status summary builders for live order tracking. */
import type { KitchenOrder } from "@/app/store/store-context";

export function getLiveOrderTitle(
  order: KitchenOrder,
  isAr: boolean,
  hasSplitShares: boolean,
): string {
  if (order.status === "cancelled") {
    return isAr ? "تم إلغاء الطلب" : "Order cancelled";
  }
  if (order.paymentStatus !== "paid") {
    return hasSplitShares
      ? isAr
        ? "بانتظار استكمال حصص الترابيزة"
        : "Waiting for remaining shares"
      : isAr
        ? "بانتظار الدفع عند الكاشير"
        : "Awaiting payment at cashier";
  }
  if (order.status === "ready") {
    return isAr
      ? "طلبك جاهز وفي طريقه للترابيزة"
      : "Your order is heading to your table";
  }
  if (order.status === "served") {
    return isAr ? "اتقدم على الترابيزة" : "Served to your table";
  }
  if (order.status === "firing") {
    return isAr ? "طلبك على النار دلوقتي" : "Firing fresh in the kitchen";
  }
  return isAr ? "تم استلام طلبك في المطبخ" : "Order received by kitchen";
}
