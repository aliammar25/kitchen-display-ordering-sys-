/** Homepage signature plates showcase: visual dish stage, synced guest review, and 4-plate photo picker. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowLeft02Icon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  StarIcon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { DishImage } from "@/components/shared/DishImage";
import { useElementInView } from "@/components/shared/use-element-in-view";
import { Button } from "@/components/ui/button";
import { useDishReviewSummariesMap } from "@/data/api";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

const PLATE_ROTATION_MS = 5500;
const MANUAL_CONTROL_PAUSE_MS = 20_000;

interface SpotlightPlateSpec {
  readonly dishId: string;
  readonly shortNameEn: string;
  readonly shortNameAr: string;
}

const SPOTLIGHT_PLATES: ReadonlyArray<SpotlightPlateSpec> = [
  {
    dishId: "double-smash-burger",
    shortNameEn: "Double Smash",
    shortNameAr: "دبل سماش",
  },
  {
    dishId: "hot-honey-pepperoni-pizza",
    shortNameEn: "Hot Honey Pizza",
    shortNameAr: "بيبروني بالعسل",
  },
  {
    dishId: "charcoal-kofta-platter",
    shortNameEn: "Charcoal Kofta",
    shortNameAr: "كفتة على الفحم",
  },
  {
    dishId: "hot-crispy-pie",
    shortNameEn: "Hot Crispy Pie",
    shortNameAr: "فطيرة مقرمشة",
  },
];

export function LiveGuestRibbon({
  onSelectDishById,
  onOpenReviewsById,
}: {
  readonly onSelectDishById: (dishId: string) => void;
  readonly onOpenReviewsById: (dishId: string) => void;
}) {
  const { locale } = useAppAppearance();
  const { menuDishes, soldOutIds } = useKraveStore();
  const isAr = locale === "ar";
  const sectionRef = useRef<HTMLElement | null>(null);
  const isInView = useElementInView(sectionRef);
  const reviewSummaries = useDishReviewSummariesMap();
  const [activeIdx, setActiveIdx] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const manualPauseTimerRef = useRef<number | null>(null);
  const isPaused = isHovered || isFocused || manualPaused;

  const pauseForManualControl = () => {
    setManualPaused(true);
    if (manualPauseTimerRef.current !== null) {
      window.clearTimeout(manualPauseTimerRef.current);
    }
    manualPauseTimerRef.current = window.setTimeout(() => {
      setManualPaused(false);
      manualPauseTimerRef.current = null;
    }, MANUAL_CONTROL_PAUSE_MS);
  };

  useEffect(
    () => () => {
      if (manualPauseTimerRef.current !== null) {
        window.clearTimeout(manualPauseTimerRef.current);
      }
    },
    [],
  );

  const localized = (en: string, ar?: string) => (isAr && ar ? ar : en);

  const plates = useMemo(
    () =>
      SPOTLIGHT_PLATES.flatMap((spec) => {
        const dish = menuDishes.find((entry) => entry.id === spec.dishId);
        return dish ? [{ dish, ...spec }] : [];
      }),
    [menuDishes],
  );

  const safeIdx = plates.length > 0 ? activeIdx % plates.length : 0;

  useEffect(() => {
    if (isPaused || !isInView || plates.length <= 1) {
      return;
    }
    const timer = window.setTimeout(() => {
      setActiveIdx((prev) => (prev + 1) % plates.length);
    }, PLATE_ROTATION_MS);
    return () => window.clearTimeout(timer);
  }, [isInView, isPaused, plates.length, safeIdx]);

  const current = plates[safeIdx];
  if (!current) {
    return null;
  }

  const handleStep = (delta: -1 | 1) => {
    pauseForManualControl();
    setActiveIdx((prev) => (prev + delta + plates.length) % plates.length);
  };

  const handleSelectPlate = (idx: number) => {
    pauseForManualControl();
    setActiveIdx(idx);
  };

  const isCurrentSoldOut = soldOutIds.includes(current.dish.id);
  const currentTitle = isAr ? current.dish.nameAr : current.dish.nameEn;
  const primaryLabel = isCurrentSoldOut
    ? localized("Sold Out", "غير متاح حالياً")
    : localized("Customize & Order", "تخصيص وطلب");

  return (
    <section
      ref={sectionRef}
      aria-labelledby="signature-tables-title"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
      className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20"
    >
      <div className="mb-8 flex items-end justify-between gap-4 sm:mb-10">
        <h2
          id="signature-tables-title"
          className="max-w-lg text-xl font-bold tracking-[-0.03em] text-balance sm:max-w-2xl sm:text-4xl lg:max-w-3xl"
        >
          {isAr
            ? "أطباق الناس بترجع عشانها كل أسبوع."
            : "Plates people come back for every weekend."}
        </h2>

        {plates.length > 1 ? (
          <div className="flex shrink-0 items-center gap-3">
            <bdi
              dir="ltr"
              className="hidden text-xs font-bold text-muted-foreground tabular-price sm:inline"
            >
              {String(safeIdx + 1).padStart(2, "0")} /{" "}
              {String(plates.length).padStart(2, "0")}
            </bdi>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                aria-label={isAr ? "الطبق السابق" : "Previous plate"}
                onClick={() => handleStep(-1)}
                className="flex size-10 items-center justify-center rounded-full bg-surface-tint text-foreground transition-colors duration-150 hover:bg-secondary hover:text-primary-ink"
              >
                <AppIcon icon={ArrowLeft02Icon} size={16} mirrorInRtl />
              </button>
              <button
                type="button"
                aria-label={isAr ? "الطبق التالي" : "Next plate"}
                onClick={() => handleStep(1)}
                className="flex size-10 items-center justify-center rounded-full bg-surface-tint text-foreground transition-colors duration-150 hover:bg-secondary hover:text-primary-ink"
              >
                <AppIcon icon={ArrowRight02Icon} size={16} mirrorInRtl />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-6">
          <div
            key={current.dish.slug}
            className="relative h-full overflow-hidden rounded-[28px] bg-surface-tint shadow-card"
          >
            <DishImage
              src={current.dish.image}
              alt={currentTitle}
              outlined={false}
              className="aspect-[4/3] w-full rounded-[28px] lg:aspect-[4/3] lg:h-full lg:min-h-[300px]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#120f0d]/88 via-[#120f0d]/42 to-transparent"
            />
            <div className="absolute inset-x-4 bottom-4 flex flex-col gap-3 sm:inset-x-6 sm:bottom-5">
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <bdi
                    dir="ltr"
                    className="block text-sm font-bold text-hero-accent tabular-price"
                  >
                    {formatEgp(current.dish.pricePiasters, locale)}
                  </bdi>
                  <h3 className="mt-1 line-clamp-2 text-xl font-bold tracking-[-0.02em] text-white sm:min-h-[2lh] sm:text-2xl">
                    {currentTitle}
                  </h3>
                </div>
                <Button
                  type="button"
                  size="lg"
                  variant={isCurrentSoldOut ? "secondary" : "default"}
                  disabled={isCurrentSoldOut}
                  onClick={() => onSelectDishById(current.dish.id)}
                  className="hidden h-11 shrink-0 rounded-full px-5 text-sm font-bold sm:inline-flex"
                >
                  <span>{primaryLabel}</span>
                  {!isCurrentSoldOut ? (
                    <AppIcon
                      icon={ArrowRight02Icon}
                      data-icon="inline-end"
                      mirrorInRtl
                    />
                  ) : null}
                </Button>
              </div>
              <Button
                type="button"
                size="lg"
                variant={isCurrentSoldOut ? "secondary" : "default"}
                disabled={isCurrentSoldOut}
                onClick={() => onSelectDishById(current.dish.id)}
                className="h-11 w-full shrink-0 rounded-full px-5 text-sm font-bold sm:hidden"
              >
                <span>{primaryLabel}</span>
                {!isCurrentSoldOut ? (
                  <AppIcon
                    icon={ArrowRight02Icon}
                    data-icon="inline-end"
                    mirrorInRtl
                  />
                ) : null}
              </Button>
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-5 lg:col-span-6">
          <div className="grid min-w-0">
            {plates.map((plate, idx) => {
              const isActive = idx === safeIdx;
              const summary = reviewSummaries.get(plate.dish.id);
              const featured = summary?.featured;
              const quote = featured
                ? localized(featured.comment, featured.commentAr)
                : null;
              const author = featured
                ? localized(featured.authorName, featured.authorNameAr)
                : null;
              const reviewsLabel = quote
                ? localized("Read & write reviews", "اقرأ أو أضف تقييمك")
                : localized("Write a review", "أضف تقييمك");

              return (
                <article
                  key={plate.dish.slug}
                  aria-hidden={!isActive}
                  inert={!isActive}
                  className={cn(
                    "col-start-1 row-start-1 flex min-w-0 flex-col gap-5",
                    isActive ? "opacity-100" : "invisible opacity-0",
                  )}
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                      {summary ? (
                        <span className="inline-flex items-center gap-1 font-bold text-foreground tabular-price">
                          <AppIcon
                            icon={StarIcon}
                            size={13}
                            className="fill-primary text-primary"
                          />
                          <span>{summary.averageRating.toFixed(1)}</span>
                          <span className="font-normal text-muted-foreground">
                            ({summary.totalCount})
                          </span>
                        </span>
                      ) : null}
                      {summary ? (
                        <span
                          aria-hidden="true"
                          className="text-muted-foreground/40"
                        >
                          ·
                        </span>
                      ) : null}
                      <span className="font-normal text-muted-foreground">
                        {isAr ? plate.dish.specAr : plate.dish.specEn}
                      </span>
                    </div>
                    <p className="line-clamp-3 text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                      {isAr ? plate.dish.descAr : plate.dish.descEn}
                    </p>
                  </div>

                  <figure className="flex flex-col gap-3.5 rounded-[24px] bg-surface-tint p-5 sm:p-6">
                    {quote && author ? (
                      <>
                        <figcaption className="flex min-w-0 items-center gap-2 text-xs">
                          {typeof featured?.authorAvatarId === "number" ? (
                            <AvatarDot
                              avatarId={featured.authorAvatarId}
                              name={author}
                              mode={featured.authorAvatarStyle ?? "face"}
                              imageUrl={featured.authorAvatarImageUrl}
                              size="xs"
                              ringless
                            />
                          ) : null}
                          <span className="truncate font-bold text-foreground">
                            {author}
                          </span>
                          {featured?.verifiedOrder ? (
                            <span className="inline-flex shrink-0 items-center gap-1 font-bold text-status-ready">
                              <AppIcon icon={CheckmarkCircle02Icon} size={12} />
                              <span>{isAr ? "طلب مؤكد" : "Verified"}</span>
                            </span>
                          ) : null}
                        </figcaption>
                        <blockquote
                          dir="auto"
                          className="text-base leading-relaxed font-medium text-foreground sm:text-[17px] sm:leading-[1.65]"
                        >
                          {isAr ? `«${quote}»` : `“${quote}”`}
                        </blockquote>
                      </>
                    ) : (
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {isAr
                          ? "لسه مفيش تقييمات للطبق ده."
                          : "No reviews for this plate yet."}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenReviewsById(plate.dish.id)}
                      className="inline-flex w-fit items-center gap-1 text-xs font-bold text-primary-ink hover:underline dark:text-primary"
                    >
                      <span>{reviewsLabel}</span>
                      <AppIcon icon={ArrowRight02Icon} size={12} mirrorInRtl />
                    </button>
                  </figure>
                </article>
              );
            })}
          </div>

          <div
            role="group"
            aria-label={isAr ? "الأطباق المميزة" : "Signature plates"}
            className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-2.5 sm:overflow-visible sm:px-0 sm:pb-0"
          >
            {plates.map((plate, idx) => {
              const selected = idx === safeIdx;
              return (
                <button
                  key={plate.dish.slug}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectPlate(idx)}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-full p-1.5 pe-3 text-start transition-colors duration-150 sm:flex-col sm:items-start sm:gap-1.5 sm:rounded-[18px] sm:p-1.5",
                    selected
                      ? "bg-primary/28 opacity-100 dark:bg-primary/36"
                      : "bg-surface-tint opacity-90 hover:bg-secondary/80 hover:opacity-100 dark:opacity-80 dark:hover:opacity-100",
                  )}
                >
                  <DishImage
                    src={plate.dish.image}
                    alt={isAr ? plate.dish.nameAr : plate.dish.nameEn}
                    outlined={false}
                    className="size-8 shrink-0 rounded-full sm:aspect-[4/3] sm:size-auto sm:w-full sm:rounded-[12px]"
                  />
                  <span
                    className={cn(
                      "whitespace-nowrap px-0.5 text-xs sm:w-full sm:whitespace-normal sm:text-[11px] sm:leading-tight",
                      selected
                        ? "font-extrabold text-primary-ink"
                        : "font-bold text-muted-foreground",
                    )}
                  >
                    {isAr ? plate.shortNameAr : plate.shortNameEn}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
