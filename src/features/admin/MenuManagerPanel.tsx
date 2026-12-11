/** Admin menu catalog table with instant sold-out toggles, edit, and archive actions. */
import { useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { Add01Icon, AppIcon, Search01Icon } from "@/components/icons";
import { ConfirmActionDialog } from "@/components/shared/ConfirmActionDialog";
import { DishImage } from "@/components/shared/DishImage";
import { FilterRail } from "@/components/shared/FilterRail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import {
  MENU_CATEGORIES,
  type DishCategoryId,
  type DishStation,
  type MenuDish,
} from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";
import type { AdminDashboardData } from "@/features/admin/AdminDataBridge";
import { DishEditorDrawer } from "@/features/admin/DishEditorDrawer";
import { TablePerkCard } from "@/features/admin/TablePerkCard";
import { cn } from "@/lib/utils";

function formatStationLabel(station: DishStation, isAr: boolean): string {
  switch (station) {
    case "cast-iron":
      return isAr ? "الجريل" : "Cast Iron";
    case "stone-oven":
      return isAr ? "الفرن" : "Oven";
    case "oak-charcoal":
      return isAr ? "الفحم" : "Oak Charcoal";
    case "bar":
      return isAr ? "البار" : "Bar";
  }
}

export function MenuManagerPanel({ data }: { readonly data: AdminDashboardData }) {
  const { locale } = useAppAppearance();
  const { soldOutIds, toggleSoldOut } = useKraveStore();
  const isAr = locale === "ar";

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<DishCategoryId | "all">("all");
  const [showArchived, setShowArchived] = useState(false);
  const [onlySoldOut, setOnlySoldOut] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<MenuDish | null>(null);
  const [pendingArchiveDish, setPendingArchiveDish] = useState<MenuDish | null>(
    null,
  );
  const [archiveBusy, setArchiveBusy] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();

  const scopedDishes = useMemo(
    () =>
      showArchived
        ? data.allDishes
        : data.allDishes.filter((dish) => !dish.isArchived),
    [data.allDishes, showArchived],
  );

  const visibleDishes = useMemo(
    () =>
      scopedDishes.filter((dish) => {
        if (onlySoldOut && !(dish.soldOut || soldOutIds.includes(dish.id))) {
          return false;
        }
        if (categoryFilter !== "all" && dish.category !== categoryFilter) {
          return false;
        }
        if (!normalizedQuery) {
          return true;
        }
        return (
          dish.nameEn.toLowerCase().includes(normalizedQuery) ||
          dish.nameAr.includes(query.trim()) ||
          dish.slug.includes(normalizedQuery)
        );
      }),
    [categoryFilter, normalizedQuery, onlySoldOut, query, scopedDishes, soldOutIds],
  );

  const archivedCount = data.allDishes.filter((d) => d.isArchived).length;
  const soldOutCount = scopedDishes.filter((d) =>
    Boolean(d.soldOut || soldOutIds.includes(d.id)),
  ).length;
  const hasActiveFilters =
    onlySoldOut || categoryFilter !== "all" || normalizedQuery.length > 0;

  return (
    <div className="flex flex-col gap-5">
      <TablePerkCard data={data} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <AppIcon
              icon={Search01Icon}
              size={14}
              className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isAr ? "ابحث في الأطباق..." : "Search dishes..."}
              className="h-9 rounded-full bg-card ps-8 text-xs shadow-xs"
            />
          </div>

          <button
            type="button"
            aria-pressed={onlySoldOut}
            onClick={() => setOnlySoldOut((prev) => !prev)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors tabular-price",
              onlySoldOut
                ? "bg-destructive text-white shadow-xs"
                : soldOutCount > 0
                  ? "bg-destructive/10 text-destructive hover:bg-destructive/15"
                  : "bg-card text-muted-foreground shadow-xs hover:text-foreground",
            )}
          >
            {soldOutCount > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 rounded-full",
                  onlySoldOut ? "bg-white" : "bg-destructive",
                )}
              />
            ) : null}
            <span>
              {isAr
                ? `نفدت الكمية (${soldOutCount})`
                : `Sold Out (${soldOutCount})`}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={showArchived}
            onClick={() => setShowArchived((prev) => !prev)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-bold transition-colors tabular-price",
              showArchived
                ? "bg-foreground text-background"
                : "bg-card text-muted-foreground shadow-xs hover:text-foreground",
            )}
          >
            {isAr
              ? `المؤرشفة (${archivedCount})`
              : `Show Archived (${archivedCount})`}
          </button>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={() => {
            setEditingDish(null);
            setDrawerOpen(true);
          }}
          className="h-9 rounded-full px-4 text-xs font-bold"
        >
          <AppIcon icon={Add01Icon} size={14} data-icon="inline-start" />
          <span>{isAr ? "إضافة طبق جديد" : "Add Dish"}</span>
        </Button>
      </div>

      <FilterRail
        ariaLabel={isAr ? "تصنيفات المنيو" : "Menu categories"}
        chips={[
          {
            id: "all" as const,
            label: isAr ? "الكل" : "All",
            count: scopedDishes.length,
          },
          ...MENU_CATEGORIES.map((cat) => ({
            id: cat.id,
            label: isAr ? cat.shortAr : cat.shortEn,
          })),
        ]}
        activeId={categoryFilter}
        onSelect={setCategoryFilter}
      />

      {visibleDishes.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-[24px] bg-card px-6 py-12 text-center shadow-card">
          <p className="text-sm font-bold text-foreground">
            {onlySoldOut && soldOutCount === 0
              ? isAr
                ? "كل الأطباق متاحة حالياً"
                : "No sold-out dishes right now"
              : isAr
                ? "لا توجد أطباق مطابقة للفلاتر"
                : "No dishes match these filters"}
          </p>
          <p className="max-w-sm text-xs text-muted-foreground">
            {onlySoldOut && soldOutCount === 0
              ? isAr
                ? "لا يوجد أي طبق متوقف حالياً في المنيو."
                : "Every active dish is currently in stock on the live menu."
              : isAr
                ? "جرّب تعديل البحث أو إزالة الفلاتر لعرض باقي الأطباق."
                : "Try clearing your search or resetting the active filters."}
          </p>
          {hasActiveFilters ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setQuery("");
                setCategoryFilter("all");
                setOnlySoldOut(false);
              }}
              className="mt-1 rounded-full text-xs font-bold"
            >
              {isAr ? "إعادة تعيين الفلاتر" : "Reset filters"}
            </Button>
          ) : null}
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {visibleDishes.map((dish) => {
          const isSoldOut = Boolean(dish.soldOut || soldOutIds.includes(dish.id));
          return (
            <article
              key={dish.id}
              className={cn(
                "flex flex-col justify-between gap-3.5 rounded-[24px] bg-card p-3.5 shadow-card transition-opacity",
                dish.isArchived && "opacity-65",
              )}
            >
              <div className="flex items-start gap-3">
                <DishImage
                  src={dish.image}
                  alt={isAr ? dish.nameAr : dish.nameEn}
                  className="size-16 shrink-0 rounded-[16px] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-sm font-bold text-foreground">
                      {isAr ? dish.nameAr : dish.nameEn}
                    </h3>
                    <bdi
                      dir="ltr"
                      className="shrink-0 text-xs font-bold text-primary-ink tabular-price"
                    >
                      {formatEgp(dish.pricePiasters, locale)}
                    </bdi>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {isAr ? dish.nameEn : dish.nameAr}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-normal text-muted-foreground">
                      {formatStationLabel(dish.station, isAr)}
                    </span>
                    {isSoldOut ? (
                      <span className="inline-flex items-center gap-1.5 font-bold text-destructive">
                        <span
                          aria-hidden="true"
                          className="size-1.5 rounded-full bg-destructive"
                        />
                        <span>{isAr ? "نفد" : "Sold Out"}</span>
                      </span>
                    ) : null}
                    {dish.isArchived ? (
                      <span className="font-bold text-muted-foreground">
                        · {isAr ? "مؤرشف" : "Archived"}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  disabled={Boolean(dish.isArchived)}
                  variant={isSoldOut ? "destructive" : "ghost"}
                  onClick={() => toggleSoldOut(dish.id, dish.category)}
                  className={cn(
                    "h-8 rounded-full px-2.5 text-xs font-bold",
                    !isSoldOut &&
                      "bg-surface-tint text-foreground hover:bg-secondary",
                  )}
                >
                  {isSoldOut
                    ? isAr
                      ? "إتاحة"
                      : "Restore"
                    : isAr
                      ? "إيقاف الطبق"
                      : "Mark Sold Out"}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setEditingDish(dish);
                    setDrawerOpen(true);
                  }}
                  className="h-8 flex-1 rounded-full bg-surface-tint text-xs font-bold text-foreground hover:bg-secondary"
                >
                  {isAr ? "تعديل" : "Edit"}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    if (!dish.isArchived) {
                      setPendingArchiveDish(dish);
                      return;
                    }
                    void data.restoreDish(dish.id).then((ok) => {
                      toast.add({
                        type: ok ? "info" : "error",
                        title: ok
                          ? isAr
                            ? `تم استعادة ${dish.nameAr}`
                            : `Restored ${dish.nameEn}`
                          : isAr
                            ? `تعذر استعادة ${dish.nameAr}`
                            : `Could not restore ${dish.nameEn}`,
                      });
                    });
                  }}
                  className="h-8 rounded-full px-2.5 text-xs font-bold text-muted-foreground hover:bg-surface-tint hover:text-foreground"
                >
                  {dish.isArchived
                    ? isAr
                      ? "استعادة"
                      : "Restore"
                    : isAr
                      ? "أرشفة"
                      : "Archive"}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      )}

      <DishEditorDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        editingDish={editingDish}
        canUploadStorage={data.isRemoteBackend}
        onUploadImage={data.uploadDishImage}
        onSave={(editingId, payload, clearImg) =>
          editingId
            ? data.updateDish(editingId, payload, clearImg)
            : data.createDish(payload)
        }
      />

      {pendingArchiveDish ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => !open && setPendingArchiveDish(null)}
          tone="destructive"
          title={
            isAr
              ? `أرشفة الطبق "${pendingArchiveDish.nameAr}"؟`
              : `Archive "${pendingArchiveDish.nameEn}"?`
          }
          description={
            isAr
              ? "سيختفي هذا الطبق فوراً من المنيو المباشر للضيوف حتى تتم استعادته."
              : "This hides the dish from the live guest menu immediately until restored."
          }
          details={[
            {
              label: isAr ? "الطبق" : "Dish",
              value: `${pendingArchiveDish.nameEn} · ${pendingArchiveDish.nameAr}`,
            },
            {
              label: isAr ? "السعر والقسم" : "Price & station",
              value: `${formatEgp(pendingArchiveDish.pricePiasters, locale)} · ${formatStationLabel(pendingArchiveDish.station, isAr)}`,
            },
          ]}
          confirmLabel={isAr ? "تأكيد الأرشفة" : "Confirm Archive"}
          cancelLabel={isAr ? "إلغاء" : "Cancel"}
          busy={archiveBusy}
          onConfirm={async () => {
            setArchiveBusy(true);
            try {
              const ok = await data.archiveDish(pendingArchiveDish.id);
              const name = isAr
                ? pendingArchiveDish.nameAr
                : pendingArchiveDish.nameEn;
              setPendingArchiveDish(null);
              toast.add({
                type: ok ? "info" : "error",
                title: ok
                  ? isAr
                    ? `تم أرشفة ${name}`
                    : `Archived ${name}`
                  : isAr
                    ? `تعذر أرشفة ${name}`
                    : `Could not archive ${name}`,
              });
            } finally {
              setArchiveBusy(false);
            }
          }}
        />
      ) : null}
    </div>
  );
}
