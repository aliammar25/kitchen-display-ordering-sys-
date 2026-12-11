/** Sticky bottom cart summary capsule linking guests straight to their shared table bag. */
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { partitionCartByAvailability } from "@/features/menu/cart-availability";
import { cn } from "@/lib/utils";

export function FloatingBagCapsule({
  onOpen,
}: {
  readonly onOpen: () => void;
}) {
  const { locale } = useAppAppearance();
  const { session, cart, menuDishes, soldOutIds, cartItemCount } =
    useKraveStore();
  const isAr = locale === "ar";
  const { unavailableItems, availableTotalPiasters, hasUnavailable } =
    partitionCartByAvailability(cart, menuDishes, soldOutIds);

  return (
    <>
      {cartItemCount > 0 ? (
        <div
          key="floating-bag-capsule"
          
          
          
          
          className="pointer-events-none fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-30 flex justify-center"
        >
          <button
            type="button"
            data-surface="dark-pass"
            onClick={onOpen}
            className={cn(
              "pointer-events-auto inline-flex h-12 max-w-full items-center gap-3 rounded-full bg-black/90 ps-2 pe-4 text-white shadow-dock backdrop-blur-xl transition-transform duration-150 active:scale-[0.97] sm:gap-3.5",
              hasUnavailable
                ? "ring-2 ring-destructive/80"
                : "dark:ring-1 dark:ring-white/12",
            )}
          >
            <span
              className={cn(
                "flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold text-white tabular-price",
                hasUnavailable ? "bg-destructive" : "bg-primary",
              )}
            >
              {cartItemCount}
            </span>

            <span className="min-w-0 truncate text-xs font-bold text-white">
              {session.isJoined
                ? isAr
                  ? `سلة ترابيزة ${session.tableNumber}`
                  : `Table ${session.tableNumber}`
                : isAr
                  ? "السلة"
                  : "View Bag"}
            </span>

            {hasUnavailable ? (
              <span className="whitespace-nowrap rounded-full bg-destructive/25 px-2 py-0.5 text-xs font-bold text-red-200 tabular-price">
                {isAr
                  ? `${unavailableItems.length} غير متاح`
                  : `${unavailableItems.length} sold out`}
              </span>
            ) : (
              <span className="inline-flex items-baseline gap-1 whitespace-nowrap text-xs font-bold text-white tabular-price sm:text-sm">
                <bdi dir="ltr">
                  {(availableTotalPiasters / 100).toLocaleString("en-EG")}
                </bdi>
                <span className="font-sans text-xs font-bold text-white/80">
                  {isAr ? "ج.م" : "EGP"}
                </span>
              </span>
            )}
          </button>
        </div>
      ) : null}
    </>
  );
}
