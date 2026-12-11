/** Public /menu page with sticky category dock, search, dietary filters, and dish customizer. */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  isCartItemOwnedByCurrentDiner,
  useKraveStore,
  type SharedCartItem,
} from "@/app/store/store-context";
import { AppIcon, ShoppingBag01Icon } from "@/components/icons";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { toast } from "@/components/ui/toast";
import { useDishReviewSummariesMap } from "@/data/api";
import {
  MENU_CATEGORIES,
  type DishCategoryId,
  type MenuDish,
} from "@/data/catalog/menu-catalog";
import { formatDishCount } from "@/domain/formatters";
import { formatEgp } from "@/domain/money";
import { DishCustomizerDrawer } from "@/features/menu/DishCustomizerDrawer";
import { FloatingBagCapsule } from "@/features/menu/FloatingBagCapsule";
import {
  MenuCategoryDock,
  type MenuFilterState,
  type MenuSortId,
} from "@/features/menu/MenuCategoryDock";
import { MenuDishCard, type DishBagInfo } from "@/features/menu/MenuDishCard";
import { MenuLoadingSkeleton } from "@/features/menu/MenuLoadingSkeleton";
import type { MenuCursorVariant } from "@/features/menu/MenuDishCard";
import { TableCartSheet } from "@/features/menu/TableCartSheet";
import { useMenuScrollSpy } from "@/features/menu/use-menu-scroll-spy";
import { DishReviewsSheet } from "@/features/reviews/DishReviewsSheet";

interface MenuSearchParams {
  readonly category?: string;
  readonly dish?: string;
  readonly review?: string;
}

const VALID_CATEGORIES = new Set<string>([
  "all",
  ...MENU_CATEGORIES.map((c) => c.id),
]);

const CATEGORY_SECTION_META: Record<
  DishCategoryId,
  { readonly titleEn: string; readonly titleAr: string }
> = {
  "smash-burgers": { titleEn: "Smash Burgers", titleAr: "سماش برجر" },
  "stone-deck-pizza": { titleEn: "Pizza", titleAr: "بيتزا" },
  "charcoal-grill-bowls": {
    titleEn: "Charcoal Grill & Bowls",
    titleAr: "مشويات على الفحم وبولز",
  },
  "sides-sharing": {
    titleEn: "Sides & Sharing",
    titleAr: "بطاطس وصوصات وشيرينج",
  },
  "drinks-hot-pies": { titleEn: "Cold Drinks", titleAr: "مشروبات ساقعة" },
  "hot-drinks": {
    titleEn: "Hot Drinks & Coffee",
    titleAr: "مشروبات سخنة وقهوة",
  },
  desserts: { titleEn: "Desserts", titleAr: "حلويات" },
};

const EMPTY_FILTERS: MenuFilterState = {
  onlySignature: false,
  onlySpicy: false,
  onlyVeg: false,
  onlyGlutenFree: false,
  onlySaved: false,
};

function MenuPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { locale } = useAppAppearance();
  const reviewSummaries = useDishReviewSummariesMap();
  const {
    isHydratingMenu,
    menuDishes,
    session,
    account,
    cart,
    cartItemCount,
    soldOutIds,
    favoriteDishIds,
    addQuickDish,
    updateCartQty,
    removeCartLine,
  } = useKraveStore();
  const isAr = locale === "ar";
  const shouldReduceMotion = false;

  const initialCategory =
    search.category && VALID_CATEGORIES.has(search.category)
      ? search.category
      : "all";

  const [activeCategory, setActiveCategory] = useState<string>(initialCategory);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<MenuSortId>("recommended");
  const [, setCursorVariant] = useState<MenuCursorVariant>("none");
  const [filters, setFilters] = useState<MenuFilterState>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedDish, setSelectedDish] = useState<MenuDish | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dismissedDishParam, setDismissedDishParam] = useState<string | null>(
    null,
  );
  const [reviewDish, setReviewDish] = useState<MenuDish | null>(null);
  const [dismissedReviewParam, setDismissedReviewParam] = useState<
    string | null
  >(null);
  const [bagOpen, setBagOpen] = useState(false);

  const deepLinkedDish =
    search.dish && dismissedDishParam !== search.dish
      ? (menuDishes.find((d) => (d.slug === search.dish || d.id === search.dish) && !soldOutIds.includes(d.id)) ?? null)
      : null;
  const activeDish = selectedDish ?? deepLinkedDish;
  const effectiveDrawerOpen = selectedDish ? drawerOpen : Boolean(deepLinkedDish);

  const deepLinkedReviewDish =
    search.review && dismissedReviewParam !== search.review
      ? (menuDishes.find(
          (d) => d.slug === search.review || d.id === search.review,
        ) ?? null)
      : null;
  const activeReviewDish = reviewDish ?? deepLinkedReviewDish;

  const [soldOutShake, setSoldOutShake] = useState<{
    readonly dishId: string;
    readonly tick: number;
  } | null>(null);
  const soldOutToastAtRef = useRef<Record<string, number>>({});
  const stickyBarRef = useRef<HTMLDivElement | null>(null);
  const categoryRailRef = useRef<HTMLDivElement | null>(null);
  const categoryPillRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const bagByDishId = useMemo(() => {
    const map = new Map<string, DishBagInfo>();
    for (const line of cart) {
      const isMine = isCartItemOwnedByCurrentDiner(line, session, account);
      const prev = map.get(line.dishId);
      map.set(line.dishId, {
        totalQty: (prev?.totalQty ?? 0) + line.quantity,
        ownQty: (prev?.ownQty ?? 0) + (isMine ? line.quantity : 0),
        latestOwnLine: isMine ? line : prev?.latestOwnLine,
      });
    }
    return map;
  }, [account, cart, session]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredDishes = useMemo(
    () =>
      menuDishes.filter((dish) => {
        if (filters.onlySpicy && !dish.tags.includes("spicy")) { return false; }
        if (filters.onlyVeg && !dish.tags.includes("vegetarian")) { return false; }
        if (filters.onlyGlutenFree && !dish.tags.includes("gluten-free")) { return false; }
        if (filters.onlySignature && !dish.tags.includes("signature")) { return false; }
        if (filters.onlySaved && !favoriteDishIds.includes(dish.id)) { return false; }
        return (
          normalizedQuery.length === 0 ||
          dish.nameEn.toLowerCase().includes(normalizedQuery) ||
          dish.descEn.toLowerCase().includes(normalizedQuery) ||
          dish.nameAr.includes(normalizedQuery) ||
          dish.descAr.includes(normalizedQuery)
        );
      }),
    [favoriteDishIds, filters, menuDishes, normalizedQuery],
  );

  const activeFilterCount =
    Number(filters.onlySignature) +
    Number(filters.onlySpicy) +
    Number(filters.onlyVeg) +
    Number(filters.onlyGlutenFree) +
    Number(filters.onlySaved);

  const sortedFilteredDishes = useMemo(() => {
    const list = [...filteredDishes];
    if (sortBy === "price-asc") {
      return list.toSorted((a, b) => a.pricePiasters - b.pricePiasters);
    }
    if (sortBy === "price-desc") {
      return list.toSorted((a, b) => b.pricePiasters - a.pricePiasters);
    }
    return list;
  }, [filteredDishes, sortBy]);

  const groupedSections = useMemo(
    () =>
      MENU_CATEGORIES.map((cat) => ({
        cat,
        meta: CATEGORY_SECTION_META[cat.id],
        dishes: sortedFilteredDishes.filter((dish) => dish.category === cat.id),
      })).filter((section) => section.dishes.length > 0),
    [sortedFilteredDishes],
  );

  const triggerSoldOutFeedback = (dish: MenuDish) => {
    setSoldOutShake((prev) => ({
      dishId: dish.id,
      tick: (prev?.tick ?? 0) + 1,
    }));

    const now = Date.now();
    if (now - (soldOutToastAtRef.current[dish.id] ?? 0) < 1500) {
      return;
    }
    soldOutToastAtRef.current[dish.id] = now;

    const alternative = menuDishes.find(
      (d) =>
        d.category === dish.category &&
        d.id !== dish.id &&
        !soldOutIds.includes(d.id),
    );
    toast.add({
      type: "info",
      title: isAr
        ? `${dish.nameAr} غير متاح اليوم`
        : `${dish.nameEn} is sold out today`,
      description: alternative
        ? isAr
          ? `جرب ${alternative.nameAr} بداله.`
          : `Try ${alternative.nameEn} instead.`
        : undefined,
    });
  };

  const handleOpenDish = (dish: MenuDish) => {
    if (soldOutIds.includes(dish.id)) {
      triggerSoldOutFeedback(dish);
      return;
    }
    setSelectedDish(dish);
    setDrawerOpen(true);
  };

  const handleQuickAddDish = (dish: MenuDish) => {
    if (soldOutIds.includes(dish.id)) {
      triggerSoldOutFeedback(dish);
      return;
    }
    addQuickDish(dish.id);
    toast.add({
      type: "success",
      title: isAr ? `تمت إضافة ${dish.nameAr}` : `Added ${dish.nameEn}`,
      description: formatEgp(dish.pricePiasters, locale),
    });
  };

  const handleIncrementDish = (line: SharedCartItem) => {
    updateCartQty(line.lineId, 1);
  };

  const handleDecrementDish = (line: SharedCartItem) => {
    if (line.quantity <= 1) {
      removeCartLine(line.lineId);
    } else {
      updateCartQty(line.lineId, -1);
    }
  };

  useEffect(() => {
    const node = stickyBarRef.current;
    if (!node) {
      return;
    }
    const syncDockHeight = () => {
      const h = Math.ceil(node.getBoundingClientRect().height);
      document.documentElement.style.setProperty(
        "--menu-dock-offset",
        h > 0 ? `${h + 8}px` : "0px",
      );
    };
    syncDockHeight();
    if (typeof ResizeObserver === "undefined") {
      return () => {
        document.documentElement.style.removeProperty("--menu-dock-offset");
      };
    }
    const observer = new ResizeObserver(syncDockHeight);
    observer.observe(node);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--menu-dock-offset");
    };
  }, []);

  const groupedSectionIds = useMemo(
    () => groupedSections.map((section) => section.cat.id),
    [groupedSections],
  );

  const { scrollToCategorySection } = useMenuScrollSpy({
    activeCategory,
    setActiveCategory,
    sectionIds: groupedSectionIds,
    isHydratingMenu,
    stickyBarRef,
    categoryRailRef,
    categoryPillRefs,
    sectionRefs,
    shouldReduceMotion,
  });

  const lastNavigatedCategoryRef = useRef<string | null>(null);

  useEffect(() => {
    const requested =
      search.category && VALID_CATEGORIES.has(search.category)
        ? search.category
        : "all";
    if (lastNavigatedCategoryRef.current === requested) {
      lastNavigatedCategoryRef.current = null;
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      setActiveCategory(requested);
      if (requested !== "all" && !isHydratingMenu) {
        scrollToCategorySection(requested);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isHydratingMenu, scrollToCategorySection, search.category]);

  const handleCategoryChange = (nextCategory: string) => {
    lastNavigatedCategoryRef.current = nextCategory;
    setActiveCategory(nextCategory);
    scrollToCategorySection(nextCategory);

    void navigate({
      search: (prev) => ({
        ...prev,
        category: nextCategory === "all" ? undefined : nextCategory,
      }),
      replace: true,
      resetScroll: false,
    });
  };

  const sectionStartIndices = groupedSections.reduce<Array<number>>(
    (acc, _section, idx) => {
      acc.push(
        idx === 0
          ? 0
          : (acc[idx - 1] ?? 0) + (groupedSections[idx - 1]?.dishes.length ?? 0),
      );
      return acc;
    },
    [],
  );

  const categoryPills = [
    {
      id: "all",
      label: isAr
        ? menuDishes.length > 0
          ? `الكل (${menuDishes.length})`
          : "الكل"
        : menuDishes.length > 0
          ? `All (${menuDishes.length})`
          : "All",
    },
    ...MENU_CATEGORIES.map((cat) => ({
      id: cat.id,
      label: isAr ? cat.shortAr : cat.shortEn,
    })),
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 pt-8 pb-28 sm:px-6 sm:pt-12">
      

      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-3xl font-bold tracking-[-0.03em] sm:text-5xl">
            {isAr ? "المنيو" : "Menu"}
          </h1>
          {session.isJoined ? (
            <span className="text-sm font-normal text-muted-foreground tabular-price">
              {isAr ? `ترابيزة ${session.tableNumber}` : `Table ${session.tableNumber}`}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => setBagOpen(true)}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-bold text-foreground transition-colors duration-150 hover:bg-secondary/80 active:scale-[0.98]"
        >
          <AppIcon icon={ShoppingBag01Icon} size={16} />
          <span>{isAr ? "سلة الطلبات" : "Order Bag"}</span>
          {cartItemCount > 0 ? (
            <span className="text-primary-ink tabular-price">
              ({cartItemCount})
            </span>
          ) : null}
        </button>
      </div>

      <MenuCategoryDock
        isAr={isAr}
        stickyBarRef={stickyBarRef}
        categoryRailRef={categoryRailRef}
        categoryPillRefs={categoryPillRefs}
        categoryPills={categoryPills}
        activeCategory={activeCategory}
        onCategoryChange={handleCategoryChange}
        query={query}
        onQueryChange={setQuery}
        onSelectDish={handleOpenDish}
        filtersOpen={filtersOpen}
        onFiltersOpenChange={setFiltersOpen}
        filters={filters}
        activeFilterCount={activeFilterCount}
        favoriteCount={favoriteDishIds.length}
        onToggleFilter={(key, next) =>
          setFilters((prev) => ({ ...prev, [key]: next }))
        }
        onClearFilters={() => setFilters(EMPTY_FILTERS)}
        sortBy={sortBy}
        onSortChange={setSortBy}
      />

      {isHydratingMenu ? (
        <MenuLoadingSkeleton isAr={isAr} />
      ) : groupedSections.length === 0 ? (
        <Empty className="rounded-[28px] bg-card py-14 shadow-card">
          <EmptyHeader>
            <EmptyMedia>
              <EmptySpotIcon variant="search" />
            </EmptyMedia>
            <EmptyTitle>
              {menuDishes.length === 0
                ? isAr ? "المنيو قيد التحديث حاليا" : "Menu is being updated"
                : isAr ? "مفيش أطباق بالبحث ده" : "No matching dishes"}
            </EmptyTitle>
            <EmptyDescription>
              {menuDishes.length === 0
                ? isAr
                  ? "المطبخ يحدّث قائمة اليوم حاليا. جرب التحديث بعد لحظات."
                  : "Our kitchen is updating today's live menu. Check back in a moment."
                : isAr
                  ? "امسح الفلاتر أو اختار قسم تاني من المنيو."
                  : "Clear your active filters or switch to another category."}
            </EmptyDescription>
          </EmptyHeader>
          {menuDishes.length > 0 ? (
            <EmptyContent>
              <Button
                type="button"
                variant="default"
                size="sm"
                className="rounded-full font-bold"
                onClick={() => {
                  handleCategoryChange("all");
                  setQuery("");
                  setFilters(EMPTY_FILTERS);
                }}
              >
                {isAr
                  ? `عرض كل الـ ${menuDishes.length} طبق`
                  : `Show all ${menuDishes.length} dishes`}
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <div className="flex flex-col gap-12 sm:gap-14">
          {groupedSections.map(({ cat, meta, dishes }, sectionIdx) => (
            <section
              key={cat.id}
              ref={(node) => {
                sectionRefs.current[cat.id] = node;
              }}
              id={`menu-section-${cat.id}`}
              data-menu-category={cat.id}
              aria-labelledby={`menu-section-heading-${cat.id}`}
              className="flex scroll-mt-[calc(var(--nav-bar-offset,4.25rem)+var(--menu-dock-offset,7rem)+0.75rem)] flex-col gap-5"
            >
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2
                  id={`menu-section-heading-${cat.id}`}
                  className="text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl"
                >
                  {isAr ? meta.titleAr : meta.titleEn}
                </h2>
                <span className="text-sm font-normal text-muted-foreground tabular-price">
                  {formatDishCount(dishes.length, isAr)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
                {dishes.map((dish, dishIdx) => (
                  <MenuDishCard
                    key={dish.id}
                    dish={dish}
                    locale={locale}
                    isAr={isAr}
                    isSoldOut={soldOutIds.includes(dish.id)}
                    priority={(sectionStartIndices[sectionIdx] ?? 0) + dishIdx < 4}
                    shouldReduceMotion={shouldReduceMotion}
                    shakeTick={
                      soldOutShake?.dishId === dish.id ? soldOutShake.tick : 0
                    }
                                bagInfo={bagByDishId.get(dish.id)}
                    reviewSummary={reviewSummaries.get(dish.id)}
                    onOpenDish={handleOpenDish}
                    onOpenReviews={setReviewDish}
                    onQuickAddDish={handleQuickAddDish}
                    onIncrementDish={handleIncrementDish}
                    onDecrementDish={handleDecrementDish}
                    onCursorChange={setCursorVariant}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <FloatingBagCapsule onOpen={() => setBagOpen(true)} />

      <DishCustomizerDrawer
        dish={activeDish}
        open={effectiveDrawerOpen}
        onOpenChange={(nextOpen) => {
          setDrawerOpen(nextOpen);
          if (!nextOpen) {
            setSelectedDish(null);
            if (search.dish) {
              setDismissedDishParam(search.dish);
              void navigate({
                search: (prev) => ({ ...prev, dish: undefined }),
                replace: true,
              });
            }
          }
        }}
      />

      <DishReviewsSheet
        dish={activeReviewDish}
        open={activeReviewDish !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setReviewDish(null);
            if (search.review) {
              setDismissedReviewParam(search.review);
              void navigate({
                search: (prev) => ({ ...prev, review: undefined }),
                replace: true,
              });
            }
          }
        }}
        locale={locale}
      />

      <TableCartSheet open={bagOpen} onOpenChange={setBagOpen} />
    </div>
  );
}

interface RawMenuSearchInput {
  readonly category?: unknown;
  readonly dish?: unknown;
  readonly review?: unknown;
}

export const Route = createFileRoute("/menu")({
  validateSearch: (raw: RawMenuSearchInput): MenuSearchParams => ({
    category: typeof raw.category === "string" ? raw.category : undefined,
    dish: typeof raw.dish === "string" ? raw.dish : undefined,
    review: typeof raw.review === "string" ? raw.review : undefined,
  }),
  component: MenuPage,
});
