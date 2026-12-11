import { describe, expect, it } from "vitest";
import type { Doc } from "../../_generated/dataModel";
import { arrivalRefusalFor, isInArrivalWindow, isLateArrival, LATE_ARRIVAL_RESCUE_MS } from "./arrivalBooking";

const MINUTE_MS = 60 * 1000;
// 2026-12-13 19:00 Cairo (17:00 UTC): the venue is open.
const now = Date.UTC(2026, 11, 13, 17, 0);

type BookingSlice = Pick<
  Doc<"reservations">,
  "status" | "startMs" | "graceExpiresAtMs" | "assignedTableNumbers"
>;

function booking(overrides: Partial<BookingSlice>): BookingSlice {
  return {
    status: "confirmed",
    startMs: now + 15 * MINUTE_MS,
    graceExpiresAtMs: undefined,
    assignedTableNumbers: ["5"],
    ...overrides,
  };
}

describe("arrival rules", () => {
  it("opens the window 30 min before and keeps it an hour after", () => {
    const startMs = now;
    expect(isInArrivalWindow(startMs, startMs - 31 * MINUTE_MS)).toBe(false);
    expect(isInArrivalWindow(startMs, startMs - 30 * MINUTE_MS)).toBe(true);
    expect(isInArrivalWindow(startMs, startMs + LATE_ARRIVAL_RESCUE_MS)).toBe(true);
    expect(isInArrivalWindow(startMs, startMs + LATE_ARRIVAL_RESCUE_MS + 1)).toBe(false);
  });

  it("sends a party to its own table when it scans another one", () => {
    expect(arrivalRefusalFor(booking({}), "6", now)).toEqual({
      blockedReason: "wrong_table",
      assignedTableNumbers: ["5"],
    });
    expect(arrivalRefusalFor(booking({}), "5", now)).toBeNull();
  });

  it("lets a guest with a booking much later sit elsewhere for now", () => {
    expect(arrivalRefusalFor(booking({ startMs: now + 3 * 60 * MINUTE_MS }), "6", now)).toBeNull();
  });

  it("treats a lapsed or past-grace booking as a late arrival", () => {
    expect(isLateArrival(booking({ status: "no_show", startMs: now - 25 * MINUTE_MS }), now)).toBe(true);
    expect(isLateArrival(booking({ startMs: now - 25 * MINUTE_MS }), now)).toBe(true);
    expect(isLateArrival(booking({ startMs: now - 10 * MINUTE_MS }), now)).toBe(false);
  });
});
