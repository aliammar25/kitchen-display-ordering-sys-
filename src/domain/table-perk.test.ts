/** Tests for Table perk. */
import { describe, expect, it } from "vitest";
import {
  buildComplimentaryLine,
  getTablePerkStatus,
  perkQuantityForOrder,
  validateTablePerkSettings,
  type TablePerkConfig,
} from "./table-perk";

const perk: TablePerkConfig = {
  enabled: true,
  dishId: "sparkling-karkadeh-mint",
  thresholdPiasters: 65_000,
  dishNameEn: "Sparkling Karkadeh Mint",
  dishNameAr: "كركديه فوار بالنعناع",
  available: true,
};
const order = (
  id: string,
  totalPiasters: number,
  extra?: {
    status?: "new" | "cancelled";
    paymentStatus?: "paid" | "unpaid";
    complimentary?: boolean;
    quantity?: number;
  },
) => ({
  id,
  status: extra?.status ?? ("new" as const),
  paymentStatus: extra?.paymentStatus ?? ("paid" as const),
  totalPiasters,
  tipPiasters: 0,
  items: [{ complimentary: extra?.complimentary, quantity: extra?.quantity ?? 1 }],
});

describe("getTablePerkStatus", () => {
  it("shows progress toward the spend, counting earlier table orders", () => {
    const status = getTablePerkStatus({
      perk,
      sessionOrders: [order("a", 20_000)],
      bagTotalPiasters: 25_000,
    });
    expect(status).toEqual({
      kind: "progress",
      remainingPiasters: 20_000,
      ratio: 45_000 / 65_000,
      grantedCount: 0,
    });
  });

  it("says the bag earns the perk once the spend is reached", () => {
    expect(getTablePerkStatus({ perk, sessionOrders: [], bagTotalPiasters: 65_000 }).kind).toBe("earned");
  });

  it("says the perk was already sent when a live order has it", () => {
    const status = getTablePerkStatus({
      perk,
      sessionOrders: [order("KR-1", 70_000, { complimentary: true })],
      bagTotalPiasters: 0,
    });
    expect(status).toEqual({ kind: "granted", ticketCode: "KR-1" });
  });

  it("hides the offer when the perk is off or the dish is unavailable", () => {
    expect(getTablePerkStatus({ perk: null, sessionOrders: [], bagTotalPiasters: 0 }).kind).toBe("hidden");
    expect(
      getTablePerkStatus({ perk: { ...perk, enabled: false }, sessionOrders: [], bagTotalPiasters: 0 }).kind,
    ).toBe("hidden");
    expect(
      getTablePerkStatus({ perk: { ...perk, available: false }, sessionOrders: [], bagTotalPiasters: 0 }).kind,
    ).toBe("hidden");
  });
});

const orderEarnsTablePerk = (params: Parameters<typeof perkQuantityForOrder>[0]) =>
  perkQuantityForOrder(params) > 0;

describe("orderEarnsTablePerk", () => {
  it("matches the server rule: once per table, back if that order was cancelled", () => {
    expect(orderEarnsTablePerk({ perk, sessionOrders: [], orderMenuTotalPiasters: 65_000 })).toBe(true);
    expect(
      orderEarnsTablePerk({
        perk,
        sessionOrders: [order("a", 70_000, { complimentary: true })],
        orderMenuTotalPiasters: 70_000,
      }),
    ).toBe(false);
    expect(
      orderEarnsTablePerk({
        perk,
        sessionOrders: [order("a", 70_000, { complimentary: true, status: "cancelled" })],
        orderMenuTotalPiasters: 70_000,
      }),
    ).toBe(true);
  });
});

describe("buildComplimentaryLine", () => {
  it("adds a free line that goes to the dish's station", () => {
    const line = buildComplimentaryLine({ id: "x", nameEn: "X", nameAr: "اكس", station: "bar" });
    expect(line).toMatchObject({ dishId: "x", quantity: 1, lineTotalPiasters: 0, station: "bar", complimentary: true });
  });
});

describe("validateTablePerkSettings", () => {
  const dishes = [{ id: "a" }, { id: "b", isArchived: true }];
  it("accepts a dish on the menu and a spend in range", () => {
    expect(validateTablePerkSettings({ enabled: true, dishId: "a", thresholdPiasters: 50_000 }, dishes)).toEqual({ ok: true });
  });
  it("rejects archived or unknown dishes and out-of-range spends", () => {
    expect(validateTablePerkSettings({ enabled: true, dishId: "b", thresholdPiasters: 50_000 }, dishes).ok).toBe(false);
    expect(validateTablePerkSettings({ enabled: true, dishId: "zz", thresholdPiasters: 50_000 }, dishes).ok).toBe(false);
    expect(validateTablePerkSettings({ enabled: true, dishId: "a", thresholdPiasters: 9000 }, dishes).ok).toBe(false);
  });
});

describe("tiered perk (maxPerTable above one)", () => {
  const tiered: TablePerkConfig = { ...perk, maxPerTable: 3 };

  it("shows how many free dishes this bag adds", () => {
    expect(getTablePerkStatus({ perk: tiered, sessionOrders: [], bagTotalPiasters: 130_000 })).toEqual({
      kind: "earned",
      quantity: 2,
    });
  });

  it("shows progress to the next free dish after one is given", () => {
    const status = getTablePerkStatus({
      perk: tiered,
      sessionOrders: [order("KR-1", 70_000, { complimentary: true })],
      bagTotalPiasters: 20_000,
    });
    expect(status).toEqual({
      kind: "progress",
      remainingPiasters: 40_000,
      ratio: 25_000 / 65_000,
      grantedCount: 1,
    });
  });

  it("is granted once the cap is reached", () => {
    const status = getTablePerkStatus({
      perk: tiered,
      sessionOrders: [order("KR-9", 200_000, { complimentary: true, quantity: 3 })],
      bagTotalPiasters: 100_000,
    });
    expect(status).toEqual({ kind: "granted", ticketCode: "KR-9" });
  });

  it("matches the server: spend counts across orders, capped", () => {
    expect(
      perkQuantityForOrder({
        perk: tiered,
        sessionOrders: [order("KR-1", 70_000, { complimentary: true })],
        orderMenuTotalPiasters: 60_000,
      }),
    ).toBe(1);
    expect(
      perkQuantityForOrder({ perk: tiered, sessionOrders: [], orderMenuTotalPiasters: 9_000_000 }),
    ).toBe(3);
  });

  it("rejects a cap outside 1 to 10", () => {
    const dishes = [{ id: perk.dishId }];
    expect(validateTablePerkSettings({ ...perk, maxPerTable: 0 }, dishes).ok).toBe(false);
    expect(validateTablePerkSettings({ ...perk, maxPerTable: 11 }, dishes).ok).toBe(false);
    expect(validateTablePerkSettings({ ...perk, maxPerTable: 4 }, dishes).ok).toBe(true);
  });

  it("rejects a cap that is not a whole number", () => {
    const dishes = [{ id: perk.dishId }];
    expect(validateTablePerkSettings({ ...perk, maxPerTable: 2.5 }, dishes).ok).toBe(false);
  });
});
