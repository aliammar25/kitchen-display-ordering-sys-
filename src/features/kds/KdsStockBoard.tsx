/** Glove-friendly KDS stock board with single-tap dish and bulk category sold-out toggles. */
import { useState } from "react";
import { Alert02Icon, AppIcon, Search01Icon } from "@/components/icons";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  MENU_CATEGORIES,
  type DishCategoryId,
  type MenuDish,
} from "@/data/catalog/menu-catalog";
import { STATION_META } from "@/features/kds/kds-helpers";
import { cn } from "@/lib/utils";

interface PendingBulkAction {
  readonly category: DishCategoryId | "all";
  readonly soldOut: boolean;
  readonly count: number;
  readonly labelEn: string;
  readonly labelAr: string;
}

interface KdsStockBoardProps {
  readonly menuDishes: ReadonlyArray<MenuDish>;
  readonly soldOutIds: ReadonlyArray<string>;
  readonly isAr: boolean;
  readonly onToggleSoldOut: (dishId: string) => void;
  readonly onSetCategorySoldOut: (
    category: DishCategoryId | "all",
    soldOut: boolean,
  ) => void;
}

export function KdsStockBoard({
  menuDishes,
  soldOutIds,
  isAr,
  onToggleSoldOut,
  onSetCategorySoldOut,
}: KdsStockBoardProps) {
  const [stockQuery, setStockQuery] = useState("");
  const [stockCategory, setStockCategory] = useState<DishCategoryId | "all">(
    "all",
  );
  const [pendingBulkAction, setPendingBulkAction] =
    useState<PendingBulkAction | null>(null);

  const totalDishCount = menuDishes.length;
  const normalizedStockQuery = stockQuery.trim().toLowerCase();
  const filteredStockDishes = menuDishes.filter((dish) => {
    const matchesCat =
      stockCategory === "all" || dish.category === stockCategory;
    const matchesQuery =
      normalizedStockQuery.length === 0 ||
      dish.nameEn.toLowerCase().includes(normalizedStockQuery) ||
      dish.nameAr.includes(normalizedStockQuery);
    return matchesCat && matchesQuery;
  });

  const activeCatMeta = MENU_CATEGORIES.find((c) => c.id === stockCategory);
  const activeCatLabelEn =
    stockCategory === "all"
      ? `All ${totalDishCount} Dishes`
      : (activeCatMeta?.shortEn ?? "Category");
  const activeCatLabelAr =
    stockCategory === "all"
      ? `كل الـ ${totalDishCount} طبق`
      : (activeCatMeta?.shortAr ?? "القسم");
  const categoryDishes = menuDishes.filter((d) =>
    stockCategory === "all" ? true : d.category === stockCategory,
  );
  const categorySoldOutCount = categoryDishes.filter((d) =>
    soldOutIds.includes(d.id),
  ).length;

  return (
    <div className="overflow-hidden rounded-[24px] bg-stone-50 p-4 text-zinc-950 shadow-md sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="text-base font-bold tracking-tight text-zinc-950">
            {isAr ? "إدارة النواقص" : "Stock Board"}
          </h2>
          <span className="text-xs font-bold text-zinc-600 tabular-price">
            {soldOutIds.length} / {totalDishCount} {isAr ? "غير متاح" : "sold out"}
          </span>
        </div>

        <div className="w-full sm:w-64">
          <InputGroup className="h-9 rounded-full border-zinc-300 bg-white text-zinc-950">
            <InputGroupAddon>
              <AppIcon icon={Search01Icon} size={14} className="text-zinc-500" />
            </InputGroupAddon>
            <InputGroupInput
              value={stockQuery}
              onChange={(event) => setStockQuery(event.target.value)}
              placeholder={
                isAr
                  ? `بحث في الـ ${totalDishCount} طبق…`
                  : `Filter ${totalDishCount} dishes…`
              }
              aria-label={isAr ? "بحث في الأصناف" : "Filter dishes"}
            />
          </InputGroup>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-zinc-100 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={stockCategory === "all"}
            onClick={() => {
              setStockCategory("all");
              setPendingBulkAction(null);
            }}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-bold transition-colors",
              stockCategory === "all"
                ? "bg-zinc-900 text-white"
                : "bg-white text-zinc-700 hover:bg-zinc-200",
            )}
          >
            {isAr ? `الكل (${totalDishCount})` : `All (${totalDishCount})`}
          </button>
          {MENU_CATEGORIES.map((cat) => {
            const selected = stockCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setStockCategory(cat.id);
                  setPendingBulkAction(null);
                }}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-bold transition-colors",
                  selected
                    ? "bg-zinc-900 text-white"
                    : "bg-white text-zinc-700 hover:bg-zinc-200",
                )}
              >
                {isAr ? cat.shortAr : cat.shortEn}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {categorySoldOutCount > 0 ? (
            <button
              type="button"
              onClick={() =>
                setPendingBulkAction({
                  category: stockCategory,
                  soldOut: false,
                  count: categoryDishes.length,
                  labelEn: activeCatLabelEn,
                  labelAr: activeCatLabelAr,
                })
              }
              className="rounded-full bg-status-ready px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-status-ready/90"
            >
              {isAr
                ? `إتاحة ${activeCatLabelAr}`
                : `Restore ${activeCatLabelEn}`}
            </button>
          ) : null}

          {categorySoldOutCount < categoryDishes.length ? (
            <button
              type="button"
              onClick={() =>
                setPendingBulkAction({
                  category: stockCategory,
                  soldOut: true,
                  count: categoryDishes.length,
                  labelEn: activeCatLabelEn,
                  labelAr: activeCatLabelAr,
                })
              }
              className="rounded-full bg-destructive px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-destructive/90"
            >
              {isAr
                ? `إيقاف ${activeCatLabelAr}`
                : `Mark ${activeCatLabelEn} Sold Out`}
            </button>
          ) : null}
        </div>
      </div>

      {pendingBulkAction ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-primary/12 p-3 text-xs ring-1 ring-primary/35">
          <div className="flex items-center gap-2 font-bold text-primary-ink">
            <AppIcon
              icon={Alert02Icon}
              size={16}
              className="shrink-0 text-primary-ink"
            />
            <span>
              {pendingBulkAction.soldOut
                ? isAr
                  ? `تأكيد إيقاف كل أطباق "${pendingBulkAction.labelAr}" (${pendingBulkAction.count})؟`
                  : `Mark all ${pendingBulkAction.count} dishes in "${pendingBulkAction.labelEn}" as sold out?`
                : isAr
                  ? `تأكيد إعادة إتاحة "${pendingBulkAction.labelAr}" (${pendingBulkAction.count})؟`
                  : `Restore all ${pendingBulkAction.count} dishes in "${pendingBulkAction.labelEn}"?`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onSetCategorySoldOut(
                  pendingBulkAction.category,
                  pendingBulkAction.soldOut,
                );
                setPendingBulkAction(null);
              }}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs font-bold text-white transition-colors",
                pendingBulkAction.soldOut
                  ? "bg-destructive hover:bg-destructive/90"
                  : "bg-status-ready hover:bg-status-ready/90",
              )}
            >
              {pendingBulkAction.soldOut
                ? isAr
                  ? "تأكيد الإيقاف"
                  : "Mark Sold Out"
                : isAr
                  ? "تأكيد الإتاحة"
                  : "Restore All"}
            </button>
            <button
              type="button"
              onClick={() => setPendingBulkAction(null)}
              className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-zinc-700 hover:bg-zinc-200"
            >
              {isAr ? "تراجع" : "Keep"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filteredStockDishes.map((dish) => {
          const is86 = soldOutIds.includes(dish.id);
          const stationMeta = STATION_META[dish.station];
          return (
            <button
              key={dish.id}
              type="button"
              aria-pressed={is86}
              onClick={() => onToggleSoldOut(dish.id)}
              className={cn(
                "flex min-h-[58px] items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-start transition-colors active:scale-[0.98]",
                is86
                  ? "bg-destructive/10 ring-1 ring-destructive/30 hover:bg-destructive/15"
                  : "bg-white shadow-xs hover:bg-zinc-100",
              )}
            >
              <div className="min-w-0">
                <p
                  className={cn(
                    "truncate text-sm font-bold",
                    is86
                      ? "text-destructive line-through decoration-destructive"
                      : "text-zinc-950",
                  )}
                >
                  {isAr ? dish.nameAr : dish.nameEn}
                </p>
                <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-zinc-500">
                  <span
                    className={cn("size-1.5 rounded-full", stationMeta.dot)}
                  />
                  {isAr ? stationMeta.shortAr : stationMeta.shortEn}
                </span>
              </div>

              {is86 ? (
                <span className="inline-flex min-w-[5.75rem] shrink-0 items-center justify-center rounded-full bg-destructive px-2.5 py-0.5 text-xs font-bold text-white uppercase">
                  {isAr ? "نفد" : "Sold Out"}
                </span>
              ) : (
                <span className="inline-flex min-w-[5.75rem] shrink-0 items-center justify-center gap-1.5 text-xs font-bold text-status-ready">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-status-ready"
                  />
                  <span>{isAr ? "متاح" : "In Stock"}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
