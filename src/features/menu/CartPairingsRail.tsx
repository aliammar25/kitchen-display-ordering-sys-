/** Horizontal contextual "Pairs Well With" add-on carousel inside the cart drawer. */
import { Add01Icon, AppIcon } from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import { toast } from "@/components/ui/toast";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";

interface CartPairingsRailProps {
  readonly pairings: ReadonlyArray<MenuDish>;
  readonly locale: "en" | "ar";
  readonly isAr: boolean;
  readonly onQuickAdd: (dishId: string) => void;
  readonly onCustomize: (dish: MenuDish) => void;
}

export function CartPairingsRail({
  pairings,
  locale,
  isAr,
  onQuickAdd,
  onCustomize,
}: CartPairingsRailProps) {
  if (pairings.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3 pt-1">
      <span className="text-xs font-bold tracking-tight text-foreground">
        {isAr ? "يكمل أكلتك" : "Pairs Well With"}
      </span>
      <div className="-mx-1 flex gap-2.5 overflow-x-auto overscroll-x-contain px-1 pb-2">
        {pairings.map((pairing) => {
          const requiresChoice = pairing.requiredOptions.length > 1;
          return (
            <div
              key={pairing.id}
              className="flex w-44 shrink-0 flex-col overflow-hidden rounded-[24px] bg-surface-tint/80"
            >
              <div className="aspect-[16/10] w-full bg-secondary/50">
                <DishImage
                  src={pairing.image}
                  alt={isAr ? pairing.nameAr : pairing.nameEn}
                  outlined={false}
                  className="size-full"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                <span className="truncate text-xs font-bold text-foreground">
                  {isAr ? pairing.nameAr : pairing.nameEn}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <bdi
                    dir="ltr"
                    className="whitespace-nowrap text-xs font-bold text-primary-ink tabular-price"
                  >
                    {formatEgp(pairing.pricePiasters, locale)}
                  </bdi>
                  {requiresChoice ? (
                    <button
                      type="button"
                      aria-label={
                        isAr
                          ? `اختيار وتخصيص ${pairing.nameAr}`
                          : `Customize ${pairing.nameEn}`
                      }
                      onClick={() => onCustomize(pairing)}
                      className="inline-flex h-7 items-center rounded-full bg-primary px-2.5 text-xs font-bold text-primary-foreground transition-transform duration-150 hover:bg-primary-hover active:scale-[0.96]"
                    >
                      {isAr ? "اختر" : "Choose"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={
                        isAr
                          ? `إضافة ${pairing.nameAr}`
                          : `Add ${pairing.nameEn}`
                      }
                      onClick={() => {
                        onQuickAdd(pairing.id);
                        toast.add({
                          type: "success",
                          title: isAr
                            ? `تمت إضافة "${pairing.nameAr}" للسلة`
                            : `Added "${pairing.nameEn}" to bag`,
                        });
                      }}
                      className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform duration-150 hover:bg-primary-hover active:scale-[0.96]"
                    >
                      <AppIcon icon={Add01Icon} size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
