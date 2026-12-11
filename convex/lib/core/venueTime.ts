/**
 * Single Cairo service-day definition shared by the cashier board, table
 * sessions, and stale-order sweeper so "today" can never disagree between them.
 *
 * Service runs 12:00 PM – 01:00 AM Africa/Cairo with a 30-minute wind-down
 * grace until 01:30 AM. The service day therefore rolls over at 01:30 AM
 * Cairo: timestamps before 01:30 belong to the previous calendar day's
 * evening service, and at/after 01:30 a new service day has begun (the
 * venue is closed until the 12:00 PM opening).
 */
import {
  CAIRO_TIMEZONE,
  cairoLocalDateTimeToUtcMs,
} from "../reservations/reservationTime";

export const CAIRO_SERVICE_TIME_ZONE = CAIRO_TIMEZONE;
export const CAIRO_OPEN_HOUR = 12; // 12:00 PM Cairo
export const CAIRO_GRACE_END_MINUTES = 90; // 01:30 AM Cairo (30m wind-down after 01:00 AM close)
export const CAIRO_SERVICE_DAY_ROLLOVER_MINUTES = CAIRO_GRACE_END_MINUTES;

const cairoClockFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: CAIRO_SERVICE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export interface CairoClock {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
}

export function getCairoClock(timestampMs: number): CairoClock {
  const parts = cairoClockFormatter.formatToParts(new Date(timestampMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const raw = parts.find((p) => p.type === type)?.value ?? "0";
    return Number.parseInt(raw, 10) || 0;
  };
  const h = read("hour");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: h === 24 ? 0 : h,
    minute: read("minute"),
  };
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Logical service-day key (`YYYY-MM-DD` of the opening day). Between
 * 00:00 and 01:29 Cairo the previous evening's service is still active;
 * from 01:30 Cairo a new service day has started.
 */
export function getCairoServiceDayKey(timestampMs: number): string {
  const c = getCairoClock(timestampMs);
  const mins = c.hour * 60 + c.minute;
  if (mins < CAIRO_SERVICE_DAY_ROLLOVER_MINUTES) {
    const prev = new Date(Date.UTC(c.year, c.month - 1, c.day - 1));
    return formatDateKey(
      prev.getUTCFullYear(),
      prev.getUTCMonth() + 1,
      prev.getUTCDate(),
    );
  }
  return formatDateKey(c.year, c.month, c.day);
}

/** True from 01:30 AM until the 12:00 PM Cairo opening. */
export function isCairoVenueClosed(now: number): boolean {
  const c = getCairoClock(now);
  const mins = c.hour * 60 + c.minute;
  return mins >= CAIRO_GRACE_END_MINUTES && c.hour < CAIRO_OPEN_HOUR;
}

/**
 * UTC start timestamp of the Cairo service day containing `nowMs` (01:30 AM
 * Cairo on the service day's calendar date). Derived from
 * `getCairoServiceDayKey` so the cashier board's "today" window and the
 * sweeper's service-day comparison always agree.
 */
export function getCairoServiceDayStartUtcMs(nowMs: number): number {
  const serviceDayKey = getCairoServiceDayKey(nowMs);
  return (
    cairoLocalDateTimeToUtcMs(
      serviceDayKey,
      CAIRO_SERVICE_DAY_ROLLOVER_MINUTES,
    ) ?? nowMs - 24 * 60 * 60 * 1000
  );
}
