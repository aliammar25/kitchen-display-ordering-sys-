/** Saved favorite dishes grid inside the customer account workspace. */
import { Link } from "@tanstack/react-router";
import { useKraveStore } from "@/app/store/store-context";
import { DishImage } from "@/components/shared/DishImage";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { FavoriteDishButton } from "@/components/shared/FavoriteDishButton";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

interface AccountFavoritesTabProps {
  readonly dishes: ReadonlyArray<MenuDish>;
  readonly locale: "en" | "ar";
  readonly isAr: boolean;
}

export function AccountFavoritesTab({
  dishes,
  locale,
  isAr,
}: AccountFavoritesTabProps) {
  const { soldOutIds } = useKraveStore();
  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
        {isAr ? "الأطباق المفضلة" : "Saved Dishes"}
      </h2>

      {dishes.length === 0 ? (
        <Empty className="rounded-[28px] bg-card py-14 shadow-card">
          <EmptyHeader>
            <EmptyMedia>
              <EmptySpotIcon variant="bag" />
            </EmptyMedia>
            <EmptyTitle>
              {isAr ? "مفيش أطباق في المفضلة" : "No saved dishes yet"}
            </EmptyTitle>
            <EmptyDescription>
              {isAr
                ? "احفظ أي طبق من المنيو للوصول السريع له في زيارتك الجاية."
                : "Tap the heart on any dish in the menu to keep it right here."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              to="/menu"
              className={cn(
                buttonVariants({ variant: "default" }),
                "rounded-full",
              )}
            >
              {isAr ? "تصفح المنيو" : "Explore Menu"}
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {dishes.map((dish) => {
            const isSoldOut = Boolean(dish.soldOut || soldOutIds.includes(dish.id));
            return (
              <div
                key={dish.id}
                className="flex flex-col overflow-hidden rounded-[24px] bg-card p-3 shadow-card transition-shadow hover:shadow-card-hover"
              >
                <div className="relative overflow-hidden rounded-2xl">
                  <DishImage
                    src={dish.image}
                    alt={isAr ? dish.nameAr : dish.nameEn}
                    grayscale={isSoldOut}
                    className="aspect-[4/3] w-full"
                  />
                  <div className="absolute end-2.5 top-2.5">
                    <FavoriteDishButton
                      dishId={dish.id}
                      dishNameEn={dish.nameEn}
                      dishNameAr={dish.nameAr}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 px-1.5 pt-3.5 pb-1">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-foreground">
                      {isAr ? dish.nameAr : dish.nameEn}
                    </h3>
                    <bdi
                      dir="ltr"
                      className="text-xs font-bold text-primary-ink tabular-price"
                    >
                      {formatEgp(dish.pricePiasters, locale)}
                    </bdi>
                  </div>
                  {isSoldOut ? (
                    <span className="shrink-0 text-xs font-bold text-muted-foreground">
                      {isAr ? "نفدت الكمية" : "Sold out"}
                    </span>
                  ) : (
                    <Link
                      to="/menu"
                      search={{ dish: dish.slug }}
                      className={cn(
                        buttonVariants({ variant: "secondary", size: "sm" }),
                        "shrink-0 rounded-full",
                      )}
                    >
                      {isAr ? "اطلب" : "Order"}
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
