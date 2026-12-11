/** Confirmation dialog copy builders for admin order status and cancel actions. */
import type { KitchenOrder } from "@/app/store/store-context";
import type { ConfirmDetailRow } from "@/components/shared/ConfirmActionDialog";
import type { KdsOrderStatus } from "@/domain/contracts";
import { amountStillDuePiasters, formatEgp } from "@/domain/money";
import { formatTableTag } from "@/features/kds/kds-helpers";

export type PendingOrderConfirm =
  | { readonly kind: "confirm_paid"; readonly order: KitchenOrder }
  | { readonly kind: "cancel_order"; readonly order: KitchenOrder }
  | { readonly kind: "delete_order"; readonly order: KitchenOrder };

export function formatOrderStatusLabel(
  status: KdsOrderStatus,
  isAr: boolean,
): string {
  switch (status) {
    case "new":
      return isAr ? "جديد" : "New";
    case "firing":
      return isAr ? "على النار" : "Firing";
    case "ready":
      return isAr ? "جاهز" : "Ready";
    case "served":
      return isAr ? "تم التقديم" : "Served";
    case "cancelled":
      return isAr ? "ملغي" : "Cancelled";
  }
}

export function formatPaymentStatusLabel(
  paymentStatus: "unpaid" | "paid" | undefined,
  isAr: boolean,
): string {
  return paymentStatus === "paid"
    ? isAr
      ? "مدفوع"
      : "Paid"
    : isAr
      ? "معلق"
      : "Unpaid";
}

export interface OrderConfirmDialogConfig {
  readonly tone: "destructive" | "default";
  readonly title: string;
  readonly description: string;
  readonly details: ReadonlyArray<ConfirmDetailRow>;
  readonly warningNote: string | undefined;
  readonly confirmLabel: string;
}

export function buildOrderConfirmConfig(
  pending: PendingOrderConfirm,
  locale: "en" | "ar",
): OrderConfirmDialogConfig {
  const isAr = locale === "ar";
  const order = pending.order;
  const itemSummary = order.items
    .slice(0, 3)
    .map((i) => `${i.quantity}× ${isAr ? i.nameAr : i.nameEn}`)
    .join(" · ");

  const details: Array<ConfirmDetailRow> = [
    { label: isAr ? "رقم الطلب" : "Order code", value: `#${order.id}` },
    {
      label: isAr ? "الضيف والترابيزة" : "Guest & table",
      value: `${order.guestName} · ${formatTableTag(order.tableNumber, isAr)}`,
    },
    {
      label: isAr ? "الأصناف" : "Items",
      value:
        order.items.length > 3
          ? `${itemSummary} +${order.items.length - 3}`
          : itemSummary || "-",
    },
    {
      label: isAr ? "الإجمالي والحالة" : "Total & status",
      value: `${formatEgp(order.totalPiasters, locale)} · ${formatPaymentStatusLabel(order.paymentStatus, isAr)} / ${formatOrderStatusLabel(order.status, isAr)}`,
    },
  ];

  if (pending.kind === "confirm_paid") {
    const due = amountStillDuePiasters(order);
    if (due < order.totalPiasters) {
      details.push({
        label: isAr ? "المطلوب تحصيله" : "Collect now",
        value: isAr
          ? `${formatEgp(due, locale)} (اتدفع ${formatEgp(order.totalPiasters - due, locale)} بالكارت)`
          : `${formatEgp(due, locale)} (${formatEgp(order.totalPiasters - due, locale)} already paid by card)`,
      });
    }
    return {
      tone: "default",
      title: isAr
        ? `تأكيد استلام الدفع لطلب #${order.id}؟`
        : `Confirm payment for #${order.id}?`,
      description: isAr
        ? "سيتم تسجيل الطلب كمدفوع وإرساله فوراً إلى شاشة المطبخ (KDS)."
        : "Marks this check as paid at the counter and fires it straight to the kitchen pass.",
      details,
      warningNote: undefined,
      confirmLabel: isAr ? "تأكيد الدفع والإرسال للمطبخ" : "Confirm Paid & Fire",
    };
  }

  if (pending.kind === "cancel_order") {
    return {
      tone: "destructive",
      title: isAr ? `إلغاء الطلب #${order.id}؟` : `Cancel / Void order #${order.id}?`,
      description: isAr
        ? "تأكد من تفاصيل الطلب قبل الإلغاء. يتم تسجيل كل عملية إلغاء في سجل المراجعة."
        : "Verify the order details before cancelling. Every void is logged in the audit trail.",
      details,
      warningNote:
        order.paymentStatus === "paid"
          ? order.stripePaymentIntentId ||
            order.splitShares?.some((s) => s.paid && s.stripePaymentIntentId)
            ? order.splitShares?.some((s) => s.paid && s.paidChannel === "cashier")
              ? isAr
                ? "الجزء اللي اتدفع بالكارت هيرجع تلقائياً عبر Stripe، لكن الجزء اللي اتدفع كاش عند الكاشير لازم يترجع كاش باليد."
                : "The card part is refunded automatically via Stripe, but the part paid in cash at the counter must be handed back in cash."
              : isAr
                ? "سيتم إلغاء الطلب من شاشة المطبخ، وبدء رد المبلغ تلقائياً عبر Stripe، وإرسال إيميل للعميل."
                : "Voiding removes this order from KDS, automatically initiates a Stripe refund, and emails the customer."
            : isAr
              ? "هذا الطلب مدفوع نقداً عند الكاشير. إلغاؤه يوقفه من شاشة المطبخ ويتطلب رد المبلغ نقداً عند الكاشير."
              : "This order was paid at the counter. Voiding removes it from KDS and requires a manual cash refund at the cashier."
          : order.splitShares?.some((s) => s.paid && s.stripePaymentIntentId)
            ? isAr
              ? "توجد حصة مدفوعة أونلاين على هذه الفاتورة المشتركة. إلغاؤها يرد الحصص المدفوعة تلقائياً عبر Stripe."
              : "A split share was already paid online. Cancelling will automatically refund paid shares via Stripe."
            : isAr
              ? "سيتم إلغاء حجز الطلب ولن يدخل المطبخ."
              : "The unpaid counter hold will be cancelled and will not fire to the kitchen.",
      confirmLabel: isAr ? "تأكيد الإلغاء" : "Confirm Cancel Order",
    };
  }

  return {
    tone: "destructive",
    title: isAr
      ? `حذف سجل الطلب #${order.id} نهائياً؟`
      : `Permanently delete order #${order.id}?`,
    description: isAr
      ? "سيتم إزالة هذا الطلب نهائياً من قاعدة البيانات ولا يمكن استعادته."
      : "Permanently removes this order record from the database and cannot be undone.",
    details,
    warningNote: isAr
      ? "لا يمكن التراجع عن الحذف. سيبقى الحذف موثقاً في سجل المراجعة."
      : "Deletion cannot be undone. An entry remains in the Admin Audit Log.",
    confirmLabel: isAr ? "حذف نهائي" : "Delete Permanently",
  };
}
