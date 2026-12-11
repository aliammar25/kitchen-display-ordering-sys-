/** Drawer sheet hosting dish reviews with multi-dish switcher after a paid order. */
import { useState } from "react";
import { AppIcon, Cancel01Icon } from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";
import { DishReviewsPanel } from "@/features/reviews/DishReviewsPanel";
import { cn } from "@/lib/utils";

interface DishReviewsSheetProps {
  readonly dish: MenuDish | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: "en" | "ar";
  readonly dishChoices?: ReadonlyArray<MenuDish>;
  readonly onSelectDish?: (dish: MenuDish) => void;
}

export function DishReviewsSheet({
  dish,
  open,
  onOpenChange,
  locale,
  dishChoices,
  onSelectDish,
}: DishReviewsSheetProps) {
  const isAr = locale === "ar";
  const [lastDish, setLastDish] = useState<MenuDish | null>(dish);

  const activeDish = dish ?? lastDish;
  if (!activeDish) {
    return null;
  }

  return (
    <Drawer
      open={open && dish !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && dish) {
          setLastDish(dish);
        }
        onOpenChange(nextOpen);
      }}
      showSwipeHandle={false}
      swipeDirection="down"
    >
      <DrawerContent className="rounded-[28px] sm:rounded-[32px] md:data-[swipe-axis=y]:max-w-[520px]">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] bg-card sm:rounded-[32px]">
          <DrawerHeader className="border-b border-border/60 bg-surface-tint px-5 pt-5 pb-4 text-start">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <DishImage
                  src={activeDish.image}
                  alt={isAr ? activeDish.nameAr : activeDish.nameEn}
                  outlined={false}
                  className="size-12 shrink-0 rounded-[16px]"
                />
                <div className="min-w-0">
                  <DrawerTitle className="truncate text-base font-bold tracking-tight text-foreground">
                    {isAr ? activeDish.nameAr : activeDish.nameEn}
                  </DrawerTitle>
                  <DrawerDescription className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <bdi dir="ltr" className="font-bold text-primary-ink tabular-price">
                      {formatEgp(activeDish.pricePiasters, locale)}
                    </bdi>
                    <span aria-hidden="true">·</span>
                    <span>{isAr ? "تقييمات وآراء الضيوف" : "Guest Reviews"}</span>
                  </DrawerDescription>
                </div>
              </div>

              <DrawerClose
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={isAr ? "إغلاق" : "Close"}
                    className="size-9 shrink-0 rounded-full bg-card/90 text-foreground hover:bg-secondary active:scale-[0.96]"
                  />
                }
              >
                <AppIcon icon={Cancel01Icon} size={16} />
              </DrawerClose>
            </div>

            {dishChoices && dishChoices.length > 1 && onSelectDish ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {dishChoices.map((choice) => {
                  const active = choice.id === activeDish.id;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() => onSelectDish(choice)}
                      className={cn(
                        "rounded-full px-3 py-1.5 text-xs font-bold transition-colors duration-150 active:scale-[0.97]",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {isAr ? choice.nameAr : choice.nameEn}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </DrawerHeader>

          <div className="min-h-[260px] flex-1 overflow-y-auto overscroll-contain px-5 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
            <DishReviewsPanel
              key={activeDish.id}
              dishId={activeDish.id}
              dishSlug={activeDish.slug}
              dishName={isAr ? activeDish.nameAr : activeDish.nameEn}
              isAr={isAr}
              standalone
            />
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
