/** Pure helpers for checking live dish availability (86 sold-out / archived / removed) on cart lines. */
import { computeCartItemLinePiasters } from "@/app/store/cart-math";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import type { SharedCartItem } from "@/domain/contracts";
import type { StripeCartOrderItemPayload } from "@/features/payments/StripeCheckoutPanel";

export interface CartAvailabilitySummary {
  readonly availableItems: ReadonlyArray<SharedCartItem>;
  readonly unavailableItems: ReadonlyArray<SharedCartItem>;
  readonly unavailableLineIds: ReadonlySet<string>;
  readonly availableTotalPiasters: number;
  readonly hasUnavailable: boolean;
}

export function isDishUnavailableInCatalog(
  dishId: string,
  menuDishes: ReadonlyArray<MenuDish>,
  soldOutIds: ReadonlyArray<string>,
): boolean {
  if (soldOutIds.includes(dishId)) {
    return true;
  }
  if (menuDishes.length === 0) {
    return false;
  }
  const dish = menuDishes.find((entry) => entry.id === dishId);
  if (!dish) {
    return true;
  }
  return Boolean(dish.soldOut || dish.isArchived);
}

export function partitionCartByAvailability(
  cart: ReadonlyArray<SharedCartItem>,
  menuDishes: ReadonlyArray<MenuDish>,
  soldOutIds: ReadonlyArray<string>,
): CartAvailabilitySummary {
  const availableItems: Array<SharedCartItem> = [];
  const unavailableItems: Array<SharedCartItem> = [];
  const unavailableLineIds = new Set<string>();
  let availableTotalPiasters = 0;

  for (const item of cart) {
    if (isDishUnavailableInCatalog(item.dishId, menuDishes, soldOutIds)) {
      unavailableItems.push(item);
      unavailableLineIds.add(item.lineId);
    } else {
      availableItems.push(item);
      availableTotalPiasters += computeCartItemLinePiasters(item);
    }
  }

  return {
    availableItems,
    unavailableItems,
    unavailableLineIds,
    availableTotalPiasters,
    hasUnavailable: unavailableItems.length > 0,
  };
}

export function buildStripeCartOrderItems(
  items: ReadonlyArray<SharedCartItem>,
): ReadonlyArray<StripeCartOrderItemPayload> {
  return items.map((item) => {
    const extrasEn = item.extras.map((e) => e.labelEn).join(", ");
    const extrasAr = item.extras.map((e) => e.labelAr).join("، ");
    return {
      cartItemId: item.lineId,
      dishId: item.dishId,
      nameEn: item.nameEn,
      nameAr: item.nameAr,
      quantity: item.quantity,
      modifiersSummaryEn: [item.requiredOption.labelEn, extrasEn]
        .filter(Boolean)
        .join(" · "),
      modifiersSummaryAr: [item.requiredOption.labelAr, extrasAr]
        .filter(Boolean)
        .join(" · "),
      requiredOption: item.requiredOption,
      extras: item.extras,
      note: item.note,
      station: item.station,
      lineTotalPiasters: computeCartItemLinePiasters(item),
      ownerName: item.ownerName,
    };
  });
}
