/** Main responsive KDS panel: live tickets, fulfilled history, and stock controls. */
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  DishCategoryId,
  DishStation,
  MenuDish,
} from "@/data/catalog/menu-catalog";
import type { KdsOrderStatus, KitchenOrder } from "@/domain/contracts";
import { STATION_META } from "@/features/kds/kds-helpers";
import { KdsMobileAdvisory } from "@/features/kds/KdsViewControls";
import { KdsStockBoard } from "@/features/kds/KdsStockBoard";
import { KdsTicketCard } from "@/features/kds/KdsTicketCard";
import { cn } from "@/lib/utils";

type KdsAllDayItem = {
  readonly dishId: string;
  readonly station: DishStation;
  readonly quantity: number;
  readonly nameEn: string;
  readonly nameAr: string;
};

interface KdsWorkspaceStageProps {
  readonly activeView: "tickets" | "stock";
  readonly isHydratingOrders: boolean;
  readonly isHydratingServedOrders: boolean;
  readonly isAr: boolean;
  readonly mobileAdvisoryDismissed: boolean;
  readonly onDismissMobileAdvisory: () => void;
  readonly allDayBatch: ReadonlyArray<KdsAllDayItem>;
  readonly allDayTotalUnits: number;
  readonly highlightedDishId: string | null;
  readonly onHighlightedDishIdChange: (dishId: string | null) => void;
  readonly renderedOrders: ReadonlyArray<KitchenOrder>;
  readonly advancingOrderIds: ReadonlySet<string>;
  readonly visibleOrderCount: number;
  readonly servedLimit: number;
  readonly hasMoreActiveOrders: boolean;
  readonly isLoadingMoreActiveOrders: boolean;
  readonly onLoadMoreActiveOrders: () => void;
  readonly hasMoreServedOrders: boolean;
  readonly isLoadingMoreServedOrders: boolean;
  readonly onLoadMoreServedOrders: () => void;
  readonly showRecentlyFulfilled: boolean;
  readonly ticketDensity: "comfortable" | "compact";
  readonly stationFilter: DishStation | "all";
  readonly soldOutIds: ReadonlyArray<string>;
  readonly onToggleLine: (order: KitchenOrder, lineIndex: number) => void;
  readonly onAdvance: (order: KitchenOrder, status: KdsOrderStatus) => void;
  readonly menuDishes: ReadonlyArray<MenuDish>;
  readonly onToggleSoldOut: (dishId: string, category?: DishCategoryId) => void;
  readonly onSetCategorySoldOut: (
    category: DishCategoryId | "all",
    soldOut: boolean,
  ) => number;
}

export function KdsWorkspaceStage({
  activeView,
  isHydratingOrders,
  isHydratingServedOrders,
  isAr,
  mobileAdvisoryDismissed,
  onDismissMobileAdvisory,
  allDayBatch,
  allDayTotalUnits,
  highlightedDishId,
  onHighlightedDishIdChange,
  renderedOrders,
  advancingOrderIds,
  visibleOrderCount,
  servedLimit,
  hasMoreActiveOrders,
  isLoadingMoreActiveOrders,
  onLoadMoreActiveOrders,
  hasMoreServedOrders,
  isLoadingMoreServedOrders,
  onLoadMoreServedOrders,
  showRecentlyFulfilled,
  ticketDensity,
  stationFilter,
  soldOutIds,
  onToggleLine,
  onAdvance,
  menuDishes,
  onToggleSoldOut,
  onSetCategorySoldOut,
}: KdsWorkspaceStageProps) {
  const isHydratingVisibleOrders = showRecentlyFulfilled
    ? isHydratingServedOrders
    : isHydratingOrders;
  return (
    <>
      {mobileAdvisoryDismissed ? null : (
        <KdsMobileAdvisory isAr={isAr} onDismiss={onDismissMobileAdvisory} />
      )}

      <p className="mx-auto mt-2 w-full max-w-[1600px] px-3 text-[11px] font-bold text-zinc-500 sm:px-4 lg:hidden">
        {isAr
          ? "شاشة صغيرة: بوابة المطبخ ماشي أحسن على شاشة كبيرة."
          : "Small screen: the kitchen pass works best on a big screen."}
      </p>

      <div
        id="kds-panel"
        role="tabpanel"
        aria-labelledby={
          activeView === "tickets" ? "kds-tab-tickets" : "kds-tab-stock"
        }
        tabIndex={0}
      >
        {activeView === "tickets" ? (
          <div className="bg-pass-surface/70 px-3 py-1.5 sm:px-4">
            <div className="mx-auto flex max-w-[1600px] items-center gap-2.5">
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold tracking-wider text-primary uppercase tabular-price">
                <span>{isAr ? "إجمالي التحضير" : "ALL-DAY"}</span>
                <span className="text-white">{allDayTotalUnits}</span>
              </span>
              {allDayBatch.length === 0 ? (
                <span className="min-w-0 truncate text-xs font-normal text-pass-muted">
                  {isAr
                    ? "لا توجد أطباق قيد التحضير على هذه المحطة"
                    : "No unchecked cooking items on this rail"}
                </span>
              ) : (
                <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {allDayBatch.map((entry) => {
                    const active = highlightedDishId === entry.dishId;
                    return (
                      <button
                        key={entry.dishId}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onHighlightedDishIdChange(
                            active ? null : entry.dishId,
                          )
                        }
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold transition-colors",
                          active
                            ? "bg-primary/20 text-white ring-1 ring-primary/60"
                            : "bg-pass text-pass-foreground hover:bg-white/10",
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            STATION_META[entry.station].dot,
                          )}
                        />
                        <bdi
                          dir="ltr"
                          className="text-xs font-bold text-primary tabular-price"
                        >
                          {entry.quantity}×
                        </bdi>
                        <span className="font-bold text-white">
                          {isAr ? entry.nameAr : entry.nameEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : null}

        <main
          id="main-content"
          className="mx-auto max-w-[1600px] px-3 pt-3 pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] focus:outline-none sm:px-4"
        >
          <h1 className="sr-only">
            {isAr
              ? "شاشة مطبخ FlameLink · كريف"
              : "FlameLink Kitchen Pass · Krave"}
          </h1>

          {activeView === "tickets" ? (
            isHydratingVisibleOrders ? (
              <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {[0, 1, 2, 3].map((slot) => (
                  <div
                    key={slot}
                    className="flex flex-col gap-3 rounded-[24px] bg-pass-surface p-3.5"
                  >
                    <Skeleton className="h-11 w-full rounded-2xl" />
                    <Skeleton className="h-16 w-full rounded-2xl" />
                    <Skeleton className="h-16 w-full rounded-2xl" />
                    <Skeleton className="h-11 w-full rounded-full" />
                  </div>
                ))}
              </div>
            ) : renderedOrders.length === 0 ? (
              <Empty className="rounded-[24px] bg-pass-surface py-14">
                <EmptyHeader>
                  <EmptyMedia>
                    <EmptySpotIcon variant="kitchen" />
                  </EmptyMedia>
                  <EmptyTitle className="text-white">
                    {showRecentlyFulfilled
                      ? isAr
                        ? "مفيش تذاكر مستلمة على المحطة دي"
                        : "No served tickets on this station"
                      : hasMoreActiveOrders
                        ? isAr
                          ? "فيه تذاكر إضافية على خط المطبخ"
                          : "More tickets are available on this pass"
                        : isAr
                          ? "شاشة المطبخ فاضية حاليا"
                          : "Pass rail is clear"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {showRecentlyFulfilled
                      ? hasMoreServedOrders
                        ? isAr
                          ? "حمّل تذاكر مستلمة أقدم لعرض نتائج إضافية."
                          : "Load older served tickets to see more results."
                        : isAr
                          ? "لا توجد تذاكر مستلمة إضافية لهذا القسم."
                          : "There are no more served tickets for this station."
                      : hasMoreActiveOrders
                        ? isAr
                          ? "حمّل تذاكر إضافية لمتابعة خط المطبخ."
                          : "Load more tickets to continue through the pass."
                        : isAr
                          ? "كل الأوردرات لهذا القسم اتسلمت بنجاح."
                          : "All tickets for this fire station have been bumped."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-4">
                <div
                  className={cn(
                    "relative grid grid-cols-1 items-start gap-3",
                    ticketDensity === "compact"
                      ? "md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
                      : "md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
                  )}
                >
                  {renderedOrders.map((order, idx) => (
                    <KdsTicketCard
                      key={order.id}
                      order={order}
                      position={order.status !== "served" ? idx + 1 : null}
                      stationFilter={stationFilter}
                      highlightedDishId={highlightedDishId}
                      soldOutIds={soldOutIds}
                      isAr={isAr}
                      isAdvancePending={advancingOrderIds.has(order.id)}
                      onToggleLine={onToggleLine}
                      onAdvance={onAdvance}
                    />
                  ))}
                </div>
                {showRecentlyFulfilled &&
                (visibleOrderCount > servedLimit || hasMoreServedOrders) ? (
                  <div className="flex justify-center">
                    <LoadMoreButton
                      isAr={isAr}
                      isLoading={isLoadingMoreServedOrders}
                      label={
                        visibleOrderCount > servedLimit
                          ? isAr
                            ? `عرض المزيد (${visibleOrderCount - servedLimit} تذكرة)`
                            : `Show more (${visibleOrderCount - servedLimit} tickets)`
                          : isAr
                            ? "عرض المزيد"
                            : "Show more"
                      }
                      onClick={onLoadMoreServedOrders}
                    />
                  </div>
                ) : null}
              </div>
            )
          ) : (
            <KdsStockBoard
              menuDishes={menuDishes}
              soldOutIds={soldOutIds}
              isAr={isAr}
              onToggleSoldOut={onToggleSoldOut}
              onSetCategorySoldOut={onSetCategorySoldOut}
            />
          )}
        </main>

        {activeView === "tickets" &&
        !isHydratingVisibleOrders &&
        !showRecentlyFulfilled &&
        hasMoreActiveOrders ? (
          <div className="mx-auto flex max-w-[1600px] justify-center px-3 pb-8 sm:px-4">
            <LoadMoreButton
              isAr={isAr}
              isLoading={isLoadingMoreActiveOrders}
              label={isAr ? "تحميل تذاكر إضافية" : "Load more tickets"}
              onClick={onLoadMoreActiveOrders}
            />
          </div>
        ) : null}

        {activeView === "tickets" &&
        !isHydratingVisibleOrders &&
        showRecentlyFulfilled &&
        renderedOrders.length === 0 &&
        hasMoreServedOrders ? (
          <div className="mx-auto flex max-w-[1600px] justify-center px-3 pb-8 sm:px-4">
            <LoadMoreButton
              isAr={isAr}
              isLoading={isLoadingMoreServedOrders}
              label={isAr ? "تحميل تذاكر إضافية" : "Load more tickets"}
              onClick={onLoadMoreServedOrders}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}

function LoadMoreButton({
  isAr,
  isLoading,
  label,
  onClick,
}: {
  readonly isAr: boolean;
  readonly isLoading: boolean;
  readonly label: string;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={isLoading}
      onClick={onClick}
      className="inline-flex h-9 items-center rounded-full bg-white/10 px-5 text-xs font-bold text-zinc-100 transition-colors hover:bg-white/16 disabled:cursor-wait disabled:opacity-60"
    >
      {isLoading ? (isAr ? "جارٍ تحميل التذاكر…" : "Loading tickets…") : label}
    </button>
  );
}
