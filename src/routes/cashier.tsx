/** Cashier Desk (`/cashier`), accessible to `cashier` and `admin` staff roles. */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  AppIcon,
  Calendar03Icon,
  Cancel01Icon,
  CreditCardIcon,
  Invoice02Icon,
  Search01Icon,
} from "@/components/icons";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { amountStillDuePiasters, formatEgp, formatOrderLinePrice } from "@/domain/money";
import {
  CashierFeedBridge,
  type CashierFeed,
} from "@/features/cashier/CashierFeedBridge";
import {
  CashierReceiptsPanel,
  CashierReservationsPanel,
} from "@/features/cashier/CashierSubPanels";
import { KitchenNotStartedAlerts } from "@/features/cashier/KitchenNotStartedAlerts";
import { CashierConfirmPaidButton } from "@/features/cashier/CashierConfirmPaidButton";
import { cashierCardPartPrefix, cashierConfirmToastTitle } from "@/features/cashier/cashier-hold-copy";
import { formatElapsed, formatTableTag } from "@/features/kds/kds-helpers";
import { getEffectiveReservationStatus } from "@/domain/reservation-engine";
import { StaffGuard } from "@/features/staff/StaffGuard";
import { StaffReservationLookupBridge } from "@/features/staff/StaffReservationLookupBridge";
import { StaffWorkspaceHeader } from "@/features/staff/StaffWorkspaceHeader";
import { mergeStaffReservationSearch } from "@/features/staff/staff-booking-helpers";
import { cn } from "@/lib/utils";

type CashierTab = "holds" | "receipts" | "reservations";


/** Ticket code, guest name or table, ignoring case and spaces: "kr-abc 123" finds KR-ABC123. */
function orderMatches(
  order: { readonly id: string; readonly guestName: string; readonly tableNumber: string },
  query: string,
): boolean {
  const q = query.replaceAll(/\s+/g, "");
  return (
    order.id.toLowerCase().replaceAll(/\s+/g, "").includes(q) ||
    order.guestName.toLowerCase().includes(query) ||
    order.tableNumber.toLowerCase().includes(query)
  );
}

function CashierPage() {
  return (
    <StaffGuard allowedRoles={["cashier", "admin"]}>
      <CashierFeedBridge>
        {(feed) => <CashierWorkspace feed={feed} />}
      </CashierFeedBridge>
    </StaffGuard>
  );
}

function CashierWorkspace({ feed }: { readonly feed: CashierFeed }) {
  const { locale } = useAppAppearance();
  const { confirmCashierPayment, cancelOrder } = useKraveStore();
  const isAr = locale === "ar";

  const [activeTab, setActiveTab] = useState<CashierTab>("holds");
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredHolds = useMemo(
    () => (normalizedSearch ? feed.pendingHolds.filter((o) => orderMatches(o, normalizedSearch)) : feed.pendingHolds),
    [feed.pendingHolds, normalizedSearch],
  );
  const filteredPaidOrders = useMemo(
    () => (normalizedSearch ? feed.paidOrders.filter((o) => orderMatches(o, normalizedSearch)) : feed.paidOrders),
    [feed.paidOrders, normalizedSearch],
  );

  const filteredReservations = useMemo(() => {
    if (!normalizedSearch) {
      return feed.reservations;
    }
    return feed.reservations.filter(
      (r) =>
        r.code.toLowerCase().includes(normalizedSearch) ||
        r.name.toLowerCase().includes(normalizedSearch) ||
        r.phone.includes(normalizedSearch) ||
        Boolean(
          r.assignedTableNumbers?.some(
            (t) =>
              t.toLowerCase().includes(normalizedSearch) ||
              `t${t}`.toLowerCase().includes(normalizedSearch),
          ),
        ),
    );
  }, [feed.reservations, normalizedSearch]);

  const todayCollectedPiasters = feed.todayCollectedPiasters;

  const handleConfirmPaid = (
    hold: CashierFeed["pendingHolds"][number],
    duePiasters: number,
  ) => {
    setConfirmingOrderId(hold.id);
    void (async () => {
      try {
        const res = await confirmCashierPayment(hold.id, duePiasters);
        if (res.ok) {
          toast.add({
            type: "success",
            title: cashierConfirmToastTitle(hold, isAr),
          });
        } else {
          toast.add({
            type: "error",
            title:
              (isAr ? res.errorAr : res.errorEn) ||
              (isAr
                ? `تعذر تأكيد الدفع للطلب #${hold.id}`
                : `Could not confirm payment for #${hold.id}`),
          });
        }
      } finally {
        setConfirmingOrderId(null);
      }
    })();
  };

  const handleCancelHold = async (orderId: string) => {
    const res = await cancelOrder(orderId, "Cancelled at cashier counter");
    setConfirmCancelId(null);
    if (res.ok) {
      toast.add({
        type: "info",
        title: isAr ? `تم إلغاء #${orderId}` : `Cancelled hold #${orderId}`,
      });
    } else {
      toast.add({
        type: "error",
        title: isAr
          ? (res.errorAr ?? "تعذر الإلغاء")
          : (res.errorEn ?? "Could not cancel order"),
      });
    }
  };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <StaffWorkspaceHeader
        currentPath="/cashier"
        titleEn="Cashier POS"
        titleAr="كاشير الصالة (POS)"
      />

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
        <KitchenNotStartedAlerts orders={feed.paidOrders} nowMs={nowMs} isAr={isAr} />
        {/* Top KPI Strip + Tab Selector */}
        
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          
          <div className="relative min-w-0 w-full rounded-full bg-card p-1 shadow-card sm:flex-1">
            <div className="no-scrollbar overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,black_calc(100%-1.75rem),transparent)] rtl:[mask-image:linear-gradient(to_left,black_calc(100%-1.75rem),transparent)]">
              <div className="flex w-max items-center gap-1">
            {(
              [
                {
                  id: "holds" as const,
                  labelEn: "Counter Holds",
                  labelAr: "انتظار الكاشير",
                  count: feed.pendingHolds.length,
                  icon: CreditCardIcon,
                },
                {
                  id: "receipts" as const,
                  labelEn: "Orders & Receipts",
                  labelAr: "الطلبات والإيصالات",
                  count: feed.paidOrders.length,
                  icon: Invoice02Icon,
                },
                {
                  id: "reservations" as const,
                  labelEn: "Reservations",
                  labelAr: "الحجوزات",
                  count: feed.reservations.filter(
                    (r) =>
                      getEffectiveReservationStatus(r, nowMs) === "confirmed",
                  ).length,
                  icon: Calendar03Icon,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/40",
                    active
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <AppIcon icon={tab.icon} size={14} />
                  <span>{isAr ? tab.labelAr : tab.labelEn}</span>
                  <span
                    className={cn(
                      "tabular-price",
                      active
                        ? "text-background/75"
                        : "text-muted-foreground",
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-card px-4 py-2 shadow-card">
              <div className="text-xs font-normal text-muted-foreground tabular-price">
                {isAr
                  ? `تحصيل اليوم (${feed.todayPaidCount})`
                  : `Today Collected (${feed.todayPaidCount})`}
              </div>
              <bdi
                dir="ltr"
                className="text-sm font-bold text-foreground tabular-price"
              >
                {formatEgp(todayCollectedPiasters, locale)}
              </bdi>
            </div>
          </div>
        </div>

        {feed.pendingHolds.length > 0 || activeTab !== "holds" ? (
          <div className="relative max-w-sm">
            <AppIcon
              icon={Search01Icon}
              size={15}
              className="pointer-events-none absolute top-1/2 start-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={
                activeTab !== "reservations"
                  ? isAr
                    ? "ابحث برقم التذكرة أو الاسم أو الترابيزة..."
                    : "Search ticket #, guest, or table..."
                  : isAr
                    ? "ابحث بكود الحجز أو الاسم أو الموبايل..."
                    : "Search code, guest name, or phone..."
              }
              className="h-10 rounded-full bg-card ps-9 text-xs shadow-xs"
            />
          </div>
        ) : null}

        {feed.isHydrating ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-56 rounded-[24px]" />
            <Skeleton className="h-56 rounded-[24px]" />
            <Skeleton className="h-56 rounded-[24px]" />
          </div>
        ) : activeTab === "holds" ? (
          filteredHolds.length === 0 ? (
            <Empty className="rounded-[24px] bg-card py-14 shadow-card">
              <EmptyHeader>
                <EmptyMedia>
                  <EmptySpotIcon variant="bag" />
                </EmptyMedia>
                <EmptyTitle>
                  {feed.pendingHolds.length > 0
                    ? isAr ? "مفيش طلب بالرقم أو الاسم ده" : "No waiting order matches"
                    : isAr
                      ? "لا توجد طلبات معلقة عند الكاشير"
                      : "No pending counter holds"}
                </EmptyTitle>
                <EmptyDescription>
                  {isAr
                    ? "طلبات الدفع عند الكاشير تظهر هنا للتأكيد والإرسال للمطبخ."
                    : "Pay-at-counter orders appear here for confirmation and kitchen release."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredHolds.map((hold) => {
                const tableTag = formatTableTag(hold.tableNumber, isAr);
                const confirmingCancel = confirmCancelId === hold.id;
                const duePiasters = amountStillDuePiasters(hold);
                return (
                  <article
                    key={hold.id}
                    className="flex flex-col justify-between overflow-hidden rounded-[24px] bg-card shadow-card ring-1 ring-primary/30"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 bg-primary px-4 py-2.5 text-white">
                        <div className="flex items-center gap-2">
                          <bdi
                            dir="ltr"
                            className="text-sm font-bold tabular-price"
                          >
                            #{hold.id}
                          </bdi>
                          <span className="rounded-full bg-black/15 px-2.5 py-0.5 text-xs font-bold tabular-price">
                            {tableTag}
                          </span>
                        </div>
                        <bdi
                          dir="ltr"
                          className="text-sm font-bold tabular-price"
                        >
                          {formatEgp(duePiasters, locale)}
                        </bdi>
                      </div>

                      <div className="flex flex-col gap-3 p-4 text-xs">
                        {duePiasters < hold.totalPiasters ? (
                          <p className="rounded-xl bg-status-ready/10 px-3 py-2 font-bold text-foreground">
                            {cashierCardPartPrefix(hold, isAr)}
                            <bdi dir="ltr" className="tabular-price">
                              {formatEgp(hold.totalPiasters - duePiasters, locale)}
                            </bdi>
                            {isAr ? " من " : " of "}
                            <bdi dir="ltr" className="tabular-price">{formatEgp(hold.totalPiasters, locale)}</bdi>
                            {isAr ? ". حصّل الباقي بس." : ". Collect only the rest."}
                          </p>
                        ) : null}
                        <div className="flex items-center justify-between gap-2 text-muted-foreground">
                          <span className="truncate">
                            {isAr ? "الضيف:" : "Guest:"}{" "}
                            <strong className="font-bold text-foreground">
                              {hold.guestName}
                            </strong>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <bdi dir="ltr" className="tabular-price">
                              {formatElapsed(hold.createdAtMs, nowMs)}
                            </bdi>
                            {hold.payByMs && hold.payByMs > nowMs ? (
                              <span
                                className={cn(
                                  "font-bold tabular-price",
                                  hold.payByMs - nowMs <= 3 * 60_000 ? "text-destructive" : "text-foreground",
                                )}
                              >
                                {isAr ? "يتلغي بعد " : "Cancels in "}
                                <bdi dir="ltr">{Math.ceil((hold.payByMs - nowMs) / 60_000)}m</bdi>
                              </span>
                            ) : null}
                          </span>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          {hold.items.map((item, idx) => (
                            <div
                              key={`${hold.id}-${idx}`}
                              className="flex items-center justify-between gap-2 font-bold text-foreground"
                            >
                              <span className="truncate">
                                <bdi dir="ltr" className="tabular-price">
                                  {item.quantity}×
                                </bdi>{" "}
                                {isAr ? item.nameAr : item.nameEn}
                              </span>
                              <bdi
                                dir="ltr"
                                className="shrink-0 font-normal text-muted-foreground tabular-price"
                              >
                                {formatOrderLinePrice(item, locale)}
                              </bdi>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 bg-surface-tint p-3">
                      <CashierConfirmPaidButton hold={hold} isAr={isAr} disabled={confirmingOrderId === hold.id} onConfirmPayment={() => handleConfirmPaid(hold, duePiasters)} onRemoveLeftGuestItem={feed.removeLeftGuestItem} />

                      {confirmingCancel ? (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            className="h-8 flex-1 rounded-full text-xs font-bold"
                            onClick={() => void handleCancelHold(hold.id)}
                          >
                            {isAr ? "تأكيد الإلغاء" : "Confirm Void"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 rounded-full text-xs"
                            onClick={() => setConfirmCancelId(null)}
                          >
                            {isAr ? "تراجع" : "Keep"}
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmCancelId(hold.id)}
                          className="h-8 w-full rounded-full text-xs font-bold text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <AppIcon
                            icon={Cancel01Icon}
                            size={13}
                            data-icon="inline-start"
                          />
                          <span>
                            {isAr ? "إلغاء الطلب المعلق" : "Cancel Unpaid Hold"}
                          </span>
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : activeTab === "receipts" ? (
          <CashierReceiptsPanel orders={filteredPaidOrders} />
        ) : (
          <StaffReservationLookupBridge query={searchQuery}>
            {(serverMatches) => (
              <CashierReservationsPanel
                reservations={mergeStaffReservationSearch(filteredReservations, serverMatches)}
                occupiedTables={feed.occupiedTables}
                orders={[...feed.pendingHolds, ...feed.paidOrders]}
                nowMs={nowMs}
                onUpdateStatus={feed.updateReservationStatus}
                onForceCloseTable={feed.forceCloseTableSession}
                seatChanges={feed.seatChanges}
              />
            )}
          </StaffReservationLookupBridge>
        )}
      </main>
    </div>
  );
}

export const Route = createFileRoute("/cashier")({
  component: CashierPage,
});
