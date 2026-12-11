/** The caller's own booking today, so arrival can send a party to the right table. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { constantTimeEqual } from "../security/crypto";
import { cancelReleaseJobSafely } from "../reservations/reservationDb";
import { revokeNoShowStrike } from "../reservations/reservationTableUse";
import { getCairoServiceDayKey, isCairoVenueClosed } from "../core/venueTime";
import {
  getSeatingDurationMinutes,
  GRACE_PERIOD_MS,
  MAADI_FLOOR_TABLE_MAP,
  PRE_ARRIVAL_BLOCK_MS,
} from "../reservations/reservationEngine";
import { BOOKING_GAP_MS } from "../reservations/reservationTime";
import { loadNextBookingForTable } from "./nextBooking";

/** A party this late is still welcomed onto its own free table instead of losing it. */
export const LATE_ARRIVAL_RESCUE_MS = 60 * 60 * 1000;

/** The arrival window: from S-30 until an hour after the booking time. */
export function isInArrivalWindow(startMs: number, now: number): boolean {
  return now >= startMs - PRE_ARRIVAL_BLOCK_MS && now <= startMs + LATE_ARRIVAL_RESCUE_MS;
}

/**
 * The booking this caller owns (by code or signed-in member) that starts around now,
 * still confirmed or lapsed to no-show within the last hour. Null when there is none.
 */
export async function findCallerArrivalBooking(
  ctx: MutationCtx,
  params: {
    readonly memberId?: Id<"members">;
    readonly code: string;
    readonly now: number;
  },
): Promise<Doc<"reservations"> | null> {
  if (!params.memberId && params.code.length < 4) {
    return null;
  }
  const fromMs = params.now - LATE_ARRIVAL_RESCUE_MS;
  const toMs = params.now + PRE_ARRIVAL_BLOCK_MS;
  for (const status of ["confirmed", "no_show"] as const) {
    const rows = await ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q.eq("status", status).gte("startMs", fromMs).lte("startMs", toMs),
      )
      .take(200);
    for (const row of rows) {
      if (row.startMs === undefined) {
        continue;
      }
      if (getCairoServiceDayKey(row.startMs) !== getCairoServiceDayKey(params.now)) {
        continue;
      }
      const ownsByMember = Boolean(params.memberId && row.memberId === params.memberId);
      const ownsByCode =
        params.code.length >= 4 && constantTimeEqual(row.code.toUpperCase(), params.code);
      if (ownsByMember || ownsByCode) {
        return row;
      }
    }
  }
  return null;
}

/** Past the 20-min grace (lapsed or about to): the party is late but still welcome. */
export function isLateArrival(
  booking: Pick<Doc<"reservations">, "status" | "startMs" | "graceExpiresAtMs">,
  now: number,
): boolean {
  const startMs = booking.startMs ?? now;
  const graceExpiresAtMs = booking.graceExpiresAtMs ?? startMs + GRACE_PERIOD_MS;
  return booking.status === "no_show" || now > graceExpiresAtMs;
}

/**
 * Seat a late party on its own booking: a lapsed no-show becomes seated again and the
 * strike it cost the member (recorded at or after the booking time) is taken back.
 */
export async function seatLateArrival(
  ctx: MutationCtx,
  booking: Doc<"reservations">,
  now: number,
): Promise<void> {
  if (booking.status === "no_show") {
    await revokeNoShowStrike(ctx, booking);
  }
  await cancelReleaseJobSafely(ctx, booking.releaseJobId);
  await ctx.db.patch("reservations", booking._id, {
    status: "seated",
    releaseJobId: undefined,
    updatedAtMs: now,
  });
}

/**
 * Why a non-staff caller may not open this table: the venue is closed, or their own
 * booking (around now) is on another table. Null when nothing stops them here.
 */
export function arrivalRefusalFor(
  callerBooking: Pick<Doc<"reservations">, "startMs" | "assignedTableNumbers"> | null,
  tableNumber: string,
  now: number,
):
  | { readonly blockedReason: "venue_closed" }
  | { readonly blockedReason: "wrong_table"; readonly assignedTableNumbers: Array<string> }
  | null {
  if (isCairoVenueClosed(now)) {
    return { blockedReason: "venue_closed" };
  }
  const tables = callerBooking?.assignedTableNumbers ?? [];
  if (
    callerBooking?.startMs !== undefined &&
    tables.length > 0 &&
    !tables.includes(tableNumber) &&
    isInArrivalWindow(callerBooking.startMs, now)
  ) {
    return { blockedReason: "wrong_table", assignedTableNumbers: [...tables] };
  }
  return null;
}

/**
 * The caller booked this table, but another party's visit still holds it. They get a
 * clear message (staff already see the finish-up alert) instead of a stranger's PIN form.
 */
export async function isOwnBookedTableHeldByOthers(
  ctx: MutationCtx,
  params: {
    readonly memberId?: Id<"members">;
    readonly code: string;
    readonly tableNumber: string;
    readonly heldByReservationId?: Id<"reservations">;
    readonly now: number;
  },
): Promise<boolean> {
  const own = await findCallerArrivalBooking(ctx, params);
  return (
    own !== null &&
    params.heldByReservationId !== own._id &&
    (own.assignedTableNumbers ?? []).includes(params.tableNumber)
  );
}

/**
 * "Sit here instead": a booked party at a free table may move its booking here when the
 * table seats the whole party and no other booking needs it before they would finish.
 */
export async function canMoveBookingTo(
  ctx: MutationCtx,
  booking: Doc<"reservations">,
  tableNumber: string,
  now: number,
): Promise<boolean> {
  const seats = MAADI_FLOOR_TABLE_MAP.get(tableNumber)?.seats;
  if (seats === undefined || seats < booking.guests || (booking.assignedTableNumbers ?? []).length > 1) {
    return false;
  }
  const stayMs =
    (booking.seatingDurationMinutes ?? getSeatingDurationMinutes(booking.guests)) * 60 * 1000;
  const next = await loadNextBookingForTable(ctx, tableNumber, now, {
    excludeReservationId: booking._id,
  });
  return next === null || next.startMs >= now + stayMs + BOOKING_GAP_MS;
}

/** Move the booking onto the scanned table and seat it there; its old table is released. */
export async function moveBookingAndSeat(
  ctx: MutationCtx,
  booking: Doc<"reservations">,
  tableNumber: string,
  now: number,
): Promise<void> {
  if (isLateArrival(booking, now)) {
    await seatLateArrival(ctx, booking, now);
  } else {
    await cancelReleaseJobSafely(ctx, booking.releaseJobId);
  }
  await ctx.db.patch("reservations", booking._id, {
    assignedTableNumbers: [tableNumber],
    assignedZone: MAADI_FLOOR_TABLE_MAP.get(tableNumber)?.zone,
    status: "seated",
    releaseJobId: undefined,
    updatedAtMs: now,
  });
}
