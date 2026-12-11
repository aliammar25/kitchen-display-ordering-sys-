import { describe, expect, it } from "vitest";
import {
  CAIRO_GRACE_END_MINUTES,
  CAIRO_OPEN_HOUR,
  CAIRO_SERVICE_TIME_ZONE,
  isCairoVenueClosed,
  mergeMigratedSplitShares,
} from "./tableHelpers";

describe("tableHelpers session expiry & Cairo service policy", () => {
  it("matches the unified 4h expiry and Cairo 12:00 PM - 01:30 AM close-grace policy", () => {
    expect(CAIRO_SERVICE_TIME_ZONE).toBe("Africa/Cairo");
    expect(CAIRO_OPEN_HOUR).toBe(12);
    expect(CAIRO_GRACE_END_MINUTES).toBe(90);
  });

  it("treats 01:15 AM Cairo as open grace and 01:30 AM / 11:24 AM Cairo as closed", () => {
    expect(isCairoVenueClosed(Date.parse("2026-11-27T01:15:00+02:00"))).toBe(
      false,
    );
    expect(isCairoVenueClosed(Date.parse("2026-11-27T01:30:00+02:00"))).toBe(
      true,
    );
    expect(isCairoVenueClosed(Date.parse("2026-11-26T11:24:00+02:00"))).toBe(
      true,
    );
    expect(isCairoVenueClosed(Date.parse("2026-11-26T12:00:00+02:00"))).toBe(
      false,
    );
  });
});

describe("mergeMigratedSplitShares", () => {
  it("rewrites oldDinerId to newDinerId when newDinerId has no existing share", () => {
    const shares = [
      { dinerId: "old", amountPiasters: 10_000, paid: false },
      { dinerId: "other", amountPiasters: 15_000, paid: true },
    ];
    expect(mergeMigratedSplitShares(shares, "old", "new")).toEqual([
      { dinerId: "new", amountPiasters: 10_000, paid: false },
      { dinerId: "other", amountPiasters: 15_000, paid: true },
    ]);
  });

  it("coalesces two clean unpaid shares for old and new diner ids without duplicating", () => {
    const shares = [
      { dinerId: "old", amountPiasters: 10_000, paid: false },
      { dinerId: "new", amountPiasters: 5000, paid: false },
      { dinerId: "other", amountPiasters: 12_000, paid: false },
    ];
    expect(mergeMigratedSplitShares(shares, "old", "new")).toEqual([
      { dinerId: "new", amountPiasters: 15_000, paid: false },
      { dinerId: "other", amountPiasters: 12_000, paid: false },
    ]);
  });

  it("never drops a paid or Stripe-held share when both diners have shares", () => {
    const withPiOnOld = [
      { dinerId: "old", amountPiasters: 10_000, paid: false, stripePaymentIntentId: "pi_1" },
      { dinerId: "new", amountPiasters: 5000, paid: false },
    ];
    expect(mergeMigratedSplitShares(withPiOnOld, "old", "new")).toEqual(withPiOnOld);

    const withPaidOnNew = [
      { dinerId: "old", amountPiasters: 10_000, paid: false },
      { dinerId: "new", amountPiasters: 5000, paid: true },
    ];
    expect(mergeMigratedSplitShares(withPaidOnNew, "old", "new")).toEqual(withPaidOnNew);

    const withHoldStatus = [
      { dinerId: "old", amountPiasters: 10_000, paid: false, holdStatus: "authorized" },
      { dinerId: "new", amountPiasters: 5000, paid: false },
    ];
    expect(mergeMigratedSplitShares(withHoldStatus, "old", "new")).toEqual(withHoldStatus);
  });
});
