/** Paid order receipts archive and printable bill viewer for the cashier console. */
import { Link } from "@tanstack/react-router";
import { useAppAppearance } from "@/app/locale-context";
import type { KitchenOrder } from "@/app/store/store-context";
import {
  Alert02Icon,
  AppIcon,
  ArrowUpRight01Icon,
} from "@/components/icons";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { KdsOrderStatus } from "@/domain/contracts";
import { formatEgp } from "@/domain/money";
import { formatTableTag } from "@/features/kds/kds-helpers";
import {
  OrderRefundPill,
  resolveEffectiveRefundStatus,
} from "@/features/orders/OrderRefundBanner";
import { cn } from "@/lib/utils";

function formatCashierChannelLabel(
  order: Pick<KitchenOrder, "paidChannel" | "paymentStatus" | "splitShares">,
  isAr: boolean,
): string {
  switch (order.paidChannel) {
    case "cashier":
      return isAr ? "كاشير" : "Cashier";
    case "apple-pay":
      return "Apple Pay";
    case "instapay":
      return isAr ? "إنستاباي" : "InstaPay";
    case "card":
      return isAr ? "بطاقة" : "Card";
    case undefined: {
      if (order.splitShares?.some((s) => s.paid && s.paidChannel === "cashier")) {
        return isAr ? "كاشير" : "Cashier";
      }
      if (order.paymentStatus === "unpaid" && (order.splitShares?.length ?? 0) > 0) {
        return isAr ? "تقسيم" : "Split";
      }
      return isAr ? "بطاقة" : "Card";
    }
  }
}

/** Piasters the cashier must hand back in cash for a cancelled counter/split order. */
export function cashHandbackPiasters(
  order: Pick<KitchenOrder, "paymentStatus" | "totalPiasters" | "splitShares">,
): number {
  const cashierShareSum = (order.splitShares ?? []).reduce(
    (sum, share) =>
      sum +
      (share.paid && share.paidChannel === "cashier"
        ? Math.max(0, share.amountPiasters - (share.refundPiasters ?? 0))
        : 0),
    0,
  );
  if (cashierShareSum > 0) {
    return cashierShareSum;
  }
  return order.paymentStatus === "paid" ? Math.max(0, order.totalPiasters) : 0;
}

export interface CashierRefundInstruction {
  readonly tone: "danger" | "warning";
  readonly text: string;
  readonly rawDetail?: string;
}

/** Staff action copy shown on `/cashier` for cancelled orders that still need a hand-back or retry. */
export function getCashierRefundInstruction(
  order: Pick<
    KitchenOrder,
    | "status"
    | "paymentStatus"
    | "totalPiasters"
    | "refundStatus"
    | "refundError"
    | "stripePaymentIntentId"
    | "splitShares"
  >,
  locale: "en" | "ar",
): CashierRefundInstruction | null {
  const isAr = locale === "ar";
  const errorDetail = order.refundError?.trim();
  if (errorDetail) {
    return {
      tone: order.refundStatus === "failed" ? "danger" : "warning",
      text: isAr ? "استرجاع محتاج حد يعمله:" : "Refund needs staff:",
      rawDetail: errorDetail,
    };
  }
  if (order.status !== "cancelled") {
    return null;
  }
  const effectiveStatus = resolveEffectiveRefundStatus(order);
  if (effectiveStatus === "manual_cashier") {
    const cashAmount = cashHandbackPiasters(order);
    return {
      tone: "warning",
      text:
        cashAmount > 0
          ? isAr
            ? `استرجاع كاش عند الكاشير: رجّع ${formatEgp(cashAmount, "ar")} كاش للضيف.`
            : `Cash refund at counter: hand back ${formatEgp(cashAmount, "en")} in cash.`
          : isAr
            ? "استرجاع كاش عند الكاشير: رجّع الكاش للضيف."
            : "Cash refund at counter: hand back cash to guest.",
    };
  }
  if (effectiveStatus === "failed") {
    return {
      tone: "danger",
      text: isAr
        ? "استرجاع محتاج حد يعمله: رد الكارت التلقائي فشل — أعد المحاولة من الإدارة أو Stripe."
        : "Refund needs staff: automatic card refund failed — retry from Admin or Stripe.",
    };
  }
  return null;
}

function formatCashierOrderStatus(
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

function getCashierStatusDotClass(status: KdsOrderStatus): string {
  switch (status) {
    case "ready":
    case "served":
      return "bg-status-ready";
    case "cancelled":
      return "bg-destructive";
    case "new":
    case "firing":
      return "bg-primary";
  }
}

function getCashierStatusTextClass(status: KdsOrderStatus): string {
  switch (status) {
    case "ready":
    case "served":
      return "text-status-ready";
    case "cancelled":
      return "text-destructive";
    case "new":
    case "firing":
      return "text-primary-ink dark:text-primary";
  }
}

export function CashierReceiptsPanel({
  orders,
}: {
  readonly orders: ReadonlyArray<KitchenOrder>;
}) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  if (orders.length === 0) {
    return (
      <Empty className="rounded-[24px] bg-card py-14 shadow-card">
        <EmptyHeader>
          <EmptyTitle>
            {isAr ? "لا توجد إيصالات مدفوعة" : "No paid orders found"}
          </EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="rounded-[24px] bg-card p-2 shadow-card">
      <div className="flex flex-col gap-1">
        {orders.map((order) => {
          const isCancelled = order.status === "cancelled";
          const instruction = getCashierRefundInstruction(order, locale);
          const hasUnresolvedAlert =
            Boolean(order.doubleCollectionAlert && !order.doubleCollectionRefundId) ||
            instruction?.tone === "danger";
          return (
            <div
              key={order.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-sm transition-colors hover:bg-surface-tint/70",
                hasUnresolvedAlert
                  ? "bg-destructive/5 ring-1 ring-destructive/20"
                  : instruction
                    ? "bg-primary/5 ring-1 ring-primary/20"
                    : undefined,
              )}
            >
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <div className="flex shrink-0 items-baseline gap-2">
                  <bdi
                    dir="ltr"
                    className="text-sm font-bold text-foreground tabular-price"
                  >
                    #{order.id}
                  </bdi>
                  <span className="text-xs font-bold text-muted-foreground tabular-price">
                    {formatTableTag(order.tableNumber, isAr)}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-bold text-foreground">
                      {order.guestName}
                    </span>
                    {isCancelled ? (
                      <OrderRefundPill
                        order={order}
                        isAr={isAr}
                        locale={locale}
                      />
                    ) : null}
                    {order.doubleCollectionAlert ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-destructive">
                        <AppIcon icon={Alert02Icon} size={12} />
                        <span>
                          {order.doubleCollectionRefundId
                            ? isAr
                              ? "تنبيه استرداد · تم الرد"
                              : "Refund Alert · Auto-Refunded"
                            : isAr
                              ? "تنبيه استرداد مزدوج"
                              : "Refund Alert"}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  {instruction ? (
                    <p
                      className={cn(
                        "mt-1 inline-flex items-start gap-1 text-xs font-bold",
                        instruction.tone === "danger"
                          ? "text-destructive"
                          : "text-primary-ink dark:text-primary",
                      )}
                    >
                      <AppIcon
                        icon={Alert02Icon}
                        size={12}
                        className="mt-0.5 shrink-0"
                      />
                      <span>
                        {instruction.text}
                        {instruction.rawDetail ? (
                          <>
                            {" "}
                            <bdi dir="ltr" className="font-normal">
                              {instruction.rawDetail}
                            </bdi>
                          </>
                        ) : null}
                      </span>
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="tabular-price">
                      {order.items.length} {isAr ? "أصناف" : "items"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatCashierChannelLabel(order, isAr)}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 font-bold",
                        getCashierStatusTextClass(order.status),
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 rounded-full",
                          getCashierStatusDotClass(order.status),
                        )}
                      />
                      <span>
                        {formatCashierOrderStatus(order.status, isAr)}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <bdi
                  dir="ltr"
                  className="text-sm font-bold text-foreground tabular-price"
                >
                  {formatEgp(order.totalPiasters, locale)}
                </bdi>
                <Link
                  to="/track/$orderId"
                  params={{ orderId: order.id }}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-tint px-3.5 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-secondary"
                >
                  <span>{isAr ? "الإيصال" : "Receipt"}</span>
                  <AppIcon icon={ArrowUpRight01Icon} size={12} mirrorInRtl />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
