/** Tests for Cart line match. */
import { describe, expect, it } from "vitest";
import { cartLineMatches, extrasIdSignature, idListSignature } from "./cart-line-match";
import type { SharedCartItem } from "@/domain/contracts";

function line(overrides: Partial<SharedCartItem> = {}): SharedCartItem {
  return {
    lineId: "line-1",
    dishId: "dish-1",
    dishSlug: "dish-1",
    nameEn: "Dish",
    nameAr: "طبق",
    image: "",
    station: "cast-iron",
    basePiasters: 5000,
    requiredOption: { id: "opt-large", labelEn: "Large", labelAr: "كبير", deltaPiasters: 0 },
    extras: [{ id: "extra-cheese", labelEn: "Cheese", labelAr: "جبنة", deltaPiasters: 1000 }],
    note: "extra crispy",
    quantity: 2,
    ownerDinerId: "diner-a",
    ownerName: "Diner A",
    ownerAvatarId: 1,
    sharedWithTable: false,
    ...overrides,
  };
}

const key = {
  ownerDinerId: "diner-a",
  dishId: "dish-1",
  requiredOptionId: "opt-large",
  extrasIds: ["extra-cheese"],
  note: "extra crispy",
  sharedWithTable: false,
};

describe("cartLineMatches", () => {
  it("matches an identical line regardless of extras order", () => {
    expect(cartLineMatches(line(), key)).toBe(true);
    expect(
      cartLineMatches(line(), { ...key, extrasIds: ["extra-cheese", "extra-fries"] }),
    ).toBe(false);
    expect(
      cartLineMatches(
        line({
          extras: [
            { id: "extra-fries", labelEn: "Fries", labelAr: "بطاطس", deltaPiasters: 2000 },
            { id: "extra-cheese", labelEn: "Cheese", labelAr: "جبنة", deltaPiasters: 1000 },
          ],
        }),
        { ...key, extrasIds: ["extra-cheese", "extra-fries"] },
      ),
    ).toBe(true);
  });

  it("separates lines by owner, dish, option, note, and sharing", () => {
    expect(cartLineMatches(line(), { ...key, ownerDinerId: "diner-b" })).toBe(false);
    expect(cartLineMatches(line(), { ...key, dishId: "dish-2" })).toBe(false);
    expect(cartLineMatches(line(), { ...key, requiredOptionId: "opt-small" })).toBe(false);
    expect(cartLineMatches(line(), { ...key, note: "" })).toBe(false);
    expect(cartLineMatches(line({ note: "  extra crispy " }), key)).toBe(true);
    expect(cartLineMatches(line(), { ...key, sharedWithTable: true })).toBe(false);
  });

  it("builds a stable sorted signature from extras ids", () => {
    expect(extrasIdSignature([{ id: "b" }, { id: "a" }])).toBe("a,b");
    expect(extrasIdSignature([])).toBe("");
    expect(idListSignature(["b", "a"])).toBe("a,b");
  });
});
