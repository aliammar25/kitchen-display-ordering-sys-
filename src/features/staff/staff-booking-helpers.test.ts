/** Tests for Staff booking helpers. */
import { describe, expect, it } from "vitest";
import type { StaffReservationDoc } from "@/data/api";
import { cairoLocalDateTimeToUtcMs } from "@/domain/reservation-engine";
import {
  getAvailableStaffTimeSlots,
  mergeStaffReservationSearch,
  shouldRunServerReservationLookup,
} from "./staff-booking-helpers";

function makeRes(id: string, code: string): StaffReservationDoc {
  return {
    _id: id,
    code,
    name: "Mona",
    phone: "01023456789",
    date: "2026-12-14",
    time: "8:00 PM",
    guests: 4,
    status: "confirmed",
    createdAtMs: 1000,
  };
}

describe("shouldRunServerReservationLookup", () => {
  it("triggers for booking codes and Egyptian mobile numbers", () => {
    expect(shouldRunServerReservationLookup("KR-1042")).toBe(true);
    expect(shouldRunServerReservationLookup("#kr-1042")).toBe(true);
    expect(shouldRunServerReservationLookup("010 2345 6789")).toBe(true);
    expect(shouldRunServerReservationLookup("+201023456789")).toBe(true);
  });

  it("skips short strings and plain guest name searches", () => {
    expect(shouldRunServerReservationLookup("")).toBe(false);
    expect(shouldRunServerReservationLookup("KR")).toBe(false);
    expect(shouldRunServerReservationLookup("Mona Ahmed")).toBe(false);
  });
});

describe("mergeStaffReservationSearch", () => {
  it("appends server-only matches without duplicating already listed rows", () => {
    const local = [makeRes("id-1", "KR-1001")];
    const server = [makeRes("id-1", "KR-1001"), makeRes("id-2", "KR-2002")];
    const merged = mergeStaffReservationSearch(local, server);
    expect(merged.map((row) => row.code)).toEqual(["KR-1001", "KR-2002"]);
  });

  it("returns local matches when server lookup has no results", () => {
    const local = [makeRes("id-1", "KR-1001")];
    expect(mergeStaffReservationSearch(local, undefined)).toEqual(local);
  });
});

describe("getAvailableStaffTimeSlots", () => {
  it("skips the 2-hour online lead time and allows the very next slot", () => {
    const nowMs = cairoLocalDateTimeToUtcMs("2026-12-14", 18 * 60 + 15)!;
    const slots = getAvailableStaffTimeSlots("2026-12-14", nowMs);
    expect(slots[0]?.value).toBe("6:30 PM");
    expect(slots.at(-1)?.value).toBe("11:30 PM");
  });

  it("offers every operating slot on a future date", () => {
    const nowMs = cairoLocalDateTimeToUtcMs("2026-12-14", 20 * 60)!;
    const slots = getAvailableStaffTimeSlots("2026-12-15", nowMs);
    expect(slots[0]?.value).toBe("12:00 PM");
    expect(slots.at(-1)?.value).toBe("11:30 PM");
  });
});
