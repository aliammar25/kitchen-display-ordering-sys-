/** Kitchen Display System (KDS) ticket card, one card per active kitchen order. */
import type { KdsOrderStatus, KitchenOrder } from "@/app/store/store-context";
import { Alert02Icon, AppIcon, Tick02Icon } from "@/components/icons";
import type { DishStation } from "@/data/catalog/menu-catalog";
import {
  cleanLineNote,
  cleanModifierParts,
  extractTicketAllergyBanner,
  formatTableTag,
  getNextAction,
  kitchenStartMs,
  STATION_META,
} from "@/features/kds/kds-helpers";
import {
  KdsElapsedLabel,
  useTicketAlertState,
} from "@/features/kds/KdsTicketTimers";
import { cn } from "@/lib/utils";

interface KdsTicketCardProps {
  readonly order: KitchenOrder;
  readonly position: number | null;
  readonly stationFilter: DishStation | "all";
  readonly highlightedDishId: string | null;
  readonly soldOutIds: ReadonlyArray<string>;
  readonly isAr: boolean;
  readonly isAdvancePending: boolean;
  readonly onToggleLine: (order: KitchenOrder, lineIndex: number) => void;
  readonly onAdvance: (order: KitchenOrder, nextStatus: KdsOrderStatus) => void;
}

export function KdsTicketCard({
  order,
  position,
  stationFilter,
  highlightedDishId,
  soldOutIds,
  isAr,
  isAdvancePending,
  onToggleLine,
  onAdvance,
}: KdsTicketCardProps) {
  const startedAtMs = kitchenStartMs(order);
  const { isWarning, isOverdue, waitAlert } = useTicketAlertState(order);
  const allergyBanner = extractTicketAllergyBanner(order);
  const tableTag = formatTableTag(order.tableNumber, isAr);

  const indexedLines = order.items.map((item, index) => ({ item, index }));
  const primaryLines =
    stationFilter === "all"
      ? indexedLines
      : indexedLines.filter((entry) => entry.item.station === stationFilter);
  const secondaryLines =
    stationFilter === "all"
      ? []
      : indexedLines.filter((entry) => entry.item.station !== stationFilter);

  const isServed = order.status === "served";
  const scopedCheckedCount = primaryLines.filter(
    (entry) => entry.item.checkedOff || isServed,
  ).length;
  const allScopedChecked =
    primaryLines.length > 0 && scopedCheckedCount === primaryLines.length;
  const allOrderChecked =
    order.items.length > 0 && order.items.every((item) => item.checkedOff);

  const nextAction = getNextAction(order.status, isAr, allOrderChecked);
  const waitingOnOtherStations =
    nextAction?.next === "served" &&
    secondaryLines.some((entry) => !entry.item.checkedOff);

  const headerBarCls =
    order.status === "served"
      ? "bg-zinc-700 text-white"
      : order.status === "ready"
        ? "bg-status-ready text-white"
        : isOverdue
          ? "bg-destructive text-white"
          : isWarning
            ? "bg-zinc-900 text-white"
            : "bg-status-ready text-white";

  const statusLabel =
    order.status === "served"
      ? isAr
        ? "مقدم"
        : "SERVED"
      : order.status === "ready"
        ? isAr
          ? "جاهز"
          : "READY"
        : order.status === "firing"
          ? isAr
            ? "تحضير"
            : "FIRING"
          : isAr
            ? "جديد"
            : "NEW";

  const matchesHighlight =
    !highlightedDishId ||
    order.items.some(
      (item) => item.dishId === highlightedDishId && !item.checkedOff && !isServed,
    );
  const dimmedByHighlight = !matchesHighlight && !isServed;

  return (
    <article
      className={cn(
        "flex flex-col overflow-hidden rounded-[24px] bg-stone-50 text-zinc-950 shadow-md",
        dimmedByHighlight && "opacity-40",
        highlightedDishId && matchesHighlight
          ? "ring-2 ring-primary"
          : isOverdue
            ? "ring-2 ring-destructive"
            : order.status === "ready"
              ? "ring-2 ring-status-ready/50"
              : "",
      )}
    >
      <div
        className={cn(
          "relative flex min-h-[42px] flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3.5 py-2",
          headerBarCls,
        )}
      >
        <div className="relative flex min-w-0 items-center gap-1.5">
          {position !== null ? (
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-xs font-bold tabular-nums",
                position <= 9
                  ? "bg-black/30 text-white"
                  : "bg-transparent text-white/90 ring-1 ring-white/45",
              )}
            >
              {position}
            </span>
          ) : null}
          <bdi
            dir="ltr"
            className="truncate text-sm font-bold tracking-tight tabular-price"
          >
            #{order.id}
          </bdi>
          <span className="shrink-0 rounded-full bg-black/20 px-2 py-0.5 text-xs font-bold tabular-price">
            {tableTag}
          </span>
        </div>

        <div className="relative flex min-w-0 shrink-0 items-center gap-1.5 text-xs font-bold tabular-price">
          <span className="max-w-[6rem] truncate text-end text-xs tracking-wider uppercase opacity-90">
            {statusLabel}
          </span>
          <KdsElapsedLabel
            startedAtMs={startedAtMs}
            isWarning={isWarning}
            isOverdue={isOverdue}
          />
        </div>
      </div>

      {allergyBanner ? (
        <div
          role="alert"
          className="flex items-center gap-1.5 bg-destructive px-3 py-1.5 text-xs font-bold tracking-wide text-white uppercase"
        >
          <AppIcon icon={Alert02Icon} size={13} className="shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {isAr ? "حساسية:" : "ALLERGY:"} {allergyBanner}
          </span>
        </div>
      ) : null}

      {waitAlert !== "none" ? (
        <div
          role="alert"
          className={cn(
            "flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold tracking-wide uppercase",
            waitAlert === "late_30"
              ? "bg-destructive text-white"
              : "bg-amber-300 text-amber-950",
          )}
        >
          <AppIcon icon={Alert02Icon} size={13} className="shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {waitAlert === "late_30"
              ? isAr
                ? "لسه ما بدأش · 30 دقيقة — هيتلغي تلقائيًا عند 45"
                : "Not started · 30 min — starts auto-cancelling at 45"
              : isAr
                ? "لسه ما بدأش · 15 دقيقة"
                : "Not started · 15 min"}
          </span>
        </div>
      ) : null}

      <div className="flex flex-1 flex-col gap-y-2">
        {primaryLines.map(({ item, index }) => {
          const isChecked = Boolean(item.checkedOff) || isServed;
          const stationMeta = STATION_META[item.station];
          const isLineSoldOut =
            !isChecked &&
            (order.status === "new" || order.status === "firing") &&
            soldOutIds.includes(item.dishId);
          const canToggle = order.status !== "served";
          const dishTitle = isAr ? item.nameAr : item.nameEn;
          const cleanedNote = cleanLineNote(item.note, allergyBanner);
          const modifierParts = cleanModifierParts(
            dishTitle,
            isAr ? item.modifiersSummaryAr : item.modifiersSummaryEn,
          );
          const isDishHighlighted =
            Boolean(highlightedDishId) &&
            item.dishId === highlightedDishId &&
            !isChecked;

          return (
            <button
              key={`${order.id}-line-${index}`}
              type="button"
              disabled={!canToggle}
              aria-pressed={isChecked}
              onClick={() => onToggleLine(order, index)}
              className={cn(
                "flex w-full flex-col gap-1 px-2.5 py-1.5 text-start transition-colors duration-100 sm:px-3 sm:py-2",
                canToggle &&
                  "cursor-pointer hover:bg-zinc-200/55 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-red-600",
                isChecked && "bg-zinc-100/80",
                isDishHighlighted && "bg-primary/15",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
                  {isChecked ? (
                    <span className="inline-flex size-4 shrink-0 self-center items-center justify-center rounded-full bg-status-ready text-white">
                      <AppIcon icon={Tick02Icon} size={11} />
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      "min-w-0 flex-1 text-[15px] leading-tight font-bold tracking-tight text-zinc-950 tabular-price [overflow-wrap:anywhere] sm:text-[17px]",
                      isChecked && "text-zinc-600",
                      isChecked && !isServed &&
                        "line-through decoration-zinc-500 decoration-2",
                    )}
                  >
                    <bdi
                      dir="ltr"
                      className={cn(
                        "me-1",
                        isChecked ? "text-zinc-600" : "text-zinc-900",
                      )}
                    >
                      {item.quantity}×
                    </bdi>
                    {dishTitle}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1 pt-0.5">
                  {isLineSoldOut ? (
                    <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-white uppercase">
                      {isAr ? "نفد" : "Sold Out"}
                    </span>
                  ) : null}
                  {stationFilter === "all" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-600">
                      <span
                        className={cn("size-1.5 rounded-full", stationMeta.dot)}
                      />
                      {isAr ? stationMeta.shortAr : stationMeta.shortEn}
                    </span>
                  ) : null}
                </div>
              </div>

              {modifierParts.length > 0 ? (
                <div
                  className={cn(
                    "flex flex-wrap gap-x-2 gap-y-0.5 ps-3.5 text-[11px] font-bold sm:ps-4 sm:text-xs",
                    isChecked
                      ? "text-zinc-600"
                      : "text-zinc-800",
                    isChecked && !isServed && "line-through",
                  )}
                >
                  {modifierParts.map((mod, modIdx) => (
                    <span key={`${index}-mod-${modIdx}`}>+ {mod}</span>
                  ))}
                </div>
              ) : null}

              {cleanedNote ? (
                <div className="mt-0.5 ms-4 rounded-2xl border-s-2 border-primary bg-primary/12 px-2.5 py-1 text-xs font-bold text-primary-ink [overflow-wrap:anywhere]">
                  {isAr ? "ملاحظة:" : "NOTE:"} {cleanedNote}
                </div>
              ) : null}
            </button>
          );
        })}

        {secondaryLines.length > 0 ? (
          <div className="bg-zinc-100/80 px-3 py-2">
            <span className="mb-1 block text-xs font-bold tracking-wider text-zinc-500 uppercase">
              {isAr ? "محطات أخرى على نفس الأوردر" : "Other stations"}
            </span>
            <div className="flex flex-col gap-0.5">
              {secondaryLines.map(({ item, index }) => {
                const stationMeta = STATION_META[item.station];
                return (
                  <div
                    key={`${order.id}-other-${index}`}
                    className={cn(
                      "flex items-center justify-between gap-2 text-xs text-zinc-500",
                      item.checkedOff && "line-through opacity-70",
                    )}
                  >
                    <span className="min-w-0 truncate font-bold">
                      <bdi dir="ltr" className="me-1 tabular-price">
                        {item.quantity}×
                      </bdi>
                      {isAr ? item.nameAr : item.nameEn}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs">
                      <span
                        className={cn("size-1.5 rounded-full", stationMeta.dot)}
                      />
                      {isAr ? stationMeta.shortAr : stationMeta.shortEn}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2 bg-zinc-100 p-2.5">
        <span
          title={isAr ? "عدد الأطباق المجهزة" : "Plated item count"}
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold tabular-price",
            allScopedChecked
              ? "bg-status-ready text-white"
              : scopedCheckedCount > 0
                ? "bg-status-ready/15 text-status-ready"
                : "text-zinc-600",
          )}
        >
          {scopedCheckedCount}/{primaryLines.length}
        </span>

        {waitingOnOtherStations ? (
          <div className="flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-full bg-zinc-200 px-4 py-1.5 text-center text-xs font-bold text-zinc-700 uppercase">
            <span className="truncate">{isAr ? "مستني باقي المحطات" : "Other stations cooking"}</span>
          </div>
        ) : nextAction ? (
          <button
            type="button"
            disabled={isAdvancePending}
            aria-busy={isAdvancePending}
            onClick={() => onAdvance(order, nextAction.next)}
            className={cn(
              "flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-full px-4 py-1.5 text-center text-xs leading-tight font-bold tracking-wide uppercase shadow-xs transition-colors duration-100 disabled:cursor-wait disabled:opacity-65",
              nextAction.btnCls,
            )}
          >
            <span className="truncate">
              {isAdvancePending
                ? isAr
                  ? "جارٍ التحديث…"
                  : "Updating…"
                : nextAction.label}
            </span>
          </button>
        ) : (
          <div className="flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-full bg-zinc-200 px-4 py-1.5 text-xs font-bold text-zinc-700 uppercase">
            <span className="truncate">{isAr ? "تم التقديم" : "Served"}</span>
          </div>
        )}
      </div>
    </article>
  );
}
