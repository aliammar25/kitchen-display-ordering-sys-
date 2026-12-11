/** Role-gated /kds dark kitchen pass display with station filters, bump shortcuts, and stock board. */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  useKraveStore,
  type KitchenOrder,
} from "@/app/store/store-context";
import type { DishStation } from "@/data/catalog/menu-catalog";
import {
  compareKdsRailOrders,
  compareKdsServedOrders,
  computeAllDayBatch,
  computeAvgBumpMs,
  playPassChime,
  selectActiveOrdersForChime,
} from "@/features/kds/kds-helpers";
import { KdsPassBridge, type KdsPassFeed } from "@/features/kds/KdsPassBridge";
import { KdsCommandBar } from "@/features/kds/KdsCommandBar";
import {
  useKdsMobileAdvisoryDismissed,
  useKdsTicketDensity,
} from "@/features/kds/KdsViewControls";
import { KdsUndoBannerBridge } from "@/features/kds/KdsUndoBannerBridge";
import { KdsWorkspaceStage } from "@/features/kds/KdsWorkspaceStage";
import { toast } from "@/components/ui/toast";
import { kdsRefusalCopy } from "@/features/kds/kds-refusal-copy";
import { useKdsActions } from "@/features/kds/useKdsActions";
import { useKdsShortcuts } from "@/features/kds/useKdsShortcuts";
import { SignOutConfirmDialog } from "@/features/auth/SignOutConfirmDialog";
import { StaffGuard } from "@/features/staff/StaffGuard";
import { STAFF_ROLE_META } from "@/features/staff/staff-role-meta";

type KdsWorkspaceMode = "tickets" | "stock";
function KdsPage() {
  return (
    <StaffGuard allowedRoles={["kitchen", "admin"]} surface="dark-pass">
      <KdsPassBridge>
        {(feed) => <KdsWorkspace feed={feed} />}
      </KdsPassBridge>
    </StaffGuard>
  );
}

function KdsWorkspace({ feed }: { readonly feed: KdsPassFeed }) {
  const navigate = useNavigate();
  const { locale, setLocale } = useAppAppearance();
  const {
    isHydratingOrders,
    orders,
    isLoadingMoreActiveOrders,
    loadMoreActiveOrders,
    loadMoreServedOrders,
  } = feed;
  const {
    account,
    authSessionToken,
    menuDishes,
    soldOutIds,
    toggleSoldOut,
    setCategorySoldOut,
    advanceOrderStatus,
    recallLastServedOrder,
    revertServedOrder,
    toggleOrderLineChecked,
    signOut,
  } = useKraveStore();
  const isAr = locale === "ar";
  const isAdmin = account?.role === "admin";
  const roleMeta = STAFF_ROLE_META[account?.role ?? "kitchen"];

  const [activeView, setActiveView] = useState<KdsWorkspaceMode>("tickets");
  const [stationFilter, setStationFilter] = useState<DishStation | "all">("all");
  const [highlightedDishId, setHighlightedDishId] = useState<string | null>(null);
  const [chimeEnabled, setChimeEnabled] = useState(true);
  const [showRecentlyFulfilled, setShowRecentlyFulfilled] = useState(false);
  const [confirmEndShift, setConfirmEndShift] = useState(false);
  const [servedLimit, setServedLimit] = useState(24);
  const seenActiveIdsRef = useRef<Set<string> | null>(null);
  const activeLoadMoreStartedAtRef = useRef<number | null>(null);
  const activeLoadMoreObservedLoadingRef = useRef(false);
  const { dismissed: mobileAdvisoryDismissed, dismiss: dismissMobileAdvisory } =
    useKdsMobileAdvisoryDismissed();
  const { density: ticketDensity, toggleDensity: toggleTicketDensity } =
    useKdsTicketDensity();
  const {
    undoBanner,
    pendingKdsAction,
    advancingOrderIds,
    dismissUndoBanner,
    onAdvance,
    onUndo,
    onRecall,
  } = useKdsActions({
    isAr,
    advanceOrderStatus,
    recallLastServedOrder,
    revertServedOrder,
  });

  const paidOrders = useMemo(() => orders.filter((order) => order.paymentStatus === "paid" && order.status !== "cancelled"), [orders]);
  const activeOrders = useMemo(() => paidOrders.filter((order) => order.status !== "served" && order.status !== "cancelled"), [paidOrders]);
  const servedOrders = useMemo(() => paidOrders.filter((order) => order.status === "served"), [paidOrders]);
  const avgBumpMs = useMemo(() => computeAvgBumpMs(servedOrders), [servedOrders]);

  useEffect(() => {
    if (isHydratingOrders) {
      return;
    }
    const currentIds = new Set(activeOrders.map((o) => o.id));
    if (seenActiveIdsRef.current === null) {
      seenActiveIdsRef.current = currentIds;
      return;
    }
    if (isLoadingMoreActiveOrders) {
      activeLoadMoreObservedLoadingRef.current = true;
    }
    const addedOrders = activeOrders.filter(
      (order) => !seenActiveIdsRef.current?.has(order.id),
    );
    const audibleAddedOrders = selectActiveOrdersForChime(
      addedOrders,
      activeLoadMoreStartedAtRef.current,
    );
    if (
      !isLoadingMoreActiveOrders &&
      (activeLoadMoreObservedLoadingRef.current || addedOrders.length > 0)
    ) {
      activeLoadMoreStartedAtRef.current = null;
      activeLoadMoreObservedLoadingRef.current = false;
    }
    seenActiveIdsRef.current = currentIds;
    if (audibleAddedOrders.length === 0) {
      return;
    }
    if (chimeEnabled) {
      playPassChime();
    }
  }, [activeOrders, chimeEnabled, isHydratingOrders, isLoadingMoreActiveOrders]);

  const visibleOrders = useMemo(
    () =>
      (showRecentlyFulfilled ? servedOrders : activeOrders)
        .filter((o) => stationFilter === "all" || o.items.some((i) => i.station === stationFilter))
        .toSorted((a, b) =>
          showRecentlyFulfilled
            ? compareKdsServedOrders(a, b)
            : compareKdsRailOrders(a, b),
        ),
    [activeOrders, servedOrders, showRecentlyFulfilled, stationFilter],
  );
  const renderedOrders = useMemo(
    () =>
      showRecentlyFulfilled ? visibleOrders.slice(0, servedLimit) : visibleOrders,
    [servedLimit, showRecentlyFulfilled, visibleOrders],
  );
  const stationPendingCounts = useMemo(() => {
    const counts: Record<DishStation | "all", number> = { all: 0, "cast-iron": 0, "stone-oven": 0, "oak-charcoal": 0, bar: 0 };
    for (const order of activeOrders) {
      if (order.status !== "new" && order.status !== "firing") { continue; }
      for (const item of order.items) {
        if (!item.checkedOff) {
          counts.all += item.quantity;
          counts[item.station] += item.quantity;
        }
      }
    }
    return counts;
  }, [activeOrders]);
  const allDayBatch = useMemo(() => computeAllDayBatch(activeOrders, stationFilter), [activeOrders, stationFilter]);
  const allDayTotalUnits = useMemo(() => allDayBatch.reduce((sum, entry) => sum + entry.quantity, 0), [allDayBatch]);

  const handleToggleLine = useCallback(
    (order: KitchenOrder, lineIndex: number) => {
      toggleOrderLineChecked(order.id, lineIndex)
        .then((res) => {
          if (res && !res.ok) {
            toast.add({ type: "error", title: kdsRefusalCopy(res.reason, isAr) });
          }
        })
        .catch(() => toast.add({ type: "error", title: isAr ? "مقدرناش نحدّث الطبق" : "Couldn't update that line", description: isAr ? "اتأكد من الاتصال وجرب تاني." : "Check the connection and tap it again." }));
    },
    [toggleOrderLineChecked, isAr],
  );

  const handleLoadMoreActive = useCallback(() => {
    activeLoadMoreStartedAtRef.current = Date.now();
    activeLoadMoreObservedLoadingRef.current = false;
    loadMoreActiveOrders();
  }, [loadMoreActiveOrders]);

  const handleLoadMoreServed = useCallback(() => {
    const nextLimit = servedLimit + 24;
    setServedLimit(nextLimit);
    if (servedOrders.length <= nextLimit) {
      loadMoreServedOrders();
    }
  }, [loadMoreServedOrders, servedLimit, servedOrders.length]);

  useKdsShortcuts({
    activeView,
    renderedOrders,
    hasPendingUndo: undoBanner !== null,
    isAr,
    stationFilter,
    onUndo,
    onRecallLast: onRecall,
    onAdvance,
    onToggleMute: () => setChimeEnabled((prev) => !prev),
    onResetToExpo: () => {
      setActiveView("tickets");
      setStationFilter("all");
      setHighlightedDishId(null);
    },
  });

  return (
    <div
      data-surface="dark-pass"
      className="min-h-dvh bg-pass text-pass-foreground"
    >
      <KdsCommandBar
        activeView={activeView}
        onActiveViewChange={setActiveView}
        stationFilter={stationFilter}
        onStationFilterChange={(station) => {
          setStationFilter(station);
          setHighlightedDishId(null);
        }}
        onHighlightedDishIdChange={setHighlightedDishId}
        activeOrderCount={activeOrders.length}
        hasMoreActiveOrders={feed.hasMoreActiveOrders}
        soldOutCount={soldOutIds.length}
        servedOrderCount={servedOrders.length}
        hasMoreServedOrders={feed.hasMoreServedOrders}
        isKdsActionPending={pendingKdsAction !== null}
        stationPendingCounts={stationPendingCounts}
        showRecentlyFulfilled={showRecentlyFulfilled}
        onShowRecentlyFulfilledChange={(next) => {
          setShowRecentlyFulfilled(next);
          if (next) {
            setServedLimit(24);
          }
        }}
        averageBumpMs={avgBumpMs}
        ticketDensity={ticketDensity}
        onToggleTicketDensity={toggleTicketDensity}
        onRecallLast={onRecall}
        chimeEnabled={chimeEnabled}
        onChimeEnabledChange={setChimeEnabled}
        isAdmin={isAdmin}
        isAr={isAr}
        roleMeta={roleMeta}
        onLocaleChange={setLocale}
        onRequestEndShift={() => setConfirmEndShift(true)}
      />

      <KdsWorkspaceStage
        activeView={activeView}
        isHydratingOrders={isHydratingOrders}
        isHydratingServedOrders={feed.isHydratingServedOrders}
        isAr={isAr}
        mobileAdvisoryDismissed={mobileAdvisoryDismissed}
        onDismissMobileAdvisory={dismissMobileAdvisory}
        allDayBatch={allDayBatch}
        allDayTotalUnits={allDayTotalUnits}
        highlightedDishId={highlightedDishId}
        onHighlightedDishIdChange={setHighlightedDishId}
        renderedOrders={renderedOrders}
        advancingOrderIds={advancingOrderIds}
        visibleOrderCount={visibleOrders.length}
        servedLimit={servedLimit}
        hasMoreActiveOrders={feed.hasMoreActiveOrders}
        isLoadingMoreActiveOrders={feed.isLoadingMoreActiveOrders}
        onLoadMoreActiveOrders={handleLoadMoreActive}
        hasMoreServedOrders={feed.hasMoreServedOrders}
        isLoadingMoreServedOrders={feed.isLoadingMoreServedOrders}
        onLoadMoreServedOrders={handleLoadMoreServed}
        showRecentlyFulfilled={showRecentlyFulfilled}
        ticketDensity={ticketDensity}
        stationFilter={stationFilter}
        soldOutIds={soldOutIds}
        onToggleLine={handleToggleLine}
        onAdvance={onAdvance}
        menuDishes={menuDishes}
        onToggleSoldOut={toggleSoldOut}
        onSetCategorySoldOut={setCategorySoldOut}
      />

      <KdsUndoBannerBridge
        banner={undoBanner}
        localOrders={orders}
        sessionToken={authSessionToken}
        isAr={isAr}
        isUndoPending={
          pendingKdsAction?.type === "undo" &&
          pendingKdsAction.orderId === undoBanner?.orderId
        }
        isUndoBlocked={pendingKdsAction !== null}
        onBannerInvalidated={dismissUndoBanner}
        onUndo={onUndo}
      />

      <SignOutConfirmDialog
        open={confirmEndShift}
        onOpenChange={setConfirmEndShift}
        variant="shift"
        surface="dark-pass"
        onConfirm={() => {
          void navigate({ to: "/staff", search: {}, replace: true }).finally(
            () => signOut(),
          );
        }}
      />
    </div>
  );
}

export const Route = createFileRoute("/kds")({
  component: KdsPage,
});
