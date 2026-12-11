/** The next confirmed booking on a table and its finish-by (start - 20 min). */
import type { Doc, Id } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { getCairoServiceDayKey } from "../core/venueTime";
import {
  formatUtcMsToCairoTimeLabel,
  GRACE_PERIOD_MS,
} from "../reservations/reservationEngine";
import { FINISH_BEFORE_BOOKING_MS } from "./visitIdle";

export interface NextBookingForTable {
  readonly reservationId: Id<"reservations">;
  readonly startMs: number;
  readonly finishByMs: number;
  readonly startLabel: string;
  readonly name: string;
  readonly guests: number;
  readonly phone: string;
  readonly specialRequest?: string;
}

const SEARCH_AHEAD_MS = 36 * 60 * 60 * 1000;

export type ConfirmedBookingWindow = ReadonlyArray<Doc<"reservations">>;

/** Every confirmed booking that could still hold a table: load once, pick per table. */
export async function loadConfirmedBookingWindow(
  ctx: QueryCtx,
  now: number,
): Promise<ConfirmedBookingWindow> {
  return await ctx.db
    .query("reservations")
    .withIndex("by_status_and_start", (q) =>
      q
        .eq("status", "confirmed")
        .gte("startMs", now - GRACE_PERIOD_MS)
        .lte("startMs", now + SEARCH_AHEAD_MS),
    )
    .take(200);
}

export interface NextBookingOptions {
  readonly excludeReservationId?: Id<"reservations">;
  readonly onlyToday?: boolean;
}

export function pickNextBookingForTable(
  candidates: ConfirmedBookingWindow,
  tableNumber: string,
  now: number,
  options?: NextBookingOptions,
): NextBookingForTable | null {
  let earliest: NextBookingForTable | null = null;
  for (const res of candidates) {
    if (res.startMs === undefined) {
      continue;
    }
    if (options?.excludeReservationId && res._id === options.excludeReservationId) {
      continue;
    }
    if (!res.assignedTableNumbers?.includes(tableNumber)) {
      continue;
    }
    // Past its no-show grace and never seated: the booking no longer holds the table.
    const graceExpiresAtMs = res.graceExpiresAtMs ?? res.startMs + GRACE_PERIOD_MS;
    if (now > graceExpiresAtMs) {
      continue;
    }
    if (
      options?.onlyToday &&
      getCairoServiceDayKey(res.startMs) !== getCairoServiceDayKey(now)
    ) {
      continue;
    }
    if (earliest === null || res.startMs < earliest.startMs) {
      earliest = {
        reservationId: res._id,
        startMs: res.startMs,
        finishByMs: res.startMs - FINISH_BEFORE_BOOKING_MS,
        startLabel: formatUtcMsToCairoTimeLabel(res.startMs, false),
        name: res.name,
        guests: res.guests,
        phone: res.phone,
        specialRequest: res.specialRequest?.trim() || undefined,
      };
    }
  }
  return earliest;
}

export async function loadNextBookingForTable(
  ctx: QueryCtx,
  tableNumber: string,
  now: number,
  options?: NextBookingOptions,
): Promise<NextBookingForTable | null> {
  return pickNextBookingForTable(
    await loadConfirmedBookingWindow(ctx, now),
    tableNumber,
    now,
    options,
  );
}
