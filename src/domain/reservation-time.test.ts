/** Tests for Reservation time. */
import { describe, expect, it } from "vitest";
import {
  getEffectiveReservationStatus,
  isReservationUpcoming,
  resolveReservationTiming,
} from "./reservation-time";

describe("reservation-time legacy expiration helpers", () => {
  const nowMs = Date.UTC(2026, 11, 7, 16, 0, 0);

  it("derives timing for legacy rows missing startMs and marks past-grace confirmed rows as no_show", () => {
    const legacyPast = {
      status: "confirmed" as const,
      date: "2026-11-23",
      time: "8:00 PM",
      guests: 4,
    };

    const timing = resolveReservationTiming(legacyPast);
    expect(timing).not.toBeNull();
    expect(timing!.graceExpiresAtMs).toBeLessThan(nowMs);
    expect(getEffectiveReservationStatus(legacyPast, nowMs)).toBe("no_show");
    expect(isReservationUpcoming(legacyPast, nowMs)).toBe(false);
  });

  it("keeps future confirmed reservations active and upcoming", () => {
    const futureBooking = {
      status: "confirmed" as const,
      date: "2026-12-08",
      time: "8:00 PM",
      guests: 4,
    };

    expect(getEffectiveReservationStatus(futureBooking, nowMs)).toBe(
      "confirmed",
    );
    expect(isReservationUpcoming(futureBooking, nowMs)).toBe(true);
  });

  it("trusts the server for stored rows and keeps a lapsed booking visible for the late-arrival hour", () => {
    const startMs = nowMs - 30 * 60 * 1000;
    const stored = {
      status: "confirmed" as const,
      date: "2026-12-07",
      time: "5:30 PM",
      guests: 2,
      startMs,
      graceExpiresAtMs: startMs + 20 * 60 * 1000,
    };
    expect(getEffectiveReservationStatus(stored, nowMs)).toBe("confirmed");
    const lapsed = { ...stored, status: "no_show" as const };
    expect(isReservationUpcoming(lapsed, nowMs)).toBe(true);
    expect(isReservationUpcoming(lapsed, startMs + 61 * 60 * 1000)).toBe(false);
  });
});
