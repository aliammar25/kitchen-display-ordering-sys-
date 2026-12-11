import { describe, expect, it } from "vitest";
import {
  clampPerkThreshold,
  DEFAULT_TABLE_PERK_THRESHOLD_PIASTERS,
  orderMenuValuePiasters,
  MAX_TABLE_PERK_THRESHOLD_PIASTERS,
  MIN_TABLE_PERK_THRESHOLD_PIASTERS,
  perkQuantityToGrant,
} from "./tablePerk";

const settings = {
  enabled: true,
  dishId: "sparkling-karkadeh-mint",
  thresholdPiasters: 65_000,
  maxPerTable: 1,
};
const dish = { soldOut: false, isArchived: false };
const order = (
  totalPiasters: number,
  extra?: {
    status?: string;
    paymentStatus?: string;
    tipPiasters?: number;
    complimentary?: boolean;
    quantity?: number;
  },
) => ({
  status: extra?.status ?? "new",
  paymentStatus: extra?.paymentStatus ?? "paid",
  totalPiasters,
  tipPiasters: extra?.tipPiasters ?? 0,
  items: [{ complimentary: extra?.complimentary, quantity: extra?.quantity }],
});

const shouldGrantTablePerk = (params: Parameters<typeof perkQuantityToGrant>[0]) =>
  perkQuantityToGrant(params) > 0;

describe("shouldGrantTablePerk", () => {
  it("grants once one order reaches the spend", () => {
    expect(
      shouldGrantTablePerk({ settings, dish, sessionOrders: [], orderMenuTotalPiasters: 65_000 }),
    ).toBe(true);
    expect(
      shouldGrantTablePerk({ settings, dish, sessionOrders: [], orderMenuTotalPiasters: 64_999 }),
    ).toBe(false);
  });

  it("counts earlier table orders but not tips or cancelled orders", () => {
    const sessionOrders = [
      order(40_000, { tipPiasters: 5000 }),
      order(90_000, { status: "cancelled" }),
    ];
    expect(
      shouldGrantTablePerk({ settings, dish, sessionOrders, orderMenuTotalPiasters: 29_999 }),
    ).toBe(false);
    expect(
      shouldGrantTablePerk({ settings, dish, sessionOrders, orderMenuTotalPiasters: 30_000 }),
    ).toBe(true);
  });

  it("does not count an unpaid hold, which can still be cancelled", () => {
    const sessionOrders = [order(60_000, { paymentStatus: "unpaid" })];
    expect(
      shouldGrantTablePerk({ settings, dish, sessionOrders, orderMenuTotalPiasters: 5000 }),
    ).toBe(false);
  });

  it("gives one perk per table, and again only if that order was cancelled", () => {
    const granted = [order(70_000, { complimentary: true })];
    expect(
      shouldGrantTablePerk({ settings, dish, sessionOrders: granted, orderMenuTotalPiasters: 70_000 }),
    ).toBe(false);
    const cancelled = [order(70_000, { complimentary: true, status: "cancelled" })];
    expect(
      shouldGrantTablePerk({ settings, dish, sessionOrders: cancelled, orderMenuTotalPiasters: 70_000 }),
    ).toBe(true);
  });

  it("skips the perk when it is off or the dish can't be served", () => {
    const base = { sessionOrders: [], orderMenuTotalPiasters: 100_000 };
    expect(shouldGrantTablePerk({ ...base, settings: { ...settings, enabled: false }, dish })).toBe(false);
    expect(shouldGrantTablePerk({ ...base, settings, dish: null })).toBe(false);
    expect(shouldGrantTablePerk({ ...base, settings, dish: { ...dish, soldOut: true } })).toBe(false);
    expect(shouldGrantTablePerk({ ...base, settings, dish: { ...dish, isArchived: true } })).toBe(false);
  });
});

describe("clampPerkThreshold", () => {
  it("keeps the spend inside the allowed range", () => {
    expect(clampPerkThreshold(1)).toBe(MIN_TABLE_PERK_THRESHOLD_PIASTERS);
    expect(clampPerkThreshold(99_999_999)).toBe(MAX_TABLE_PERK_THRESHOLD_PIASTERS);
    expect(clampPerkThreshold(Number.NaN)).toBe(DEFAULT_TABLE_PERK_THRESHOLD_PIASTERS);
    expect(clampPerkThreshold(50_000.4)).toBe(50_000);
  });
});

describe("perkQuantityToGrant with a cap above one", () => {
  const tiered = { ...settings, maxPerTable: 3 };

  it("gives one dish per threshold the table total reaches", () => {
    expect(
      perkQuantityToGrant({ settings: tiered, dish, sessionOrders: [], orderMenuTotalPiasters: 130_000 }),
    ).toBe(2);
  });

  it("never gives more than the cap", () => {
    expect(
      perkQuantityToGrant({ settings: tiered, dish, sessionOrders: [], orderMenuTotalPiasters: 1_000_000 }),
    ).toBe(3);
  });

  it("counts spend across orders, so splitting an order earns nothing extra", () => {
    const sessionOrders = [order(40_000), order(40_000, { complimentary: true, quantity: 1 })];
    // 80,000 so far earned 1 (already given); 50,000 more makes 130,000 = 2 earned.
    expect(
      perkQuantityToGrant({ settings: tiered, dish, sessionOrders, orderMenuTotalPiasters: 50_000 }),
    ).toBe(1);
    expect(
      perkQuantityToGrant({ settings: tiered, dish, sessionOrders, orderMenuTotalPiasters: 40_000 }),
    ).toBe(0);
  });

  it("counts the quantity already given, not just the orders", () => {
    const sessionOrders = [order(200_000, { complimentary: true, quantity: 3 })];
    expect(
      perkQuantityToGrant({ settings: tiered, dish, sessionOrders, orderMenuTotalPiasters: 200_000 }),
    ).toBe(0);
  });

  it("lets a cancelled order's free dishes be earned again", () => {
    const sessionOrders = [order(130_000, { status: "cancelled", complimentary: true, quantity: 2 })];
    expect(
      perkQuantityToGrant({ settings: tiered, dish, sessionOrders, orderMenuTotalPiasters: 65_000 }),
    ).toBe(1);
  });
});

describe("orderMenuValuePiasters", () => {
  it("counts food and drink only, without tip or a service charge", () => {
    expect(
      orderMenuValuePiasters({
        status: "new",
        totalPiasters: 80_000,
        tipPiasters: 5000,
        servicePiasters: 7000,
        items: [],
      }),
    ).toBe(68_000);
    expect(orderMenuValuePiasters(order(60_000, { tipPiasters: 6000 }))).toBe(54_000);
  });
});
