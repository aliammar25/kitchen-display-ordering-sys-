/** Date formatting and selectable booking window helpers for the reservation calendar. */
import { getCairoClockParts } from "@/domain/service-hours";

function padTwoDigits(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = padTwoDigits(date.getMonth() + 1);
  const day = padTwoDigits(date.getDate());
  return `${year}-${month}-${day}`;
}

export function getCairoDateOffset(
  daysAhead: number,
  nowMs: number = Date.now(),
): Date {
  const cairo = getCairoClockParts(nowMs);
  const d = new Date(cairo.year, cairo.month - 1, cairo.day + daysAhead);
  d.setHours(0, 0, 0, 0);
  return d;
}
