import { describe, expect, it } from "vitest";
import {
  CAIRO_GRACE_END_MINUTES,
  CAIRO_SERVICE_DAY_ROLLOVER_MINUTES,
  getCairoServiceDayKey,
  getCairoServiceDayStartUtcMs,
  isCairoVenueClosed,
} from "./venueTime";
import { getCairoServiceDayStartUtcMs as getStartFromOrderDb } from "../orders/orderDb";
import { getCairoServiceDayKey as getKeyFromTableHelpers } from "../tables/tableHelpers";

const cairo = (stamp: string): number => Date.parse(stamp);

describe("Cairo service-day definition (01:30 rollover)", () => {
  it("rolls the service day over at the 01:30 grace end, not at 04:00", () => {
    expect(CAIRO_SERVICE_DAY_ROLLOVER_MINUTES).toBe(CAIRO_GRACE_END_MINUTES);
    expect(CAIRO_GRACE_END_MINUTES).toBe(90);

    // Before 01:30 the previous evening's service is still the active day.
    expect(getCairoServiceDayKey(cairo("2026-11-27T01:00:00+02:00"))).toBe(
      "2026-11-26",
    );
    expect(getCairoServiceDayKey(cairo("2026-11-27T01:29:00+02:00"))).toBe(
      "2026-11-26",
    );

    // From 01:30 a new service day has begun, including 02:00-04:00.
    for (const stamp of [
      "2026-11-27T01:30:00+02:00",
      "2026-11-27T02:00:00+02:00",
      "2026-11-27T03:59:00+02:00",
      "2026-11-27T04:00:00+02:00",
      "2026-11-27T12:00:00+02:00",
    ]) {
      expect(getCairoServiceDayKey(cairo(stamp))).toBe("2026-11-27");
    }
  });

  it("starts each service day at 01:30 Cairo on its calendar date", () => {
    expect(
      getCairoServiceDayStartUtcMs(cairo("2026-11-27T01:00:00+02:00")),
    ).toBe(cairo("2026-11-26T01:30:00+02:00"));
    expect(
      getCairoServiceDayStartUtcMs(cairo("2026-11-27T01:29:00+02:00")),
    ).toBe(cairo("2026-11-26T01:30:00+02:00"));
    expect(
      getCairoServiceDayStartUtcMs(cairo("2026-11-27T01:30:00+02:00")),
    ).toBe(cairo("2026-11-27T01:30:00+02:00"));
    expect(
      getCairoServiceDayStartUtcMs(cairo("2026-11-27T03:30:00+02:00")),
    ).toBe(cairo("2026-11-27T01:30:00+02:00"));
    expect(
      getCairoServiceDayStartUtcMs(cairo("2026-11-27T23:30:00+02:00")),
    ).toBe(cairo("2026-11-27T01:30:00+02:00"));
  });

  it("treats 01:30-11:59 Cairo as closed and 12:00-01:29 Cairo as open/grace", () => {
    expect(isCairoVenueClosed(cairo("2026-11-27T01:00:00+02:00"))).toBe(false);
    expect(isCairoVenueClosed(cairo("2026-11-27T01:29:00+02:00"))).toBe(false);
    expect(isCairoVenueClosed(cairo("2026-11-27T01:30:00+02:00"))).toBe(true);
    expect(isCairoVenueClosed(cairo("2026-11-27T04:00:00+02:00"))).toBe(true);
    expect(isCairoVenueClosed(cairo("2026-11-27T11:59:00+02:00"))).toBe(true);
    expect(isCairoVenueClosed(cairo("2026-11-27T12:00:00+02:00"))).toBe(false);
    expect(isCairoVenueClosed(cairo("2026-11-27T23:59:00+02:00"))).toBe(false);
  });

  it("is the single definition shared by the cashier board and table sweeper", () => {
    // orderDb (cashier board/admin overview) and tableHelpers (session
    // sweeper) re-export these exact functions from venueTime.
    expect(getStartFromOrderDb).toBe(getCairoServiceDayStartUtcMs);
    expect(getKeyFromTableHelpers).toBe(getCairoServiceDayKey);

    for (const stamp of [
      "2026-11-27T01:00:00+02:00",
      "2026-11-27T01:30:00+02:00",
      "2026-11-27T04:00:00+02:00",
      "2026-11-27T12:00:00+02:00",
    ]) {
      const now = cairo(stamp);
      const start = getStartFromOrderDb(now);
      expect(start).toBeLessThanOrEqual(now);
      expect(now - start).toBeLessThan(24 * 60 * 60 * 1000);
      // The service-day start itself falls on the same service day.
      expect(getKeyFromTableHelpers(start)).toBe(
        getKeyFromTableHelpers(now),
      );
    }
  });
});
