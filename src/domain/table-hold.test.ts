/** Tests for Table hold. */
import { describe, expect, it } from "vitest";
import type { TableReservation } from "@/domain/contracts";
import { getSeatingDurationMinutes } from "@/domain/reservation-time";
import { findMyHoldingReservation, isReservationHoldingNow } from "@/domain/table-hold";

const MIN = 60 * 1000;
const tonight8pm = Date.UTC(2026, 11, 12, 18, 0);
const tomorrow8pm = tonight8pm + 24 * 60 * MIN;

function booking(overrides: Partial<TableReservation>): TableReservation {
  return {
    id: "KR-AAAAAA",
    name: "Guest",
    phone: "01000000000",
    date: "2026-12-12",
    time: "8:00 PM",
    guests: 4,
    status: "confirmed",
    assignedTableNumbers: ["5"],
    startMs: tonight8pm,
    createdAtMs: 0,
    ...overrides,
  };
}

describe("isReservationHoldingNow", () => {
  it("holds from 30 minutes before the seating time to the end of the 20-minute grace", () => {
    const res = booking({});
    expect(isReservationHoldingNow(res, tonight8pm - 31 * MIN)).toBe(false);
    expect(isReservationHoldingNow(res, tonight8pm - 30 * MIN)).toBe(true);
    expect(isReservationHoldingNow(res, tonight8pm + 20 * MIN)).toBe(true);
    expect(isReservationHoldingNow(res, tonight8pm + 21 * MIN)).toBe(false);
  });

  it("never holds for cancelled, no-show or completed bookings", () => {
    for (const status of ["cancelled", "no_show", "completed"] as const) {
      expect(isReservationHoldingNow(booking({ status }), tonight8pm)).toBe(false);
    }
  });

  it("keeps a seated booking until its seating ends, like the server", () => {
    const res = booking({ status: "seated", endMs: tonight8pm + 150 * MIN });
    expect(isReservationHoldingNow(res, tonight8pm + 149 * MIN)).toBe(true);
    expect(isReservationHoldingNow(res, tonight8pm + 151 * MIN)).toBe(false);
  });

  it("never ends a seated hold before the party-size seating time", () => {
    const res = booking({ status: "seated", guests: 4, endMs: tonight8pm + 10 * MIN });
    const partyEnd = tonight8pm + getSeatingDurationMinutes(4) * MIN;
    expect(isReservationHoldingNow(res, partyEnd - MIN)).toBe(true);
    expect(isReservationHoldingNow(res, partyEnd + MIN)).toBe(false);
  });
});

describe("findMyHoldingReservation", () => {
  it("ignores my booking for the same table tomorrow while someone else holds it tonight", () => {
    const mine = [booking({ id: "KR-TOMORR", date: "2026-12-13", startMs: tomorrow8pm })];
    expect(findMyHoldingReservation(mine, "5", tonight8pm)).toBeUndefined();
  });

  it("picks tonight's booking when I hold the table now and also booked it tomorrow", () => {
    const mine = [
      booking({ id: "KR-TOMORR", startMs: tomorrow8pm }),
      booking({ id: "KR-TONITE" }),
    ];
    expect(findMyHoldingReservation(mine, "5", tonight8pm)?.id).toBe("KR-TONITE");
  });

  it("does not match a different table", () => {
    expect(findMyHoldingReservation([booking({})], "6", tonight8pm)).toBeUndefined();
  });
});
