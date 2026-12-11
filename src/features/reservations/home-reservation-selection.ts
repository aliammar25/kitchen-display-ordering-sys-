/** Pure date/label formatting and latest-booking selection for the home reservation card. */
import type { TableReservation } from "@/app/store/store-context";
import { OPERATING_TIME_SLOTS } from "@/domain/reservation-engine";
import {
  isReservationUpcoming,
  resolveReservationTiming,
} from "@/domain/reservation-time";

export function parseIsoDateToLocal(iso: string): Date {
  const parts = iso.split("-").map((part) => Number.parseInt(part, 10));
  const year = parts[0] || new Date().getFullYear();
  const month = (parts[1] || 1) - 1;
  const day = parts[2] || 1;
  const d = new Date(year, month, day);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function formatReadableBookingDate(iso: string, isAr: boolean): string {
  const dateObj = parseIsoDateToLocal(iso);
  try {
    return new Intl.DateTimeFormat(isAr ? "ar-EG-u-nu-latn" : "en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(dateObj);
  } catch {
    return iso;
  }
}

export function formatTimeSlotLabel(slot: string, isAr: boolean): string {
  if (!isAr) {
    return slot;
  }
  return (
    OPERATING_TIME_SLOTS.find((entry) => entry.value === slot)?.labelAr ?? slot
  );
}

/**
 * Picks the active upcoming booking to display on the homepage card.
 *
 * `justBooked` stays visible while waiting for the live Convex subscription to
 * emit the newly created row (and for anonymous guests who have no member query).
 * Once the live row has appeared and later becomes non-upcoming OR disappears
 * (because `listMyReservations` omits cancelled rows or an admin deleted it),
 * we fall through to the remaining upcoming bookings instead of resurrecting the
 * stale optimistic copy.
 */
export function selectLatestHomeReservation(params: {
  readonly justBooked: TableReservation | null;
  readonly seenJustBookedInLive: boolean;
  readonly reservations: ReadonlyArray<TableReservation>;
  readonly clockNowMs: number;
}): TableReservation | undefined {
  const { justBooked, seenJustBookedInLive, reservations, clockNowMs } = params;
  if (justBooked) {
    const liveMatch = reservations.find((r) => r.id === justBooked.id);
    if (liveMatch) {
      if (isReservationUpcoming(liveMatch, clockNowMs)) {
        return liveMatch;
      }
      // Known cancelled/completed/no-show in live data: fall through to any other upcoming booking.
    } else if (!seenJustBookedInLive && isReservationUpcoming(justBooked, clockNowMs)) {
      return justBooked;
    }
  }
  const activeUpcoming = reservations
    .filter((r) => isReservationUpcoming(r, clockNowMs))
    .toSorted((a, b) => {
      const aStart = resolveReservationTiming(a)?.startMs ?? a.createdAtMs;
      const bStart = resolveReservationTiming(b)?.startMs ?? b.createdAtMs;
      return aStart - bStart;
    });
  return activeUpcoming[0];
}
