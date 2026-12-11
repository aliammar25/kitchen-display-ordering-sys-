/** Homepage open-fire kitchen stations showcase (grill, stone oven, charcoal, bar). */
import { Link } from "@tanstack/react-router";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { AppIcon, ArrowRight02Icon } from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import { SpotlightCard } from "@/components/shared/SpotlightCard";
import type { DishCategoryId } from "@/data/catalog/menu-catalog";
import { cn } from "@/lib/utils";

interface CraftStation {
  readonly id: string;
  readonly categoryQuery: DishCategoryId;
  readonly titleEn: string;
  readonly titleAr: string;
  readonly detailEn: string;
  readonly detailAr: string;
  readonly image: string;
  readonly tagEn: string;
  readonly tagAr: string;
  readonly live?: boolean;
}

export const CRAFT_STATIONS: ReadonlyArray<CraftStation> = [
  {
    id: "smash",
    categoryQuery: "smash-burgers",
    titleEn: "Smash Burgers",
    titleAr: "سماش برجر",
    detailEn:
      "Fresh ground local beef pressed to order on cast iron for caramelized lace edges.",
    detailAr:
      "لحم بلدي فريش مضغوط بالطلب على الحديد الزهر لحواف مقرمشة وطعم غني.",
    image: "/images/dish-truffle-swiss.jpg",
    tagEn: "Pressed Fresh",
    tagAr: "مضغوط طازج",
  },
  {
    id: "deck",
    categoryQuery: "stone-deck-pizza",
    titleEn: "Artisan Pizza",
    titleAr: "بيتزا",
    detailEn:
      "48-hour cold-fermented sourdough baked crisp with fresh mozzarella and basil.",
    detailAr:
      "عجينة متخمرة 48 ساعة ومخبوزة طازة مع موتزاريلا فريش وريحان.",
    image: "/images/dish-margherita-pizza.jpg",
    tagEn: "48h Sourdough",
    tagAr: "عجينة 48 ساعة",
  },
  {
    id: "charcoal",
    categoryQuery: "charcoal-grill-bowls",
    titleEn: "Charcoal Grill",
    titleAr: "مشويات على الفحم",
    detailEn:
      "Hand-minced kofta and herb tawook finished over live charcoal embers right when your table fires.",
    detailAr:
      "كفتة بلدي وشيش طاووق مشوي على الفحم مع رز زعفران وطحينة.",
    image: "/images/dish-shish-tawook.jpg",
    tagEn: "Live Charcoal",
    tagAr: "على الفحم",
    live: true,
  },
];

export function CraftStationsSection() {
  const { locale } = useAppAppearance();
  const { menuDishes } = useKraveStore();
  const isAr = locale === "ar";

  return (
    <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 sm:mb-10">
        <div className="flex flex-col gap-1.5">
          <h2 className="text-2xl font-bold tracking-[-0.03em] text-balance sm:text-4xl">
            {isAr ? "من مطبخنا مباشرة." : "Straight from our kitchen."}
          </h2>
          <p className="max-w-xl text-sm text-muted-foreground sm:text-base">
            {isAr
              ? "سماش برجر على الجريل، بيتزا في الفرن، ومشويات على الفحم."
              : "Smash burgers, oven-baked pizza, and charcoal grill, cooked fresh to order."}
          </p>
        </div>
        <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
          <Link
            to="/menu"
            className="group inline-flex items-center gap-1.5 text-sm font-bold text-primary-ink transition-colors hover:text-primary"
          >
            <span>
              {isAr
                ? menuDishes.length > 0
                  ? `عرض كل الأطباق (${menuDishes.length})`
                  : "عرض كل الأطباق"
                : menuDishes.length > 0
                  ? `See all ${menuDishes.length} dishes`
                  : "See all dishes"}
            </span>
            <AppIcon icon={ArrowRight02Icon} size={15} mirrorInRtl />
          </Link>
          <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground sm:hidden">
            <span>{isAr ? "اسحب للتصفح" : "Swipe"}</span>
            <AppIcon icon={ArrowRight02Icon} size={12} mirrorInRtl />
          </span>
        </div>
      </div>

      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-8 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
        {CRAFT_STATIONS.map((station, idx) => (
          <div
            key={station.id}
            className={cn(
              "w-[78vw] max-w-[320px] shrink-0 snap-start sm:w-auto sm:max-w-none",
              idx === 2 && "sm:col-span-2 lg:col-span-1",
            )}
          >
            <Link
              to="/menu"
              search={{ category: station.categoryQuery }}
              className="group block h-full"
            >
              <SpotlightCard
                className={cn(
                  "flex h-full flex-col gap-4",
                  idx === 2 &&
                    "sm:flex-row sm:items-center sm:gap-6 lg:flex-col lg:items-stretch lg:gap-4",
                )}
              >
                <div
                  className={cn(
                    "relative overflow-hidden rounded-[24px] bg-surface-tint",
                    idx === 2 && "sm:w-1/2 sm:shrink-0 lg:w-full",
                  )}
                >
                  <DishImage
                    src={station.image}
                    alt={isAr ? station.titleAr : station.titleEn}
                    loading="lazy"
                    outlined={false}
                    className="aspect-[4/3] w-full rounded-[24px]"
                  />
                  <span className="absolute start-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-background/85 py-1 pe-2.5 ps-2 text-[11px] font-bold text-foreground shadow-xs backdrop-blur-md">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        station.live ? "bg-status-ready" : "bg-primary",
                      )}
                    />
                    {isAr ? station.tagAr : station.tagEn}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-1 px-0.5">
                  <h3 className="text-lg font-bold tracking-tight text-foreground transition-colors group-hover:text-primary-ink">
                    {isAr ? station.titleAr : station.titleEn}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {isAr ? station.detailAr : station.detailEn}
                  </p>
                </div>
              </SpotlightCard>
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
