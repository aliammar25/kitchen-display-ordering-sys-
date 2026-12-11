import { describe, expect, it } from "vitest";
import type { TableReservation } from "@/app/store/store-context";
import { selectLatestHomeReservation } from "./home-reservation-selection";

const NOW_MS = Date.UTC(2026, 11, 15, 14, 0, 0);

function makeBooking(overrides?: Partial<TableReservation>): TableReservation {
  return {
    id: "res-1",
    name: "Ahmed",
    phone: "01012345678",
    email: "ahmed@example.com",
    date: "2026-12-16",
    time: "8:00 PM",
    guests: 4,
    status: "confirmed",
    startMs: NOW_MS + 24 * 60 * 60 * 1000,
    endMs: NOW_MS + 26 * 60 * 60 * 1000,
    graceExpiresAtMs: NOW_MS + 24 * 60 * 60 * 1000 + 20 * 60 * 1000,
    createdAtMs: NOW_MS - 1000,
    ...overrides,
  };
}

describe("selectLatestHomeReservation", () => {
  it("shows optimistic justBooked before the live subscription emits it (and for anonymous guests)", () => {
    const justBooked = makeBooking();
    const selected = selectLatestHomeReservation({
      justBooked,
      seenJustBookedInLive: false,
      reservations: [],
      clockNowMs: NOW_MS,
    });
    expect(selected?.id).toBe("res-1");
  });

  it("drops justBooked when it was seen in live data and then disappears (cancelled or deleted)", () => {
    const justBooked = makeBooking({ id: "res-1" });
    const selected = selectLatestHomeReservation({
      justBooked,
      seenJustBookedInLive: true,
      reservations: [],
      clockNowMs: NOW_MS,
    });
    expect(selected).toBeUndefined();
  });

  it("falls through to the next upcoming booking when justBooked disappears or becomes completed", () => {
    const justBooked = makeBooking({ id: "res-1" });
    const other = makeBooking({ id: "res-2" });

    expect(
      selectLatestHomeReservation({
        justBooked,
        seenJustBookedInLive: true,
        reservations: [other],
        clockNowMs: NOW_MS,
      })?.id,
    ).toBe("res-2");

    expect(
      selectLatestHomeReservation({
        justBooked,
        seenJustBookedInLive: true,
        reservations: [makeBooking({ id: "res-1", status: "completed" }), other],
        clockNowMs: NOW_MS,
      })?.id,
    ).toBe("res-2");
  });

  it("drops an unseen justBooked once expired and picks the earliest upcoming booking", () => {
    const expired = makeBooking({
      id: "res-old",
      startMs: NOW_MS - 60 * 60 * 1000,
      endMs: NOW_MS - 10 * 60 * 1000,
      graceExpiresAtMs: NOW_MS - 40 * 60 * 1000,
    });
    const later = makeBooking({ id: "res-later", startMs: NOW_MS + 5 * 60 * 60 * 1000 });
    const sooner = makeBooking({ id: "res-sooner", startMs: NOW_MS + 2 * 60 * 60 * 1000 });

    expect(
      selectLatestHomeReservation({
        justBooked: expired,
        seenJustBookedInLive: false,
        reservations: [later, sooner],
        clockNowMs: NOW_MS,
      })?.id,
    ).toBe("res-sooner");
  });
});
