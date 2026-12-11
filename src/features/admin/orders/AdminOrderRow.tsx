/** Single order row inside Admin Orders Control (kept separate so AdminOrdersPanel stays <= 500 lines). */
import { Link } from "@tanstack/react-router";
import type { KitchenOrder } from "@/app/store/store-context";
import {
  Alert02Icon,
  AppIcon,
  ArrowUpRight01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  HistoryIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { KdsOrderStatus } from "@/domain/contracts";
import { formatEgp } from "@/domain/money";
import {
  formatOrderStatusLabel,
  formatPaymentStatusLabel,
  type PendingOrderConfirm,
} from "@/features/admin/order-confirm-helpers";
import { formatTableTag } from "@/features/kds/kds-helpers";
import { OrderRefundPill } from "@/features/orders/OrderRefundBanner";
import { cn } from "@/lib/utils";

const PAID_STAGES: ReadonlyArray<Exclude<KdsOrderStatus, "cancelled">> = [
  "new",
  "firing",
  "ready",
  "served",
];

export type AdminOrderPrimaryAction =
  | "mark_paid"
  | "open_cashier"
  | "retry_refund"
  | "none";

export function resolveAdminOrderPrimaryAction(
  order: Pick<KitchenOrder, "status" | "paymentStatus" | "refundStatus">,
  needsCashierReview: boolean,
): AdminOrderPrimaryAction {
  const isCancelled = order.status === "cancelled";
  const isPaid = order.paymentStatus === "paid";
  if (!isPaid && !isCancelled) {
    return needsCashierReview ? "open_cashier" : "mark_paid";
  }
  if (isCancelled && order.refundStatus === "failed") {
    return "retry_refund";
  }
  return "none";
}

export function AdminOrderRow({
  order,
  locale,
  needsCashierReview,
  updatingStage,
  retryingRefund,
  onStageChange,
  onRequestConfirm,
  onRetryRefund,
}: {
  readonly order: KitchenOrder;
  readonly locale: "en" | "ar";
  readonly needsCashierReview: boolean;
  readonly updatingStage: boolean;
  readonly retryingRefund: boolean;
  readonly onStageChange: (
    order: KitchenOrder,
    nextStatus: Exclude<KdsOrderStatus, "cancelled">,
  ) => void;
  readonly onRequestConfirm: (pending: PendingOrderConfirm) => void;
  readonly onRetryRefund: (order: KitchenOrder) => void;
}) {
  const isAr = locale === "ar";
  const isCancelled = order.status === "cancelled";
  const isPaid = order.paymentStatus === "paid";
  const canDelete = isCancelled || !isPaid;
  const primaryAction = resolveAdminOrderPrimaryAction(
    order,
    needsCashierReview,
  );
  const refundErrorText = order.refundError?.trim();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-xs transition-colors hover:bg-surface-tint/60">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <bdi
            dir="ltr"
            className="text-sm font-bold text-foreground tabular-price"
          >
            #{order.id}
          </bdi>
          <span className="font-bold text-muted-foreground tabular-price">
            {formatTableTag(order.tableNumber, isAr)}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-xs font-bold",
              isCancelled
                ? "text-destructive"
                : isPaid
                  ? "text-status-ready"
                  : "text-primary-ink dark:text-primary",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 rounded-full",
                isCancelled
                  ? "bg-destructive"
                  : isPaid
                    ? "bg-status-ready"
                    : "bg-primary",
              )}
            />
            <span>
              {isCancelled
                ? formatOrderStatusLabel("cancelled", isAr)
                : `${formatPaymentStatusLabel(order.paymentStatus, isAr)} · ${formatOrderStatusLabel(order.status, isAr)}`}
            </span>
          </span>
          {isCancelled ? (
            <OrderRefundPill order={order} isAr={isAr} locale={locale} />
          ) : null}
          {order.doubleCollectionAlert ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-destructive">
              <AppIcon icon={Alert02Icon} size={12} />
              <span>
                {order.doubleCollectionRefundId
                  ? isAr
                    ? "تم الرد التلقائي"
                    : "Auto-Refunded"
                  : isAr
                    ? "تنبيه استرداد"
                    : "Refund Alert"}
              </span>
            </span>
          ) : null}
          <span className="truncate font-bold text-foreground">
            {order.guestName}
          </span>
        </div>
        {refundErrorText ? (
          <p className="inline-flex items-start gap-1 text-xs font-bold text-destructive">
            <AppIcon icon={Alert02Icon} size={12} className="mt-0.5 shrink-0" />
            <span>
              {isAr ? "استرجاع محتاج حد يعمله: " : "Refund needs staff: "}
              <bdi dir="ltr" className="font-normal">
                {refundErrorText}
              </bdi>
            </span>
          </p>
        ) : null}
        <p className="truncate text-xs text-muted-foreground">
          {order.items
            .slice(0, 3)
            .map((i) => `${i.quantity}× ${isAr ? i.nameAr : i.nameEn}`)
            .join(" · ")}
          {order.items.length > 3 ? ` +${order.items.length - 3}` : ""}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <bdi
          dir="ltr"
          className="me-1 text-sm font-bold text-foreground tabular-price"
        >
          {formatEgp(order.totalPiasters, locale)}
        </bdi>

        {primaryAction === "open_cashier" ? (
          <Link
            to="/cashier"
            className="inline-flex h-7 items-center gap-1 rounded-full bg-primary/15 px-2.5 text-xs font-bold text-primary-ink transition-colors hover:bg-primary/25 dark:text-primary"
          >
            <span>{isAr ? "افتح في الكاشير" : "Open in Cashier"}</span>
            <AppIcon icon={ArrowUpRight01Icon} size={11} mirrorInRtl />
          </Link>
        ) : null}

        {primaryAction === "mark_paid" ? (
          <Button
            type="button"
            size="xs"
            onClick={() => onRequestConfirm({ kind: "confirm_paid", order })}
            className="h-7 rounded-full px-2.5 text-xs font-bold"
          >
            <AppIcon
              icon={CheckmarkCircle02Icon}
              size={12}
              data-icon="inline-start"
            />
            <span>{isAr ? "تأكيد الدفع" : "Mark Paid"}</span>
          </Button>
        ) : null}

        {primaryAction === "retry_refund" ? (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={retryingRefund}
            onClick={() => onRetryRefund(order)}
            className="h-7 rounded-full bg-destructive/10 px-2.5 text-xs font-bold text-destructive hover:bg-destructive/15"
          >
            <AppIcon icon={HistoryIcon} size={12} data-icon="inline-start" />
            <span>
              {retryingRefund
                ? isAr
                  ? "جاري المحاولة..."
                  : "Retrying..."
                : isAr
                  ? "إعادة الاسترجاع"
                  : "Retry refund"}
            </span>
          </Button>
        ) : null}

        {isPaid && !isCancelled && order.status !== "served" ? (
          <select
            aria-label={isAr ? "تغيير مرحلة الطلب" : "Change order stage"}
            disabled={updatingStage}
            value={order.status}
            onChange={(e) =>
              onStageChange(
                order,
                e.target.value as Exclude<KdsOrderStatus, "cancelled">,
              )
            }
            className="h-7 rounded-full bg-surface-tint px-2.5 text-xs font-bold text-foreground disabled:opacity-50"
          >
            {PAID_STAGES.map((st) => (
              <option key={st} value={st}>
                {formatOrderStatusLabel(st, isAr)}
              </option>
            ))}
          </select>
        ) : null}

        {!isCancelled && order.status !== "served" ? (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => onRequestConfirm({ kind: "cancel_order", order })}
            className="h-7 rounded-full bg-destructive/10 px-2.5 text-xs font-bold text-destructive hover:bg-destructive/15"
          >
            {isAr ? "إلغاء" : "Cancel"}
          </Button>
        ) : null}

        {canDelete ? (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            aria-label={isAr ? "حذف الطلب" : "Delete order"}
            onClick={() => onRequestConfirm({ kind: "delete_order", order })}
            className="h-7 rounded-full px-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <AppIcon icon={Delete02Icon} size={13} />
          </Button>
        ) : null}

        <Link
          to="/track/$orderId"
          params={{ orderId: order.id }}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-surface-tint px-2.5 text-xs font-bold text-foreground transition-colors hover:bg-secondary"
        >
          <span>{isAr ? "الإيصال" : "Receipt"}</span>
          <AppIcon icon={ArrowUpRight01Icon} size={11} mirrorInRtl />
        </Link>
      </div>
    </div>
  );
}
