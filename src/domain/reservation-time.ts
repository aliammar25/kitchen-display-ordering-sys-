/** Cairo service-day date and time-slot formatting utilities for bookings. */
export type TableZone = "indoor" | "patio" | "chef-counter" | "private";
export type SeatingPreference = "any" | TableZone;
export type ReservationOccasion =
  | "none"
  | "birthday"
  | "anniversary"
  | "family"
  | "business"
  | "date";
export type ReservationStatus =
  | "confirmed"
  | "seated"
  | "completed"
  | "cancelled"
  | "no_show";

export interface SpatialTableNode {
  readonly number: string;
  readonly seats: number;
  readonly shape: "round" | "booth";
  readonly zone: TableZone;
  readonly x: number;
  readonly y: number;
  readonly adjacentTo: ReadonlyArray<string>;
}

export interface OperatingTimeSlot {
  readonly value: string;
  readonly labelAr: string;
  readonly minutes: number;
}

export const CAIRO_TIMEZONE = "Africa/Cairo";
export const MIN_PARTY_SIZE = 1;
export const MAX_PARTY_SIZE = 20;
export const FIRST_SEATING_MINUTES = 12 * 60;
export const LAST_SEATING_MINUTES = 23 * 60 + 30;
export const SLOT_STEP_MINUTES = 30;
export const MAX_SEATING_DURATION_MINUTES = 120;
export const MAX_SEATING_DURATION_MS = MAX_SEATING_DURATION_MINUTES * 60 * 1000;
export const MIN_LEAD_TIME_HOURS = 2;
export const MIN_LEAD_TIME_MS = MIN_LEAD_TIME_HOURS * 60 * 60 * 1000;
export const MAX_BOOKING_HORIZON_DAYS = 30;
export const MAX_BOOKING_HORIZON_MS =
  MAX_BOOKING_HORIZON_DAYS * 24 * 60 * 60 * 1000;
export const GRACE_PERIOD_MINUTES = 20;
export const GRACE_PERIOD_MS = GRACE_PERIOD_MINUTES * 60 * 1000;
export const PRE_ARRIVAL_BLOCK_MINUTES = 30;
export const PRE_ARRIVAL_BLOCK_MS = PRE_ARRIVAL_BLOCK_MINUTES * 60 * 1000;
/** Minimum turnaround gap between two bookings on the same table (mirrors the backend). */
export const BOOKING_GAP_MS = 20 * 60 * 1000;
export const SELF_SERVICE_EDIT_CUTOFF_MS = 2 * 60 * 60 * 1000;
export const MAX_ACTIVE_UPCOMING_RESERVATIONS = 2;
export const BURST_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
export const BURST_RATE_LIMIT_MAX_BOOKINGS = 3;
export const NO_SHOW_FLAG_WINDOW_MS = 180 * 24 * 60 * 60 * 1000;
export const NO_SHOW_FLAG_THRESHOLD = 2;

export const MAADI_FLOOR_TABLES: ReadonlyArray<SpatialTableNode> = [
  { number: "1", seats: 2, shape: "round", zone: "patio", x: 0, y: 0, adjacentTo: ["2"] },
  { number: "2", seats: 4, shape: "round", zone: "patio", x: 1, y: 0, adjacentTo: ["1", "3"] },
  { number: "3", seats: 4, shape: "round", zone: "patio", x: 2, y: 0, adjacentTo: ["2", "4"] },
  { number: "4", seats: 6, shape: "booth", zone: "patio", x: 3, y: 0, adjacentTo: ["3"] },
  { number: "5", seats: 4, shape: "round", zone: "indoor", x: 0, y: 1, adjacentTo: ["6"] },
  { number: "6", seats: 6, shape: "booth", zone: "indoor", x: 1, y: 1, adjacentTo: ["5", "7"] },
  { number: "7", seats: 6, shape: "booth", zone: "indoor", x: 2, y: 1, adjacentTo: ["6", "8"] },
  { number: "8", seats: 8, shape: "booth", zone: "indoor", x: 3, y: 1, adjacentTo: ["7"] },
  { number: "9", seats: 2, shape: "booth", zone: "chef-counter", x: 0, y: 2, adjacentTo: ["10"] },
  { number: "10", seats: 4, shape: "booth", zone: "chef-counter", x: 1, y: 2, adjacentTo: ["9"] },
  { number: "11", seats: 10, shape: "booth", zone: "private", x: 2, y: 2, adjacentTo: ["12"] },
  { number: "12", seats: 10, shape: "booth", zone: "private", x: 3, y: 2, adjacentTo: ["11"] },
];

export const MAADI_FLOOR_TABLE_MAP: ReadonlyMap<string, SpatialTableNode> =
  new Map(MAADI_FLOOR_TABLES.map((table) => [table.number, table]));

export function getSeatingDurationMinutes(guests: number): number {
  return guests <= 4 ? 90 : 120;
}

export function intervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA < endB && startB < endA;
}

/** True when [startMs, endMs) needs BOOKING_GAP_MS clearance from the existing interval (both sides). */
export function bookingGapConflicts(
  startMs: number,
  endMs: number,
  existingStartMs: number,
  existingEndMs: number,
): boolean {
  return (
    startMs < existingEndMs + BOOKING_GAP_MS &&
    existingStartMs < endMs + BOOKING_GAP_MS
  );
}

export function isRealIsoDate(isoDate: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    return false;
  }
  const y = Number.parseInt(match[1]!, 10);
  const m = Number.parseInt(match[2]!, 10);
  const d = Number.parseInt(match[3]!, 10);
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

export function parseTimeSlotToMinutes(rawTime: string): number | null {
  const trimmed = rawTime.trim().toUpperCase();
  const match12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/.exec(trimmed);
  if (match12) {
    const hourRaw = Number.parseInt(match12[1]!, 10);
    const minute = Number.parseInt(match12[2]!, 10);
    const meridiem = match12[3]!;
    if (hourRaw < 1 || hourRaw > 12 || minute < 0 || minute > 59) {
      return null;
    }
    let hour24 = hourRaw % 12;
    if (meridiem === "PM") {
      hour24 += 12;
    }
    return hour24 * 60 + minute;
  }

  const match24 = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (match24) {
    const hour24 = Number.parseInt(match24[1]!, 10);
    const minute = Number.parseInt(match24[2]!, 10);
    if (hour24 < 0 || hour24 > 23 || minute < 0 || minute > 59) {
      return null;
    }
    return hour24 * 60 + minute;
  }
  return null;
}

export function formatMinutesTo12Hour(
  totalMinutes: number,
  isAr = false,
): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hour24 = Math.floor(normalized / 60);
  const minute = normalized % 60;
  const isPm = hour24 >= 12;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const paddedMin = minute < 10 ? `0${minute}` : String(minute);
  return isAr
    ? `${hour12}:${paddedMin} ${isPm ? "م" : "ص"}`
    : `${hour12}:${paddedMin} ${isPm ? "PM" : "AM"}`;
}

export const OPERATING_TIME_SLOTS: ReadonlyArray<OperatingTimeSlot> = (() => {
  const slots: Array<OperatingTimeSlot> = [];
  for (
    let mins = FIRST_SEATING_MINUTES;
    mins <= LAST_SEATING_MINUTES;
    mins += SLOT_STEP_MINUTES
  ) {
    slots.push({
      value: formatMinutesTo12Hour(mins, false),
      labelAr: formatMinutesTo12Hour(mins, true),
      minutes: mins,
    });
  }
  return slots;
})();

export function isWithinOperatingSeatingMinutes(minutes: number): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= FIRST_SEATING_MINUTES &&
    minutes <= LAST_SEATING_MINUTES &&
    minutes % SLOT_STEP_MINUTES === 0
  );
}

function readCairoWallClockUtcMs(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CAIRO_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(utcMs));
  let year = 1970;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  for (const part of parts) {
    if (part.type === "year") { year = Number.parseInt(part.value, 10); }
    else if (part.type === "month") { month = Number.parseInt(part.value, 10); }
    else if (part.type === "day") { day = Number.parseInt(part.value, 10); }
    else if (part.type === "hour") { hour = Number.parseInt(part.value, 10) % 24; }
    else if (part.type === "minute") { minute = Number.parseInt(part.value, 10); }
  }
  return Date.UTC(year, month - 1, day, hour, minute, 0, 0);
}

export function cairoLocalDateTimeToUtcMs(
  isoDate: string,
  minutesFromMidnight: number,
): number | null {
  if (
    !isRealIsoDate(isoDate) ||
    !Number.isFinite(minutesFromMidnight) ||
    minutesFromMidnight < 0 ||
    minutesFromMidnight >= 1440
  ) {
    return null;
  }
  const [yStr, mStr, dStr] = isoDate.trim().split("-");
  const targetWallUtcMs = Date.UTC(
    Number.parseInt(yStr!, 10),
    Number.parseInt(mStr!, 10) - 1,
    Number.parseInt(dStr!, 10),
    Math.floor(minutesFromMidnight / 60),
    minutesFromMidnight % 60,
    0,
    0,
  );
  let utcGuess = targetWallUtcMs - 2 * 60 * 60 * 1000;
  for (let i = 0; i < 2; i += 1) {
    const deltaMs = targetWallUtcMs - readCairoWallClockUtcMs(utcGuess);
    if (deltaMs === 0) { break; }
    utcGuess += deltaMs;
  }
  return utcGuess;
}

export function formatUtcMsToCairoTimeLabel(
  utcMs: number,
  isAr = false,
): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CAIRO_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(utcMs));
  let hour = 0;
  let minute = 0;
  for (const part of parts) {
    if (part.type === "hour") { hour = Number.parseInt(part.value, 10) % 24; }
    else if (part.type === "minute") { minute = Number.parseInt(part.value, 10); }
  }
  return formatMinutesTo12Hour(hour * 60 + minute, isAr);
}

export function formatZoneLabel(zone: SeatingPreference, isAr: boolean): string {
  switch (zone) {
    case "any": return isAr ? "أي منطقة متاحة" : "Any available zone";
    case "indoor": return isAr ? "الصالة الرئيسية" : "Main Dining Hall";
    case "patio": return isAr ? "التراس · شارع 9" : "Road 9 Patio";
    case "chef-counter": return isAr ? "كاونتر الشيف" : "Chef's Counter";
    case "private": return isAr ? "طاولات العائلات والخاصة" : "Private Dining";
  }
}

export function formatOccasionLabel(
  occasion: ReservationOccasion,
  isAr: boolean,
): string {
  switch (occasion) {
    case "none": return isAr ? "عادي" : "None";
    case "birthday": return isAr ? "عيد ميلاد" : "Birthday";
    case "anniversary": return isAr ? "ذكرى سنوية" : "Anniversary";
    case "family": return isAr ? "عزومة عائلية" : "Family Gathering";
    case "business": return isAr ? "غداء أو عشاء عمل" : "Business Dinner";
    case "date": return isAr ? "عشاء خاص" : "Date Night";
  }
}

export function formatAssignedTablesLabel(
  tableNumbers: ReadonlyArray<string> | undefined,
  isAr: boolean,
): string {
  if (!tableNumbers || tableNumbers.length === 0) {
    return isAr ? "يُحدد عند الوصول" : "Assigned at door";
  }
  const joined = tableNumbers.map((n) => `T${n}`).join(" + ");
  return tableNumbers.length === 1
    ? isAr ? `ترابيزة ${joined}` : `Table ${joined}`
    : isAr ? `ترابيزات متصلة ${joined}` : `Combined ${joined}`;
}

export interface ReservationTimingInput {
  readonly status?: ReservationStatus;
  readonly date: string;
  readonly time: string;
  readonly guests: number;
  readonly startMs?: number;
  readonly endMs?: number;
  readonly graceExpiresAtMs?: number;
  readonly seatingDurationMinutes?: number;
}

export interface ResolvedReservationTiming {
  readonly startMs: number;
  readonly endMs: number;
  readonly graceExpiresAtMs: number;
}

export function resolveReservationTiming(
  res: ReservationTimingInput,
): ResolvedReservationTiming | null {
  let startMs = res.startMs;
  if (startMs === undefined) {
    const mins = parseTimeSlotToMinutes(res.time);
    if (mins === null) {
      return null;
    }
    const derived = cairoLocalDateTimeToUtcMs(res.date, mins);
    if (derived === null) {
      return null;
    }
    startMs = derived;
  }
  const durationMin =
    res.seatingDurationMinutes ?? getSeatingDurationMinutes(res.guests);
  const endMs = res.endMs ?? startMs + durationMin * 60 * 1000;
  const graceExpiresAtMs = res.graceExpiresAtMs ?? startMs + GRACE_PERIOD_MS;
  return { startMs, endMs, graceExpiresAtMs };
}

export function getEffectiveReservationStatus(
  res: ReservationTimingInput,
  nowMs: number,
): ReservationStatus {
  const raw = res.status ?? "confirmed";
  if (raw !== "confirmed" || res.startMs !== undefined) {
    return raw;
  }
  const timing = resolveReservationTiming(res);
  if (timing && nowMs > timing.graceExpiresAtMs) {
    return "no_show";
  }
  return raw;
}

/** A late party can still check in with its code for an hour after the booking start. */
export const LATE_ARRIVAL_WINDOW_MS = 60 * 60 * 1000;

/** Lapsed to no-show, but still inside the hour in which the party can be seated. */
export function isInLateArrivalWindow(res: ReservationTimingInput, nowMs: number): boolean {
  const timing = resolveReservationTiming(res);
  return (
    getEffectiveReservationStatus(res, nowMs) === "no_show" &&
    timing !== null &&
    nowMs < timing.startMs + LATE_ARRIVAL_WINDOW_MS
  );
}

export function isReservationUpcoming(
  res: ReservationTimingInput,
  nowMs: number,
): boolean {
  const status = getEffectiveReservationStatus(res, nowMs);
  if (isInLateArrivalWindow(res, nowMs)) {
    return true;
  }
  if (status !== "confirmed" && status !== "seated") {
    return false;
  }
  const timing = resolveReservationTiming(res);
  return timing ? timing.endMs > nowMs : true;
}
