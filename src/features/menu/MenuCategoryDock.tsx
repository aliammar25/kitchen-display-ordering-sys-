/** Sticky category navigation bar with active scroll-spy pill and dietary filter toggles. */
import {
  AppIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  FavouriteIcon,
  FilterHorizontalIcon,
  FireIcon,
  Leaf01Icon,
  SparklesIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { MenuExpandingSearch } from "@/features/menu/MenuExpandingSearch";
import { cn } from "@/lib/utils";

export type MenuSortId = "recommended" | "price-asc" | "price-desc";

export interface MenuCategoryPill {
  readonly id: string;
  readonly label: string;
}

export interface MenuFilterState {
  readonly onlySignature: boolean;
  readonly onlySpicy: boolean;
  readonly onlyVeg: boolean;
  readonly onlyGlutenFree: boolean;
  readonly onlySaved: boolean;
}

interface MenuCategoryDockProps {
  readonly isAr: boolean;
  readonly stickyBarRef: React.RefObject<HTMLDivElement | null>;
  readonly categoryRailRef: React.RefObject<HTMLDivElement | null>;
  readonly categoryPillRefs: React.RefObject<
    Record<string, HTMLButtonElement | null>
  >;
  readonly categoryPills: ReadonlyArray<MenuCategoryPill>;
  readonly activeCategory: string;
  readonly onCategoryChange: (nextCategory: string) => void;
  readonly query: string;
  readonly onQueryChange: (nextQuery: string) => void;
  readonly onSelectDish: (dish: MenuDish) => void;
  readonly filtersOpen: boolean;
  readonly onFiltersOpenChange: (open: boolean) => void;
  readonly filters: MenuFilterState;
  readonly activeFilterCount: number;
  readonly favoriteCount: number;
  readonly onToggleFilter: (key: keyof MenuFilterState, next: boolean) => void;
  readonly onClearFilters: () => void;
  readonly sortBy: MenuSortId;
  readonly onSortChange: (next: MenuSortId) => void;
}

export function MenuCategoryDock({
  isAr,
  stickyBarRef,
  categoryRailRef,
  categoryPillRefs,
  categoryPills,
  activeCategory,
  onCategoryChange,
  query,
  onQueryChange,
  onSelectDish,
  filtersOpen,
  onFiltersOpenChange,
  filters,
  activeFilterCount,
  favoriteCount,
  onToggleFilter,
  onClearFilters,
  sortBy,
  onSortChange,
}: MenuCategoryDockProps) {
  return (
    <>
      <div
        ref={stickyBarRef}
        className="sticky top-[var(--nav-bar-offset,calc(4.25rem+env(safe-area-inset-top,0px)))] z-30 -mx-1 transition-[top] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:mx-0"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-3 -top-3 -z-10 h-10 bg-gradient-to-b from-background/95 via-background/70 to-transparent"
        />
        <div className="rounded-[24px] bg-glass p-2 shadow-glass backdrop-blur-xl lg:rounded-full lg:px-2.5 lg:py-1.5">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          {/* Category Rail, hidden native scrollbar + smooth glass-safe mask fade */}
          <div className="relative min-w-0 flex-1">
            <div
              ref={categoryRailRef}
              className="overflow-x-auto overscroll-x-contain pe-9 [mask-image:linear-gradient(to_right,black_calc(100%-2.25rem),transparent)] [scrollbar-width:none] [-ms-overflow-style:none] rtl:[mask-image:linear-gradient(to_left,black_calc(100%-2.25rem),transparent)] [&::-webkit-scrollbar]:hidden lg:overflow-visible lg:pe-0 lg:[mask-image:none]"
            >
              <div
                role="group"
                aria-label={isAr ? "تصنيف الأطباق" : "Dish categories"}
                className="flex w-max flex-nowrap items-center gap-1 lg:w-auto lg:flex-wrap"
              >
                {categoryPills.map((pill) => {
                  const isActive = activeCategory === pill.id;
                  return (
                    <button
                      key={pill.id}
                      ref={(node) => {
                        categoryPillRefs.current[pill.id] = node;
                      }}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => onCategoryChange(pill.id)}
                      className={cn(
                        "relative inline-flex h-8 shrink-0 items-center justify-center rounded-full px-3 text-xs font-bold whitespace-nowrap transition-[color,background-color,scale] duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 active:scale-[0.97] motion-reduce:active:scale-100 sm:h-8.5 sm:px-3.5 sm:text-[13px]",
                        isActive
                          ? "text-background"
                          : "text-muted-foreground hover:bg-secondary/80 hover:text-foreground",
                      )}
                    >
                      {isActive ? (
                        <span
                          
                          style={{ borderRadius: 9999 }}
                          
                          className="absolute inset-0 rounded-full bg-foreground shadow-xs"
                        />
                      ) : null}
                      <span className="relative z-10">{pill.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Harmonized Borderless Search + Filter + Sort Utility Strip (Structure via Spacing, Zero Dividers) */}
          <div className="flex flex-nowrap items-center gap-2 lg:shrink-0">
            <MenuExpandingSearch
              query={query}
              onQueryChange={onQueryChange}
              onSelectDish={onSelectDish}
            />

            <Popover open={filtersOpen} onOpenChange={onFiltersOpenChange}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant={activeFilterCount > 0 ? "default" : "ghost"}
                    size="sm"
                    aria-label={isAr ? "فلاتر المنيو" : "Menu filters"}
                    className={cn(
                      "relative h-9 shrink-0 rounded-full px-2.5 text-xs font-bold shadow-none sm:px-3",
                      activeFilterCount === 0 &&
                        "bg-secondary/75 text-foreground hover:bg-secondary dark:bg-white/[0.06]",
                    )}
                  />
                }
              >
                <AppIcon icon={FilterHorizontalIcon} size={15} />
                <span className="hidden sm:inline">
                  {isAr ? "فلاتر" : "Filters"}
                </span>
                {activeFilterCount > 0 ? (
                  <span className="tabular-price">({activeFilterCount})</span>
                ) : null}
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-[min(18rem,calc(100vw-2rem))] rounded-[24px] bg-card p-4 shadow-xl"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">
                    {isAr ? "تصفية المنيو" : "Filter Menu"}
                  </span>
                  {activeFilterCount > 0 ? (
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="text-xs font-bold text-primary-ink hover:underline"
                    >
                      {isAr ? "مسح الكل" : "Clear all"}
                    </button>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Toggle
                    variant="outline"
                    size="sm"
                    pressed={filters.onlySignature}
                    onPressedChange={(v) => onToggleFilter("onlySignature", v)}
                  >
                    <AppIcon icon={SparklesIcon} size={13} />
                    <span>{isAr ? "الأكثر طلبا" : "Bestsellers"}</span>
                  </Toggle>
                  <Toggle
                    variant="outline"
                    size="sm"
                    pressed={filters.onlySpicy}
                    onPressedChange={(v) => onToggleFilter("onlySpicy", v)}
                  >
                    <AppIcon icon={FireIcon} size={13} />
                    <span>{isAr ? "سبايسي" : "Spicy"}</span>
                  </Toggle>
                  <Toggle
                    variant="outline"
                    size="sm"
                    pressed={filters.onlyVeg}
                    onPressedChange={(v) => onToggleFilter("onlyVeg", v)}
                  >
                    <AppIcon icon={Leaf01Icon} size={13} />
                    <span>{isAr ? "نباتي" : "Vegetarian"}</span>
                  </Toggle>
                  <Toggle
                    variant="outline"
                    size="sm"
                    pressed={filters.onlyGlutenFree}
                    onPressedChange={(v) => onToggleFilter("onlyGlutenFree", v)}
                  >
                    <AppIcon icon={CheckmarkCircle02Icon} size={13} />
                    <span>{isAr ? "خالي جلوتين" : "Gluten-Free"}</span>
                  </Toggle>
                  <Toggle
                    variant="outline"
                    size="sm"
                    pressed={filters.onlySaved}
                    onPressedChange={(v) => onToggleFilter("onlySaved", v)}
                  >
                    <AppIcon icon={FavouriteIcon} size={13} />
                    <span>
                      {isAr
                        ? `المفضلة (${favoriteCount})`
                        : `Saved (${favoriteCount})`}
                    </span>
                  </Toggle>
                </div>
              </PopoverContent>
            </Popover>

            <Select
              value={sortBy}
              onValueChange={(value) => {
                if (
                  value === "recommended" ||
                  value === "price-asc" ||
                  value === "price-desc"
                ) {
                  onSortChange(value);
                }
              }}
            >
              <SelectTrigger
                aria-label={isAr ? "ترتيب الأطباق" : "Sort dishes"}
                className="h-9 w-auto shrink-0 rounded-full border-transparent bg-secondary/75 px-2.5 text-xs font-bold shadow-none hover:bg-secondary data-[size=default]:h-9 sm:min-w-[126px] sm:px-3 dark:bg-white/[0.06]"
              >
                <SelectValue>
                  {sortBy === "price-asc"
                    ? isAr
                      ? "السعر: الأقل"
                      : "Price: Low–High"
                    : sortBy === "price-desc"
                      ? isAr
                        ? "السعر: الأعلى"
                        : "Price: High–Low"
                      : isAr
                        ? "الموصى به"
                        : "Recommended"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="recommended">
                  {isAr ? "الموصى به" : "Recommended"}
                </SelectItem>
                <SelectItem value="price-asc">
                  {isAr ? "السعر: من الأقل للأعلى" : "Price: Low to High"}
                </SelectItem>
                <SelectItem value="price-desc">
                  {isAr ? "السعر: من الأعلى للأقل" : "Price: High to Low"}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        </div>
      </div>

      {/* Active Filter Controls rendered outside the sticky dock so toggling filters never changes sticky bar height */}
      {activeFilterCount > 0 ? (
        <div className="-mt-3 flex flex-wrap items-center gap-2 px-1">
            {filters.onlySignature ? (
              <button
                type="button"
                onClick={() => onToggleFilter("onlySignature", false)}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground transition-colors hover:bg-secondary/80"
              >
                <span>{isAr ? "الأكثر طلبا" : "Bestsellers"}</span>
                <AppIcon icon={Cancel01Icon} size={11} />
              </button>
            ) : null}
            {filters.onlySpicy ? (
              <button
                type="button"
                onClick={() => onToggleFilter("onlySpicy", false)}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground transition-colors hover:bg-secondary/80"
              >
                <span>{isAr ? "سبايسي" : "Spicy"}</span>
                <AppIcon icon={Cancel01Icon} size={11} />
              </button>
            ) : null}
            {filters.onlyVeg ? (
              <button
                type="button"
                onClick={() => onToggleFilter("onlyVeg", false)}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground transition-colors hover:bg-secondary/80"
              >
                <span>{isAr ? "نباتي" : "Vegetarian"}</span>
                <AppIcon icon={Cancel01Icon} size={11} />
              </button>
            ) : null}
            {filters.onlyGlutenFree ? (
              <button
                type="button"
                onClick={() => onToggleFilter("onlyGlutenFree", false)}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground transition-colors hover:bg-secondary/80"
              >
                <span>{isAr ? "خالي جلوتين" : "Gluten-Free"}</span>
                <AppIcon icon={Cancel01Icon} size={11} />
              </button>
            ) : null}
            {filters.onlySaved ? (
              <button
                type="button"
                onClick={() => onToggleFilter("onlySaved", false)}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground transition-colors hover:bg-secondary/80"
              >
                <span>{isAr ? "المفضلة" : "Saved"}</span>
                <AppIcon icon={Cancel01Icon} size={11} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClearFilters}
              className="ms-1 text-xs font-bold text-primary-ink hover:underline"
            >
              {isAr ? "مسح الكل" : "Clear all"}
            </button>
        </div>
      ) : null}
    </>
  );
}
