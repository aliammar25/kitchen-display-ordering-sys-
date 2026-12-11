/** Tests for Cart availability. */
import { describe, expect, it } from "vitest";
import { MENU_DISHES, type MenuDish } from "@/data/catalog/menu-catalog";
import type { SharedCartItem } from "@/domain/contracts";
import {
  buildStripeCartOrderItems,
  isDishUnavailableInCatalog,
  partitionCartByAvailability,
} from "./cart-availability";

function makeDish(overrides: Partial<MenuDish> & { readonly id: string }): MenuDish {
  const base = MENU_DISHES[0];
  if (!base) {
    throw new Error("Expected non-empty MENU_DISHES");
  }
  return {
    ...base,
    slug: overrides.slug ?? overrides.id,
    ...overrides,
  };
}

function makeCartLine(
  overrides: Partial<SharedCartItem> & {
    readonly lineId: string;
    readonly dishId: string;
  },
): SharedCartItem {
  return {
    lineId: overrides.lineId,
    dishId: overrides.dishId,
    dishSlug: overrides.dishSlug ?? overrides.dishId,
    nameEn: overrides.nameEn ?? "Burger",
    nameAr: overrides.nameAr ?? "برجر",
    image: overrides.image ?? "/burger.jpg",
    station: overrides.station ?? "cast-iron",
    basePiasters: overrides.basePiasters ?? 25_000,
    requiredOption: overrides.requiredOption ?? {
      id: "std",
      labelEn: "Standard",
      labelAr: "عادي",
      deltaPiasters: 0,
    },
    extras: overrides.extras ?? [],
    note: overrides.note ?? "",
    quantity: overrides.quantity ?? 1,
    ownerDinerId: overrides.ownerDinerId ?? "diner-1",
    ownerName: overrides.ownerName ?? "Ahmed",
    ownerAvatarId: overrides.ownerAvatarId ?? 0,
  };
}

describe("isDishUnavailableInCatalog", () => {
  const catalog = [
    makeDish({ id: "burger-a" }),
    makeDish({ id: "burger-sold", soldOut: true }),
    makeDish({ id: "burger-archived", isArchived: true }),
  ];

  it("returns false for an active, in-stock dish", () => {
    expect(isDishUnavailableInCatalog("burger-a", catalog, [])).toBe(false);
  });

  it("returns true when dishId is present in soldOutIds", () => {
    expect(isDishUnavailableInCatalog("burger-a", catalog, ["burger-a"])).toBe(true);
  });

  it("returns true when dish has soldOut or isArchived flags", () => {
    expect(isDishUnavailableInCatalog("burger-sold", catalog, [])).toBe(true);
    expect(isDishUnavailableInCatalog("burger-archived", catalog, [])).toBe(true);
  });

  it("returns true when dish is missing from a hydrated catalog", () => {
    expect(isDishUnavailableInCatalog("deleted-dish", catalog, [])).toBe(true);
  });

  it("returns false for non-sold-out dish before catalog finishes hydrating", () => {
    expect(isDishUnavailableInCatalog("burger-a", [], [])).toBe(false);
    expect(isDishUnavailableInCatalog("burger-a", [], ["burger-a"])).toBe(true);
  });
});

describe("partitionCartByAvailability", () => {
  const catalog = [
    makeDish({ id: "burger-ok", pricePiasters: 27_500 }),
    makeDish({ id: "burger-86", pricePiasters: 25_000, soldOut: true }),
  ];

  it("excludes sold-out and removed items from available totals and flags their lineIds", () => {
    const cart = [
      makeCartLine({ lineId: "l1", dishId: "burger-ok", basePiasters: 27_500, quantity: 2 }),
      makeCartLine({ lineId: "l2", dishId: "burger-86", basePiasters: 25_000, quantity: 1 }),
      makeCartLine({ lineId: "l3", dishId: "archived-gone", basePiasters: 15_000, quantity: 1 }),
    ];

    const summary = partitionCartByAvailability(cart, catalog, ["burger-86"]);
    expect(summary.hasUnavailable).toBe(true);
    expect(summary.availableItems.map((i) => i.lineId)).toEqual(["l1"]);
    expect(summary.unavailableItems.map((i) => i.lineId)).toEqual(["l2", "l3"]);
    expect(summary.unavailableLineIds.has("l2")).toBe(true);
    expect(summary.unavailableLineIds.has("l3")).toBe(true);
    expect(summary.unavailableLineIds.has("l1")).toBe(false);
    expect(summary.availableTotalPiasters).toBe(55_000);
  });

  it("returns zero payable total when the entire bag is sold out", () => {
    const cart = [
      makeCartLine({ lineId: "l1", dishId: "burger-86", basePiasters: 25_000, quantity: 1 }),
    ];
    const summary = partitionCartByAvailability(cart, catalog, ["burger-86"]);
    expect(summary.hasUnavailable).toBe(true);
    expect(summary.availableItems).toHaveLength(0);
    expect(summary.availableTotalPiasters).toBe(0);
  });
});

describe("buildStripeCartOrderItems", () => {
  it("builds Stripe payload with combined EN and AR modifier summaries", () => {
    const payload = buildStripeCartOrderItems([
      makeCartLine({
        lineId: "l1",
        dishId: "burger-ok",
        basePiasters: 25_000,
        quantity: 2,
        extras: [{ id: "cheese", labelEn: "Extra Cheese", labelAr: "جبنة زيادة", deltaPiasters: 3000 }],
      }),
    ]);

    expect(payload).toHaveLength(1);
    expect(payload[0]?.modifiersSummaryEn).toBe("Standard · Extra Cheese");
    expect(payload[0]?.modifiersSummaryAr).toBe("عادي · جبنة زيادة");
    expect(payload[0]?.lineTotalPiasters).toBe(56_000);
  });
});
