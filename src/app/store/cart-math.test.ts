/** Tests for Cart math. */
import { describe, expect, it } from "vitest";
import { computeCartItemLinePiasters, computeCartItemUnitPiasters, generatePin } from "./cart-math";
import type { SharedCartItem } from "@/domain/contracts";

function makeItem(
  overrides: Partial<SharedCartItem> = {},
): SharedCartItem {
  return {
    lineId: "line-1",
    dishId: "specialty-flat-white",
    dishSlug: "specialty-flat-white",
    nameEn: "Specialty Espresso / Flat White",
    nameAr: "اسبريسو / فلات وايت مختص",
    image: "/images/dish-flat-white.jpg",
    station: "bar",
    basePiasters: 11_000,
    requiredOption: {
      id: "cortado",
      labelEn: "Cortado",
      labelAr: "كورتادو",
      deltaPiasters: -1000,
    },
    extras: [],
    note: "",
    quantity: 2,
    ownerDinerId: "diner-1",
    ownerName: "Guest",
    ownerAvatarId: 0,
    ...overrides,
  };
}

describe("computeCartItemUnitPiasters", () => {
  it("applies negative catalog deltas instead of clamping them to zero", () => {
    expect(computeCartItemUnitPiasters(makeItem())).toBe(10_000);
    expect(computeCartItemLinePiasters(makeItem())).toBe(20_000);
  });

  it("clamps the final unit price at zero when deltas exceed the base price", () => {
    const item = makeItem({
      basePiasters: 1000,
      requiredOption: {
        id: "mini",
        labelEn: "Mini",
        labelAr: "ميني",
        deltaPiasters: -5000,
      },
    });
    expect(computeCartItemUnitPiasters(item)).toBe(0);
    expect(computeCartItemLinePiasters(item)).toBe(0);
  });
});

describe("generatePin", () => {
  it("always gives a 4-digit PIN", () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generatePin()).toMatch(/^[1-9]\d{3}$/);
    }
  });
});
