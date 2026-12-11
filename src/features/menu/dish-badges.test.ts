/** Tests for Dish badges. */
import { describe, expect, it } from "vitest";
import { getDishBadge } from "./dish-badges";

describe("getDishBadge", () => {
  it("prefers the signature badge when a dish is also spicy", () => {
    expect(getDishBadge({ tags: ["spicy", "signature"] })).toEqual({
      labelEn: "Bestseller",
      labelAr: "الأكثر طلبًا",
      tone: "signature",
    });
  });

  it("falls back to the spicy badge", () => {
    expect(getDishBadge({ tags: ["spicy"] })).toEqual({
      labelEn: "Spicy",
      labelAr: "سبايسي",
      tone: "spicy",
    });
  });

  it("surfaces the charcoal badge", () => {
    expect(getDishBadge({ tags: ["charcoal"] })?.tone).toBe("charcoal");
  });

  it("surfaces the keto badge before gluten-free", () => {
    expect(getDishBadge({ tags: ["gluten-free", "keto"] })?.tone).toBe("keto");
  });

  it("surfaces the gluten-free badge", () => {
    expect(getDishBadge({ tags: ["gluten-free"] })?.tone).toBe("gluten-free");
  });

  it("surfaces the vegetarian badge", () => {
    expect(getDishBadge({ tags: ["vegetarian"] })).toEqual({
      labelEn: "Vegetarian",
      labelAr: "نباتي",
      tone: "vegetarian",
    });
  });

  it("surfaces the high-protein badge", () => {
    expect(getDishBadge({ tags: ["high-protein"] })?.tone).toBe("high-protein");
  });

  it("surfaces the sharing badge", () => {
    expect(getDishBadge({ tags: ["sharing"] })?.tone).toBe("sharing");
  });

  it("returns nothing when a dish has no tags", () => {
    expect(getDishBadge({ tags: [] })).toBeNull();
  });
});