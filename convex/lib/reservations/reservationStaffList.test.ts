import { describe, expect, it } from "vitest";
import {
  canReadReservationContact,
  orderStaffReservations,
  parseStaffReservationLookup,
  redactReservationContact,
  type StaffReservationSortRow,
} from "./reservationStaffList";

const booking = {
  code: "KR-1042",
  name: "Mona",
  phone: "01012345678",
  email: "mona@example.com",
  guests: 4,
};

describe("canReadReservationContact", () => {
  it("lets cashier and admin read contact details, but not floor staff", () => {
    expect(canReadReservationContact("cashier")).toBe(true);
    expect(canReadReservationContact("admin")).toBe(true);
    expect(canReadReservationContact("floor")).toBe(false);
  });
});

describe("redactReservationContact", () => {
  it("strips phone and email for floor while keeping the booking itself", () => {
    const row = redactReservationContact(booking, false);
    expect(row.phone).toBe("");
    expect(row.email).toBeUndefined();
    expect(row).toMatchObject({ code: "KR-1042", name: "Mona", guests: 4 });
  });

  it("leaves a cashier's row exactly as it was", () => {
    expect(redactReservationContact(booking, true)).toEqual(booking);
  });

  it("never edits the row it was handed", () => {
    redactReservationContact(booking, false);
    expect(booking.phone).toBe("01012345678");
    expect(booking.email).toBe("mona@example.com");
  });
});

function makeSortRow(
  id: string,
  date: string,
  status: StaffReservationSortRow["status"],
  startMs: number,
): StaffReservationSortRow {
  return {
    _id: id,
    date,
    status,
    startMs,
    createdAtMs: startMs - 60_000,
  };
}

describe("orderStaffReservations", () => {
  it("sorts tonight and upcoming confirmed/seated rows ascending before the past tail", () => {
    const tonightEarly = makeSortRow("tonight-7pm", "2026-12-14", "confirmed", 1000);
    const tonightLate = makeSortRow("tonight-9pm", "2026-12-14", "seated", 2000);
    const nextWeek = makeSortRow("next-week", "2026-12-21", "confirmed", 5000);
    const pastOlder = makeSortRow("past-older", "2026-12-10", "completed", 100);
    const pastNewer = makeSortRow("past-newer", "2026-12-13", "cancelled", 500);

    const ordered = orderStaffReservations(
      [nextWeek, tonightLate, tonightEarly],
      [pastOlder, pastNewer],
      2,
    );

    expect(ordered.map((r) => r._id)).toEqual([
      "tonight-7pm",
      "tonight-9pm",
      "next-week",
      "past-newer",
      "past-older",
    ]);
  });

  it("caps the past tail while keeping every active upcoming booking", () => {
    const active = [makeSortRow("a1", "2026-12-14", "confirmed", 1000)];
    const past = [
      makeSortRow("p1", "2026-12-10", "completed", 100),
      makeSortRow("p2", "2026-12-11", "no_show", 200),
      makeSortRow("p3", "2026-12-12", "cancelled", 300),
    ];

    const ordered = orderStaffReservations(active, past, 2);
    expect(ordered.map((r) => r._id)).toEqual(["a1", "p3", "p2"]);
  });

  it("deduplicates rows across buckets with active rows winning", () => {
    const active = [makeSortRow("dup", "2026-12-14", "confirmed", 1000)];
    const past = [makeSortRow("dup", "2026-12-14", "cancelled", 1000)];

    const ordered = orderStaffReservations(active, past, 10);
    expect(ordered).toHaveLength(1);
    expect(ordered[0]?.status).toBe("confirmed");
  });
});

describe("parseStaffReservationLookup", () => {
  it("normalizes booking codes with or without leading # and spaces", () => {
    expect(parseStaffReservationLookup(" #kr-1042 ")).toEqual({
      code: "KR-1042",
      phone: null,
    });
  });

  it("normalizes Egyptian mobile numbers with country code or spaces", () => {
    expect(parseStaffReservationLookup("+20 10 2345 6789")).toEqual({
      code: null,
      phone: "01023456789",
    });
    expect(parseStaffReservationLookup("010 2345 6789")).toEqual({
      code: null,
      phone: "01023456789",
    });
  });

  it("ignores short or name-only fragments", () => {
    expect(parseStaffReservationLookup("ab")).toEqual({
      code: null,
      phone: null,
    });
    expect(parseStaffReservationLookup("Mona Ahmed")).toEqual({
      code: null,
      phone: null,
    });
  });
});
