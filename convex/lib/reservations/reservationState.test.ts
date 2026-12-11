import { describe, expect, it } from "vitest";
import {
  validateReservationTransition,
  validateStaffSeatReanchor,
} from "./reservationState";
import { BOOKING_GAP_MS, GRACE_PERIOD_MS } from "./reservationTime";

describe("validateReservationTransition", () => {
  const now = Date.UTC(2026, 11, 7, 16, 0, 0);
  const expiredGrace = now - 60_000;
  const futureGrace = now + 60_000;

  it("blocks seating or cancelling a confirmed reservation after its grace window expires", () => {
    const seatResult = validateReservationTransition({
      from: "confirmed",
      to: "seated",
      graceExpiresAtMs: expiredGrace,
      now,
    });
    expect(seatResult.ok).toBe(false);

    const cancelResult = validateReservationTransition({
      from: "confirmed",
      to: "cancelled",
      graceExpiresAtMs: expiredGrace,
      now,
    });
    expect(cancelResult.ok).toBe(false);
  });

  it("still allows reconciling an expired confirmed reservation to no_show", () => {
    const noShowResult = validateReservationTransition({
      from: "confirmed",
      to: "no_show",
      graceExpiresAtMs: expiredGrace,
      now,
    });
    expect(noShowResult).toEqual({ ok: true, needsReleaseJob: false });
  });

  it("allows seating and cancelling confirmed reservations within grace and blocks expired reinstatement", () => {
    expect(
      validateReservationTransition({
        from: "confirmed",
        to: "seated",
        graceExpiresAtMs: futureGrace,
        now,
      }),
    ).toEqual({ ok: true, needsReleaseJob: false });

    expect(
      validateReservationTransition({
        from: "no_show",
        to: "confirmed",
        graceExpiresAtMs: expiredGrace,
        now,
      }).ok,
    ).toBe(false);
  });

  it("refuses a no-show before the booking time, since the guest is not late yet", () => {
    const startsLater = now + GRACE_PERIOD_MS + 30 * 60_000;
    const early = validateReservationTransition({
      from: "confirmed",
      to: "no_show",
      graceExpiresAtMs: startsLater,
      now,
    });
    expect(early.ok).toBe(false);

    const lateButHeld = validateReservationTransition({
      from: "confirmed",
      to: "no_show",
      graceExpiresAtMs: futureGrace,
      now,
    });
    expect(lateButHeld.ok).toBe(true);
  });

  it("lets staff seat or cancel after grace, including seating a lapsed no-show, while still blocking expired reinstate", () => {
    expect(
      validateReservationTransition({
        from: "confirmed",
        to: "seated",
        graceExpiresAtMs: expiredGrace,
        now,
        actor: "staff",
      }),
    ).toEqual({ ok: true, needsReleaseJob: false });

    expect(
      validateReservationTransition({
        from: "no_show",
        to: "seated",
        graceExpiresAtMs: expiredGrace,
        now,
        actor: "staff",
      }),
    ).toEqual({ ok: true, needsReleaseJob: false });

    expect(
      validateReservationTransition({
        from: "confirmed",
        to: "cancelled",
        graceExpiresAtMs: expiredGrace,
        now,
        actor: "staff",
      }),
    ).toEqual({ ok: true, needsReleaseJob: false });

    expect(
      validateReservationTransition({
        from: "no_show",
        to: "confirmed",
        graceExpiresAtMs: expiredGrace,
        now,
        actor: "staff",
      }).ok,
    ).toBe(false);

    expect(
      validateReservationTransition({
        from: "no_show",
        to: "seated",
        graceExpiresAtMs: expiredGrace,
        now,
        actor: "guest",
      }).ok,
    ).toBe(false);

    expect(
      validateReservationTransition({
        from: "seated",
        to: "cancelled",
        graceExpiresAtMs: expiredGrace,
        now,
        actor: "staff",
      }).ok,
    ).toBe(false);
  });
});

describe("validateStaffSeatReanchor", () => {
  const now = Date.UTC(2026, 11, 7, 18, 0, 0);
  const stay90Ms = 90 * 60_000;

  it("keeps the booking on its assigned table without marking it moved", () => {
    expect(
      validateStaffSeatReanchor({
        targetTableNumber: "6",
        guests: 4,
        assignedTableNumbers: ["6"],
        now,
        nextBookingStartMs: null,
      }),
    ).toEqual({ ok: true, tableNumber: "6", zone: "indoor", moved: false });
  });

  it("moves a booking to a free table that fits the party with enough clearance", () => {
    expect(
      validateStaffSeatReanchor({
        targetTableNumber: "7",
        guests: 4,
        assignedTableNumbers: ["6"],
        now,
        nextBookingStartMs: now + stay90Ms + BOOKING_GAP_MS,
      }),
    ).toEqual({ ok: true, tableNumber: "7", zone: "indoor", moved: true });
  });

  it("rejects unknown, undersized, or conflicting tables", () => {
    const unknown = validateStaffSeatReanchor({
      targetTableNumber: "99",
      guests: 2,
      assignedTableNumbers: ["1"],
      now,
      nextBookingStartMs: null,
    });
    expect(unknown).toMatchObject({ ok: false, errorCode: "invalid_table" });

    const tooSmall = validateStaffSeatReanchor({
      targetTableNumber: "1",
      guests: 4,
      assignedTableNumbers: ["6"],
      now,
      nextBookingStartMs: null,
    });
    expect(tooSmall).toMatchObject({ ok: false, errorCode: "table_too_small" });

    const held = validateStaffSeatReanchor({
      targetTableNumber: "7",
      guests: 4,
      assignedTableNumbers: ["6"],
      now,
      nextBookingStartMs: null,
      heldByOtherBooking: true,
    });
    expect(held).toMatchObject({ ok: false, errorCode: "booking_conflict" });

    const laterConflict = validateStaffSeatReanchor({
      targetTableNumber: "7",
      guests: 4,
      assignedTableNumbers: ["6"],
      now,
      nextBookingStartMs: now + stay90Ms + BOOKING_GAP_MS - 60_000,
      nextBookingStartLabelEn: "9:30 PM",
      nextBookingStartLabelAr: "9:30 م",
    });
    expect(laterConflict).toMatchObject({ ok: false, errorCode: "booking_conflict" });
  });
});
