/** Admin order oversight table with status filters and manual cancellation controls. */
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import type { KitchenOrder } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowUpRight01Icon,
  Search01Icon,
} from "@/components/icons";
import { ConfirmActionDialog } from "@/components/shared/ConfirmActionDialog";
import { FilterRail } from "@/components/shared/FilterRail";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import type { KdsOrderStatus } from "@/domain/contracts";
import { amountStillDuePiasters, formatEgp } from "@/domain/money";
import type { AdminDashboardData } from "@/features/admin/AdminDataBridge";
import {
  buildOrderConfirmConfig,
  formatOrderStatusLabel,
  type PendingOrderConfirm,
} from "@/features/admin/order-confirm-helpers";
import { AdminOrderRow } from "@/features/admin/orders/AdminOrderRow";
import { OccupiedTablesStrip } from "@/features/staff/OccupiedTablesStrip";
import { cn } from "@/lib/utils";

type OrderFilter = "all" | "unpaid" | "active" | "served" | "cancelled";

export function AdminOrdersPanel({ data }: { readonly data: AdminDashboardData }) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  const [filter, setFilter] = useState<OrderFilter>("all");
  const [query, setQuery] = useState("");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [retryingRefundOrderId, setRetryingRefundOrderId] = useState<
    string | null
  >(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingOrderConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredOrders = useMemo(
    () =>
      data.orders.filter((order) => {
        if (filter === "unpaid") {
          if (order.paymentStatus !== "unpaid" || order.status === "cancelled") {
            return false;
          }
        } else if (filter === "active") {
          if (
            order.paymentStatus !== "paid" ||
            order.status === "served" ||
            order.status === "cancelled"
          ) {
            return false;
          }
        } else if (filter === "served") {
          if (order.status !== "served") {
            return false;
          }
        } else if (filter === "cancelled" && order.status !== "cancelled") {
          return false;
        }
        if (!normalizedQuery) {
          return true;
        }
        return (
          order.id.toLowerCase().includes(normalizedQuery) ||
          order.guestName.toLowerCase().includes(normalizedQuery) ||
          order.tableNumber.toLowerCase().includes(normalizedQuery) ||
          `t${order.tableNumber}`.toLowerCase().includes(normalizedQuery)
        );
      }),
    [data.orders, filter, normalizedQuery],
  );

  const kpis = [
    {
      labelEn: "Today Collected",
      labelAr: "تحصيل اليوم",
      value: formatEgp(data.summary.todayRevenuePiasters, locale),
      accent: "text-primary-ink",
    },
    {
      labelEn: "Today Paid Orders",
      labelAr: "الطلبات المدفوعة اليوم",
      value: String(data.summary.todayPaidCount),
      accent: "text-foreground",
    },
    {
      labelEn: "Pending Counter Holds",
      labelAr: "انتظار الكاشير",
      value: String(data.summary.pendingHoldCount),
      accent: "text-primary-ink dark:text-primary",
    },
    {
      labelEn: "Active on KDS",
      labelAr: "شغال في المطبخ",
      value: String(data.summary.activeKitchenCount),
      accent: "text-status-ready dark:text-status-ready",
    },
  ];

  const handleStageChange = async (
    order: KitchenOrder,
    nextStatus: Exclude<KdsOrderStatus, "cancelled">,
  ) => {
    setUpdatingOrderId(order.id);
    try {
      const res = await data.setOrderStatus(order.id, nextStatus);
      toast.add({
        type: res.ok ? "success" : "error",
        title: res.ok
          ? isAr
            ? `تم تحديث حالة #${order.id} إلى ${formatOrderStatusLabel(nextStatus, true)}`
            : `Updated #${order.id} to ${formatOrderStatusLabel(nextStatus, false)}`
          : isAr
            ? res.errorAr
            : res.errorEn,
      });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleRetryRefund = async (order: KitchenOrder) => {
    setRetryingRefundOrderId(order.id);
    try {
      const res = await data.retryOrderRefund(order.id);
      toast.add({
        type: res.ok ? "success" : "error",
        title: res.ok
          ? isAr
            ? `بدأنا إعادة محاولة الاسترجاع لطلب #${order.id}`
            : `Retrying Stripe refund for #${order.id}`
          : isAr
            ? res.errorAr
            : res.errorEn,
      });
    } finally {
      setRetryingRefundOrderId(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) {
      return;
    }
    setConfirmBusy(true);
    try {
      const target = pendingConfirm;
      if (target.kind === "confirm_paid") {
        const res = await data.confirmOrderPayment(target.order.id, amountStillDuePiasters(target.order));
        setPendingConfirm(null);
        toast.add({
          type: res.ok ? "success" : "error",
          title: res.ok
            ? isAr
              ? `تم تأكيد دفع #${target.order.id} وإرساله للمطبخ`
              : `Confirmed payment for #${target.order.id}`
            : isAr
              ? res.errorAr
              : res.errorEn,
        });
        return;
      }

      if (target.kind === "cancel_order") {
        const res = await data.setOrderStatus(
          target.order.id,
          "cancelled",
          "Cancelled from Admin Control",
        );
        setPendingConfirm(null);
        toast.add({
          type: res.ok ? "info" : "error",
          title: res.ok
            ? isAr
              ? `تم إلغاء الطلب #${target.order.id}`
              : `Cancelled order #${target.order.id}`
            : isAr
              ? res.errorAr
              : res.errorEn,
        });
        return;
      }

      const res = await data.deleteOrder(target.order.id);
      setPendingConfirm(null);
      toast.add({
        type: res.ok ? "info" : "error",
        title: res.ok
          ? isAr
            ? `تم حذف سجل الطلب #${target.order.id} نهائياً`
            : `Permanently deleted order #${target.order.id}`
          : isAr
            ? res.errorAr
            : res.errorEn,
      });
    } finally {
      setConfirmBusy(false);
    }
  };

  const confirmDialogConfig = useMemo(
    () => (pendingConfirm ? buildOrderConfirmConfig(pendingConfirm, locale) : null),
    [locale, pendingConfirm],
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.labelEn}
            className="rounded-2xl bg-card p-4 shadow-card"
          >
            <div className="h-8 min-w-0 text-xs font-normal leading-4 text-muted-foreground line-clamp-2">
              {isAr ? kpi.labelAr : kpi.labelEn}
            </div>
            <bdi
              dir="ltr"
              title={kpi.value}
              className={cn(
                "mt-1.5 block h-8 overflow-hidden text-ellipsis whitespace-nowrap text-[clamp(1.0625rem,4.9vw,1.5rem)] leading-8 font-bold tabular-price",
                kpi.accent,
              )}
            >
              {kpi.value}
            </bdi>
          </div>
        ))}
      </div>

      <OccupiedTablesStrip
        occupiedTables={data.occupiedTables}
        orders={data.orders}
        onForceCloseTable={data.forceCloseTableSession}
        seatChanges={data.seatChanges}
      />

      <div className="overflow-hidden rounded-[24px] bg-card shadow-card">
        <div className="flex flex-col gap-3 px-5 pt-5 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex min-w-0 items-baseline gap-1 text-sm font-bold text-foreground">
              <span className="truncate">
                {isAr ? "إدارة الطلبات" : "Orders Control"}
              </span>
              <span className="min-w-[2ch] shrink-0 text-xs font-normal text-muted-foreground tabular-price">
                {filteredOrders.length}
              </span>
            </h3>
            <Link
              to="/cashier"
              className="inline-flex items-center gap-1 text-xs font-bold text-primary-ink hover:underline"
            >
              <span>{isAr ? "افتح شاشة الكاشير" : "Open Cashier POS"}</span>
              <AppIcon icon={ArrowUpRight01Icon} size={13} mirrorInRtl />
            </Link>
          </div>

          <FilterRail
            ariaLabel={isAr ? "تصفية الطلبات" : "Filter orders"}
            chips={(
              [
                { id: "all", en: "All", ar: "الكل" },
                { id: "unpaid", en: "Unpaid Holds", ar: "بانتظار الدفع" },
                { id: "active", en: "In Kitchen", ar: "في المطبخ" },
                { id: "served", en: "Served", ar: "تم التقديم" },
                { id: "cancelled", en: "Cancelled", ar: "ملغي" },
              ] as const
            ).map((tab) => ({
              id: tab.id,
              label: isAr ? tab.ar : tab.en,
            }))}
            activeId={filter}
            onSelect={setFilter}
          />

          <div className="relative w-full sm:max-w-xs">
            <AppIcon
              icon={Search01Icon}
              size={14}
              className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isAr
                  ? "ابحث برقم الطلب أو الضيف أو الترابيزة..."
                  : "Search code, guest, or table..."
              }
              className="h-10 w-full rounded-full bg-surface-tint ps-8 text-xs"
            />
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <p className="p-8 text-center text-xs text-muted-foreground">
            {isAr ? "لا توجد طلبات مطابقة." : "No matching orders."}
          </p>
        ) : (
          <div className="flex flex-col gap-1 p-2 pt-0">
            {filteredOrders.slice(0, 40).map((order) => (
              <AdminOrderRow
                key={order.id}
                order={order}
                locale={locale}
                needsCashierReview={data.cashierReviewOrderIds.has(order.id)}
                updatingStage={updatingOrderId === order.id}
                retryingRefund={retryingRefundOrderId === order.id}
                onStageChange={(target, nextStatus) =>
                  void handleStageChange(target, nextStatus)
                }
                onRequestConfirm={setPendingConfirm}
                onRetryRefund={(target) => void handleRetryRefund(target)}
              />
            ))}
          </div>
        )}
      </div>

      {confirmDialogConfig ? (
        <ConfirmActionDialog
          open={Boolean(pendingConfirm)}
          onOpenChange={(open) => !open && setPendingConfirm(null)}
          title={confirmDialogConfig.title}
          description={confirmDialogConfig.description}
          tone={confirmDialogConfig.tone}
          details={confirmDialogConfig.details}
          warningNote={confirmDialogConfig.warningNote}
          confirmLabel={confirmDialogConfig.confirmLabel}
          cancelLabel={isAr ? "تراجع" : "Go Back"}
          busy={confirmBusy}
          onConfirm={executeConfirmedAction}
        />
      ) : null}
    </div>
  );
}
