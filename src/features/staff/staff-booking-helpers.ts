/** Pure helpers for staff phone-booking time slots and server-backed reservation search. */
import type { StaffReservationDoc } from "@/data/api";
import {
  cairoLocalDateTimeToUtcMs,
  OPERATING_TIME_SLOTS,
  type OperatingTimeSlot,
} from "@/domain/reservation-engine";


export function shouldRunServerReservationLookup(rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 3) {
    return false;
  }
  const phoneDigits = trimmed.replaceAll(/[\s()-]/g, "");
  if (/^(?:\+?20)?0?(1[0125]\d{8})$/.test(phoneDigits)) {
    return true;
  }
  const stripped = trimmed.replace(/^#+/, "");
  const compact = stripped.replaceAll(/\s+/g, "").toUpperCase();
  return (
    /^[A-Z0-9-]{4,24}$/.test(compact) &&
    (compact.startsWith("KR-") || (!/\s/.test(stripped) && /\d/.test(compact)))
  );
}


export function mergeStaffReservationSearch(
  localMatches: ReadonlyArray<StaffReservationDoc>,
  serverMatches: ReadonlyArray<StaffReservationDoc> | undefined,
): Array<StaffReservationDoc> {
  if (!serverMatches || serverMatches.length === 0) {
    return [...localMatches];
  }
  const seen = new Set(localMatches.map((row) => row._id));
  const merged = [...localMatches];
  for (const row of serverMatches) {
    if (!seen.has(row._id)) {
      seen.add(row._id);
      merged.push(row);
    }
  }
  return merged;
}


export function getAvailableStaffTimeSlots(
  dateIso: string,
  nowMs: number,
): ReadonlyArray<OperatingTimeSlot> {
  return OPERATING_TIME_SLOTS.filter((slot) => {
    const startMs = cairoLocalDateTimeToUtcMs(dateIso, slot.minutes);
    return startMs !== null && startMs >= nowMs;
  });
}
