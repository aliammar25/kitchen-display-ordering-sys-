/** Decides which of a guest's own bookings is the one holding a table on the floor plan right now. */
import type { TableReservation } from "@/domain/contracts";
import {
  getSeatingDurationMinutes,
  GRACE_PERIOD_MS,
  MAX_SEATING_DURATION_MS,
  PRE_ARRIVAL_BLOCK_MS,
} from "@/domain/reservation-time";

export function isReservationHoldingNow(
  reservation: TableReservation,
  nowMs: number,
): boolean {
  if (reservation.startMs === undefined) {
    return false;
  }
  const holdStartMs = reservation.startMs - PRE_ARRIVAL_BLOCK_MS;
  let holdEndMs: number;
  if (reservation.status === "confirmed") {
    holdEndMs = reservation.graceExpiresAtMs ?? reservation.startMs + GRACE_PERIOD_MS;
  } else if (reservation.status === "seated") {
    holdEndMs = Math.max(
      reservation.endMs ?? reservation.startMs + MAX_SEATING_DURATION_MS,
      reservation.startMs + getSeatingDurationMinutes(reservation.guests) * 60 * 1000,
    );
  } else {
    return false;
  }
  return nowMs >= holdStartMs && nowMs <= holdEndMs;
}

/** The signed-in guest's booking that holds `tableNumber` right now, if any. */
export function findMyHoldingReservation(
  reservations: ReadonlyArray<TableReservation>,
  tableNumber: string,
  nowMs: number,
): TableReservation | undefined {
  return reservations.find(
    (r) =>
      r.assignedTableNumbers?.includes(tableNumber) === true &&
      isReservationHoldingNow(r, nowMs),
  );
}
