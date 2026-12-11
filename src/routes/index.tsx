/** Public Homepage (`/`). */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  Add01Icon,
  AppIcon,
  ArrowRight02Icon,
  Calendar03Icon,
  QrCode01Icon,
} from "@/components/icons";
import { buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";
import { getCairoServiceStatus } from "@/domain/service-hours";
import { DishImage } from "@/components/shared/DishImage";
import { CraftStationsSection } from "@/features/home/CraftStationsSection";
import { FlameLinkFlowRail } from "@/features/home/FlameLinkFlowRail";
import { HomeFaqSection } from "@/features/home/HomeFaqSection";
import { MaadiDeliveryBannerSection } from "@/features/home/MaadiDeliveryBannerSection";
import { ReserveTableSection } from "@/features/reservations/ReserveTableSection";
import { LiveGuestRibbon } from "@/features/home/LiveGuestRibbon";
import { DishCustomizerDrawer } from "@/features/menu/DishCustomizerDrawer";
import { FloatingBagCapsule } from "@/features/menu/FloatingBagCapsule";
import { TableCartSheet } from "@/features/menu/TableCartSheet";
import { DishReviewsSheet } from "@/features/reviews/DishReviewsSheet";
import { cn } from "@/lib/utils";

const QUICK_ORDER_DISHES: ReadonlyArray<{
  readonly dishId: string;
  readonly labelEn: string;
  readonly labelAr: string;
}> = [
  {
    dishId: "double-smash-burger",
    labelEn: "Double Smash",
    labelAr: "دبل سماش",
  },
  {
    dishId: "hot-honey-pepperoni-pizza",
    labelEn: "Hot Honey Pizza",
    labelAr: "بيبروني بالعسل",
  },
];

const HERO_STEPS: ReadonlyArray<{
  readonly n: string;
  readonly en: string;
  readonly ar: string;
}> = [
  { n: "01", en: "Scan or pick table", ar: "امسح الكود أو اختر ترابيزة" },
  { n: "02", en: "Customize dishes", ar: "خصص طلبك" },
  { n: "03", en: "Split & pay", ar: "قسّم وادفع فورا" },
];

function HomePage() {
  const { locale } = useAppAppearance();
  const { menuDishes, soldOutIds } = useKraveStore();
  const isAr = locale === "ar";
  const isRoomOpen = getCairoServiceStatus().isOpenForNewTables;

  const [selectedDish, setSelectedDish] = useState<MenuDish | null>(null);
  const [reviewDish, setReviewDish] = useState<MenuDish | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [heroImgLoaded, setHeroImgLoaded] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const heroImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = heroImgRef.current;
    if (!img) {
      return;
    }
    if (img.complete) {
      if (img.naturalWidth > 0) {
        setHeroImgLoaded(true);
      } else {
        setHeroImgFailed(true);
      }
    }
  }, []);

  const quickOrderItems = useMemo(
    () =>
      QUICK_ORDER_DISHES.flatMap((spec) => {
        const dish = menuDishes.find((entry) => entry.id === spec.dishId);
        if (!dish) {
          return [];
        }
        return [
          {
            id: dish.id,
            image: dish.image,
            labelAr: spec.labelAr,
            labelEn: spec.labelEn,
            price: dish.pricePiasters,
            soldOut: soldOutIds.includes(dish.id),
          },
        ];
      }),
    [menuDishes, soldOutIds],
  );
  const hasAvailableQuickOrder = quickOrderItems.some((item) => !item.soldOut);

  const handleOpenDishById = (dishId: string) => {
    const dish = menuDishes.find((d) => d.id === dishId);
    if (!dish) {
      return;
    }
    if (soldOutIds.includes(dish.id)) {
      toast.add({
        type: "info",
        title: isAr
          ? `${dish.nameAr} غير متاح حالياً`
          : `${dish.nameEn} is currently sold out`,
        description: isAr
          ? "يمكنك اختيار طبق آخر متاح من المنيو."
          : "Pick another available plate from the menu.",
      });
      return;
    }
    setSelectedDish(dish);
  };

  const handleOpenReviewsById = (dishId: string) => {
    const dish = menuDishes.find((d) => d.id === dishId);
    if (dish) {
      setReviewDish(dish);
    }
  };

  return (
    <div id="top" className="bg-background text-foreground">
      <section className="relative -mt-[calc(4.25rem+env(safe-area-inset-top,0px))] flex min-h-[560px] flex-col overflow-hidden bg-[#161210] pt-24 pb-14 sm:min-h-[640px] sm:pt-28 sm:pb-20 md:pb-24 lg:min-h-[min(88svh,820px)] lg:pt-24 lg:pb-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(85%_70%_at_72%_24%,rgba(217,91,38,0.22),transparent_68%),linear-gradient(160deg,#1c1613_0%,#120f0d_100%)]"
        />

        {!heroImgFailed ? (
          <picture aria-hidden="true" className="pointer-events-none absolute inset-0 size-full">
            <source
              media="(max-width: 767px)"
              type="image/webp"
              srcSet="/images/hero-hearth-table-mobile.webp"
            />
            <source
              media="(max-width: 767px)"
              type="image/jpeg"
              srcSet="/images/hero-hearth-table-mobile.jpg"
            />
            <img
              ref={heroImgRef}
              src="/images/hero-hearth-table.jpg"
              alt=""
              loading="eager"
              decoding="async"
              fetchPriority="high"
              onLoad={() => setHeroImgLoaded(true)}
              onError={() => setHeroImgFailed(true)}
              className={cn(
                "pointer-events-none absolute inset-0 size-full scale-[1.02] object-cover object-center transition-opacity duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]",
                heroImgLoaded ? "opacity-100" : "opacity-0",
              )}
            />
          </picture>
        ) : null}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 from-[#120f0d]/86 via-[#120f0d]/58 to-transparent ltr:bg-gradient-to-r rtl:bg-gradient-to-l"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#120f0d]/65 via-[#120f0d]/22 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-[#120f0d]/82 via-[#120f0d]/28 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-[linear-gradient(to_top,var(--background)_0%,color-mix(in_oklch,var(--background)_74%,transparent)_28%,color-mix(in_oklch,var(--background)_32%,transparent)_58%,color-mix(in_oklch,var(--background)_8%,transparent)_82%,transparent_100%)]"
        />

        <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-end gap-8 px-4 sm:px-6">
          <div className="flex flex-col items-start gap-6 sm:gap-7">
            <div className="flex max-w-xl flex-col items-start text-start">
              <p className="mb-3 inline-flex items-center gap-2 text-xs font-bold text-white/92 drop-shadow-[0_1px_8px_rgba(0,0,0,0.45)] sm:mb-4">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 rounded-full",
                    isRoomOpen ? "bg-status-ready" : "bg-hero-accent",
                  )}
                />
                <span>
                  {isRoomOpen
                    ? isAr
                      ? "مفتوح الآن · يوميا 12 ظهرا – 1 صباحا"
                      : "Open now · Daily 12 PM – 1 AM"
                    : isAr
                      ? "نفتح يوميا 12 ظهرا – 1 صباحا"
                      : "Open daily · 12 PM – 1 AM"}
                </span>
              </p>

              <h1 className="text-[2.6rem] font-extrabold leading-[1.08] tracking-[-0.035em] text-balance text-white [text-shadow:0_2px_14px_rgba(0,0,0,0.45)] sm:text-6xl lg:text-[4.25rem] lg:leading-[1.05] rtl:leading-[1.32] rtl:sm:leading-[1.3] rtl:tracking-normal">
                {isAr ? (
                  <>
                    لمّة الترابيزة.{" "}
                    <span className="text-hero-accent">بلا مجهود.</span>
                  </>
                ) : (
                  <>
                    Dining together.{" "}
                    <span className="text-hero-accent">Made effortless.</span>
                  </>
                )}
              </h1>

              <p className="mt-3.5 max-w-md text-[15px] leading-relaxed text-pretty text-white/92 drop-shadow-[0_1px_10px_rgba(0,0,0,0.45)] sm:mt-4 sm:text-[17px]">
                {isAr
                  ? "افتحوا ترابيزتكم سوا، خصص كل طبق براحتك، ابعت للمطبخ، وقسّم الحساب في ثواني، بدون تسجيل حساب."
                  : "Order from your table, customize every plate, and split the check in seconds, no account needed."}
              </p>
            </div>

            <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-5">
              <Link
                to="/menu"
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "h-12 w-full justify-center rounded-full px-6 text-sm font-bold shadow-lg transition-transform duration-150 active:scale-[0.97] sm:w-auto",
                )}
              >
                <span>{isAr ? "تصفح المنيو" : "Explore Menu"}</span>
                <AppIcon
                  icon={ArrowRight02Icon}
                  data-icon="inline-end"
                  mirrorInRtl
                />
              </Link>
              <div className="flex items-center gap-2.5 sm:contents">
                <Link
                  to="/table"
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#120f0d]/55 px-4 text-sm font-bold text-white backdrop-blur-md drop-shadow-[0_1px_8px_rgba(0,0,0,0.45)] outline-none transition-[background-color,transform] duration-150 hover:bg-[#120f0d]/72 focus-visible:ring-3 focus-visible:ring-white/60 active:scale-[0.98] sm:flex-none sm:justify-start sm:bg-[#120f0d]/55 sm:px-5 sm:hover:bg-[#120f0d]/72"
                >
                  <AppIcon icon={QrCode01Icon} size={16} />
                  <span>{isAr ? "انضم لترابيزة" : "Join a Table"}</span>
                </Link>
                <a
                  href="#reserve"
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#120f0d]/55 px-4 text-sm font-bold text-white backdrop-blur-md drop-shadow-[0_1px_8px_rgba(0,0,0,0.45)] outline-none transition-[background-color,transform] duration-150 hover:bg-[#120f0d]/72 focus-visible:ring-3 focus-visible:ring-white/60 active:scale-[0.98] sm:flex-none sm:justify-start sm:bg-[#120f0d]/55 sm:px-5 sm:hover:bg-[#120f0d]/72"
                >
                  <AppIcon icon={Calendar03Icon} size={16} />
                  <span>{isAr ? "احجز مسبقا" : "Reserve"}</span>
                </a>
              </div>
            </div>
          </div>

          <div className="hidden w-full md:block">
            <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 lg:flex-nowrap">
              <div className="order-2 flex min-h-12 flex-wrap items-center gap-3">
                {hasAvailableQuickOrder ? (
                  <>
                  <span className="text-[11px] font-bold tracking-wide text-white/85 [text-shadow:0_1px_10px_rgba(0,0,0,0.68)]">
                    {isAr ? "اطلب فورا:" : "Quick order:"}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {quickOrderItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={item.soldOut}
                        onClick={() => handleOpenDishById(item.id)}
                        className={cn(
                          "group flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-[#120f0d]/55 px-1.5 pe-2.5 text-start backdrop-blur-md transition-[background-color,transform] duration-150",
                          item.soldOut
                            ? "cursor-not-allowed opacity-55"
                            : "hover:bg-[#120f0d]/72 active:scale-[0.98]",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <DishImage
                            src={item.image}
                            alt=""
                            outlined={false}
                            className="size-9 shrink-0 rounded-xl"
                          />
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-xs font-bold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]">
                              {isAr ? item.labelAr : item.labelEn}
                            </span>
                            <bdi
                              dir="ltr"
                              className="text-xs font-bold text-white/90 tabular-price [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]"
                            >
                              {formatEgp(item.price, locale)}
                            </bdi>
                          </span>
                        </span>
                        {item.soldOut ? (
                          <span className="inline-flex h-8 shrink-0 items-center rounded-full bg-[#120f0d]/60 px-2.5 text-xs font-bold text-white/90">
                            {isAr ? "غير متاح" : "Sold out"}
                          </span>
                        ) : (
                          <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-2.5 text-xs font-bold text-primary-foreground transition-colors group-hover:bg-primary/90">
                            <AppIcon icon={Add01Icon} size={12} />
                            <span>{isAr ? "اطلب" : "Order"}</span>
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                  </>
                ) : null}
              </div>

              <ol
                aria-label={
                  isAr ? "خطوات الطلب من الترابيزة" : "How table ordering works"
                }
                className="order-1 inline-flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-1.5 text-xs font-semibold text-white/85 [text-shadow:0_1px_10px_rgba(0,0,0,0.68)] lg:w-auto"
              >
                {HERO_STEPS.map((step, idx) => (
                  <li key={step.n} className="inline-flex items-center gap-3">
                    {idx > 0 ? (
                      <AppIcon
                        icon={ArrowRight02Icon}
                        size={12}
                        mirrorInRtl
                        className="text-white/35"
                      />
                    ) : null}
                    <span className="inline-flex items-center gap-1.5">
                      <span className="text-xs font-bold text-hero-accent/95 tabular-price">
                        {step.n}
                      </span>
                      <span>{isAr ? step.ar : step.en}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      <CraftStationsSection />

      <FlameLinkFlowRail />

      <LiveGuestRibbon
        onSelectDishById={handleOpenDishById}
        onOpenReviewsById={handleOpenReviewsById}
      />

      <ReserveTableSection />

      <HomeFaqSection />

      <MaadiDeliveryBannerSection />

      <FloatingBagCapsule onOpen={() => setBagOpen(true)} />

      <DishCustomizerDrawer
        dish={selectedDish}
        open={selectedDish !== null}
        onOpenChange={(next) => !next && setSelectedDish(null)}
      />

      <DishReviewsSheet
        dish={reviewDish}
        open={reviewDish !== null}
        onOpenChange={(next) => !next && setReviewDish(null)}
        locale={locale}
      />

      <TableCartSheet open={bagOpen} onOpenChange={setBagOpen} />
    </div>
  );
}

export const Route = createFileRoute("/")({
  component: HomePage,
});
