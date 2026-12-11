/** Bilingual menu dish card showing photo, price, ratings, stock badge, and quick-add CTA. */
import { useRef } from "react";
import type { SharedCartItem } from "@/app/store/store-context";
import {
  Add01Icon,
  AppIcon,
  CheckmarkCircle02Icon,
  FireIcon,
  Leaf01Icon,
  MinusSignIcon,
  SparklesIcon,
  StarIcon,
} from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import { FavoriteDishButton } from "@/components/shared/FavoriteDishButton";
import { ShareDishButton } from "@/features/menu/ShareDishButton";
import { SpotlightCard } from "@/components/shared/SpotlightCard";
import type { DishReviewSummaryDoc as DishReviewSummary } from "@/data/api";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";
export type MenuCursorVariant = "none" | "spicy" | "charcoal" | "yum";
import { getDishBadge, type DishBadgeTone } from "@/features/menu/dish-badges";
import { cn } from "@/lib/utils";

export interface DishBagInfo {
  readonly totalQty: number;
  readonly ownQty: number;
  readonly latestOwnLine: SharedCartItem | undefined;
}

function getDishCursorVariant(
  dish: MenuDish,
  isSoldOut: boolean,
): MenuCursorVariant {
  if (isSoldOut) {
    return "none";
  }
  if (dish.tags.includes("spicy")) {
    return "spicy";
  }
  if (dish.category === "charcoal-grill-bowls") {
    return "charcoal";
  }
  return "yum";
}

function getBadgeIcon(tone: DishBadgeTone): typeof StarIcon {
  switch (tone) {
    case "spicy":
    case "charcoal":
      return FireIcon;
    case "keto":
    case "vegetarian":
      return Leaf01Icon;
    case "gluten-free":
      return CheckmarkCircle02Icon;
    case "high-protein":
    case "sharing":
      return SparklesIcon;
    default:
      return StarIcon;
  }
}

function getBadgeClass(tone: DishBadgeTone): string {
  switch (tone) {
    case "spicy":
      return "border-transparent bg-primary text-primary-foreground shadow-xs";
    case "charcoal":
      return "border-white/10 bg-foreground text-background shadow-xs backdrop-blur-xs";
    case "keto":
    case "vegetarian":
      return "border-transparent bg-status-ready text-white shadow-xs";
    case "gluten-free":
      return "border-white/15 bg-foreground/85 text-background shadow-xs backdrop-blur-xs";
    case "high-protein":
      return "border-transparent bg-primary/90 text-primary-foreground shadow-xs";
    case "sharing":
      return "border-white/15 bg-secondary/90 text-secondary-foreground shadow-xs backdrop-blur-xs";
    default:
      return "border-white/15 bg-foreground/90 text-background shadow-xs backdrop-blur-xs";
  }
}

export interface MenuDishCardProps {
  readonly dish: MenuDish;
  readonly locale: "en" | "ar";
  readonly isAr: boolean;
  readonly isSoldOut: boolean;
  readonly priority?: boolean;
  readonly shakeTick: number;
  readonly shouldReduceMotion: boolean;
  readonly bagInfo: DishBagInfo | undefined;
  readonly reviewSummary: DishReviewSummary | undefined;
  readonly onOpenDish: (dish: MenuDish) => void;
  readonly onOpenReviews: (dish: MenuDish) => void;
  readonly onQuickAddDish: (dish: MenuDish) => void;
  readonly onIncrementDish: (line: SharedCartItem) => void;
  readonly onDecrementDish: (line: SharedCartItem) => void;
  readonly onCursorChange: (variant: MenuCursorVariant) => void;
}

export function MenuDishCard({
  dish,
  locale,
  isAr,
  isSoldOut,
  priority = false,
  shakeTick,
  shouldReduceMotion,
  bagInfo,
  reviewSummary,
  onOpenDish,
  onOpenReviews,
  onQuickAddDish,
  onIncrementDish,
  onDecrementDish,
  onCursorChange,
}: MenuDishCardProps) {
  const scope = useRef<HTMLElement>(null);
  void shakeTick; void shouldReduceMotion;

  const dishBagQty = bagInfo?.totalQty ?? 0;
  const ownBagQty = bagInfo?.ownQty ?? 0;
  const latestOwnLine = bagInfo?.latestOwnLine;
  const needsCustomization = dish.requiredOptions.length > 1;
  const cardCursorVariant = getDishCursorVariant(dish, isSoldOut);
  const cursorClass = isSoldOut ? "cursor-not-allowed" : "menu-card-cursor";
  const badge = getDishBadge(dish);

  return (
    <article
      ref={scope}
      className="isolate h-full"
      onPointerEnter={() => onCursorChange(cardCursorVariant)}
      onPointerMove={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest("[data-native-cursor]")) {
          onCursorChange("none");
        } else {
          onCursorChange(cardCursorVariant);
        }
      }}
      onPointerLeave={() => onCursorChange("none")}
    >
      <SpotlightCard
        className={cn(
          "group relative flex h-full flex-row items-stretch gap-3 overflow-hidden rounded-[22px] bg-card p-2.5 text-start shadow-card transition-[box-shadow,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] sm:flex-col sm:gap-0 sm:rounded-[28px] sm:p-3",
          dishBagQty > 0 && !isSoldOut && "ring-2 ring-primary/45",
          !isSoldOut &&
            "[@media(hover:hover)_and_(pointer:fine)]:hover:shadow-card-hover",
          isSoldOut && "opacity-70",
          cursorClass,
        )}
      >
        {/* Stretched Primary Trigger Button (WCAG 4.1.2 valid, sibling of interactive overlays) */}
        <button
          type="button"
          aria-disabled={isSoldOut || undefined}
          aria-label={
            isAr ? `تخصيص ${dish.nameAr}` : `Customize ${dish.nameEn}`
          }
          onClick={() => onOpenDish(dish)}
          className="absolute inset-0 z-10 cursor-inherit rounded-[inherit] outline-none focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset"
        />

        {/* Unobstructed Food Photography: Compact Square on Phone (<sm), 4:3 Editorial Photo on Tablet/Desktop (sm+) */}
        <div className="relative size-[104px] shrink-0 overflow-hidden rounded-[14px] bg-surface-tint sm:size-auto sm:w-full sm:rounded-[16px]">
          <DishImage
            src={dish.image}
            alt={isAr ? dish.nameAr : dish.nameEn}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            grayscale={isSoldOut}
            className="size-full rounded-[14px] sm:aspect-[4/3] sm:rounded-[16px]"
          />

          {badge ? (
            <span
              className={cn(
                "absolute start-2 top-2 z-20 hidden items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold sm:inline-flex sm:start-2.5 sm:top-2.5",
                getBadgeClass(badge.tone),
              )}
            >
              <AppIcon
                icon={getBadgeIcon(badge.tone)}
                size={10}
                className={badge.tone === "signature" ? "fill-current" : undefined}
              />
              {isAr ? badge.labelAr : badge.labelEn}
            </span>
          ) : null}

          {/* Floating Heart + Share (Heart on mobile, Heart + Share on sm+) */}
          <div
            data-native-cursor="true"
            className="absolute end-1.5 top-1.5 z-20 flex items-center gap-1.5 sm:end-2.5 sm:top-2.5"
          >
            <FavoriteDishButton
              dishId={dish.id}
              dishNameEn={dish.nameEn}
              dishNameAr={dish.nameAr}
            />
            <span className="hidden sm:inline-flex">
              <ShareDishButton
                dishSlug={dish.slug}
                dishNameEn={dish.nameEn}
                dishNameAr={dish.nameAr}
              />
            </span>
          </div>
        </div>

        {/* Dish Copy + Clean Spacing-Separated Spec Footer (Zero Internal Divider Lines) */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5 py-0.5 sm:gap-3.5 sm:px-1.5 sm:pt-3.5 sm:pb-1">
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <h3
                title={isAr ? dish.nameAr : dish.nameEn}
                className="line-clamp-2 min-w-0 text-[15px] font-bold leading-snug tracking-tight text-foreground sm:text-base"
              >
                {isAr ? dish.nameAr : dish.nameEn}
              </h3>
              <bdi
                dir="ltr"
                className="shrink-0 text-xs font-bold text-primary-ink tabular-price sm:text-sm"
              >
                {formatEgp(dish.pricePiasters, locale)}
              </bdi>
            </div>
            <p className="line-clamp-2 text-xs leading-snug text-muted-foreground sm:leading-relaxed">
              {isAr ? dish.descAr : dish.descEn}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                data-native-cursor="true"
                aria-label={
                  isAr
                    ? `تقييمات ${dish.nameAr}`
                    : `Reviews for ${dish.nameEn}`
                }
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenReviews(dish);
                }}
                className={cn(
                  "relative z-20 inline-flex shrink-0 items-center gap-1 rounded-full py-0.5 text-xs font-bold transition-colors duration-150 tabular-price active:scale-[0.96]",
                  reviewSummary
                    ? "text-primary-ink hover:text-primary dark:text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <AppIcon
                  icon={StarIcon}
                  size={12}
                  className={
                    reviewSummary
                      ? "fill-primary text-primary-ink"
                      : "text-muted-foreground/75"
                  }
                />
                {reviewSummary ? (
                  <>
                    <span>{reviewSummary.averageRating.toFixed(1)}</span>
                    <span className="font-normal text-muted-foreground">
                      ({reviewSummary.totalCount})
                    </span>
                  </>
                ) : (
                  <span>{isAr ? "قيّم" : "Rate"}</span>
                )}
              </button>
              <span
                aria-hidden="true"
                className="hidden text-muted-foreground/40 sm:inline"
              >
                ·
              </span>
              <span className="hidden min-w-0 truncate text-xs font-normal text-muted-foreground sm:inline">
                {isAr ? dish.specAr : dish.specEn}
              </span>
            </div>

            {isSoldOut ? (
              <span className="inline-flex h-8 shrink-0 items-center text-xs font-bold text-muted-foreground">
                {isAr ? "نفد اليوم" : "Sold out"}
              </span>
            ) : ownBagQty > 0 && latestOwnLine ? (
              <div
                data-native-cursor="true"
                className="relative z-20 inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 p-0.5"
              >
                <button
                  type="button"
                  aria-label={
                    isAr
                      ? `تقليل ${dish.nameAr}`
                      : `Decrease ${dish.nameEn} quantity`
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    onDecrementDish(latestOwnLine);
                  }}
                  className="flex size-7 items-center justify-center rounded-full bg-card text-foreground shadow-xs transition-[background-color,scale] duration-150 hover:bg-secondary active:scale-[0.96] motion-reduce:active:scale-100"
                >
                  <AppIcon icon={MinusSignIcon} size={13} />
                </button>
                <span
                  aria-live="polite"
                  className="min-w-6 text-center text-xs font-bold text-foreground tabular-price"
                >
                  {ownBagQty}
                </span>
                <button
                  type="button"
                  disabled={!needsCustomization && latestOwnLine.quantity >= 20}
                  aria-label={
                    needsCustomization
                      ? isAr
                        ? `تخصيص وإضافة ${dish.nameAr}`
                        : `Customize and add another ${dish.nameEn}`
                      : isAr
                        ? `زيادة ${dish.nameAr}`
                        : `Increase ${dish.nameEn} quantity`
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    if (needsCustomization) {
                      onOpenDish(dish);
                    } else {
                      onIncrementDish(latestOwnLine);
                    }
                  }}
                  className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs transition-[background-color,scale] duration-150 hover:bg-primary-hover active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-45"
                >
                  <AppIcon icon={Add01Icon} size={13} />
                </button>
              </div>
            ) : needsCustomization ? (
              <button
                type="button"
                data-native-cursor="true"
                aria-label={
                  isAr
                    ? `اختيار وتخصيص ${dish.nameAr}`
                    : `Customize ${dish.nameEn}`
                }
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenDish(dish);
                }}
                className="relative z-20 inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground transition-[background-color,scale] duration-150 hover:bg-primary-hover active:scale-[0.96] motion-reduce:active:scale-100"
              >
                <span>{isAr ? "اختر" : "Customize"}</span>
              </button>
            ) : (
              <button
                type="button"
                data-native-cursor="true"
                aria-label={
                  isAr
                    ? `إضافة سريعة ${dish.nameAr}`
                    : `Quick add ${dish.nameEn}`
                }
                onClick={(event) => {
                  event.stopPropagation();
                  onQuickAddDish(dish);
                }}
                className="relative z-20 inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground transition-[background-color,scale] duration-150 hover:bg-primary-hover active:scale-[0.96] motion-reduce:active:scale-100"
              >
                <AppIcon icon={Add01Icon} size={13} />
                <span>{isAr ? "أضف" : "Add"}</span>
              </button>
            )}
          </div>
        </div>
      </SpotlightCard>
    </article>
  );
}
