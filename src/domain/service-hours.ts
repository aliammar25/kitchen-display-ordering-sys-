/** Cairo service-day & operating-hours logic for Krave (Road 9, Maadi). Daily service runs 12:00 PM – 01:00 AM Africa/Cairo, with a 30-minute post-close wind-down (until 01:30 AM) so seated tables finishing dessert or settling a check are never abruptly evicted mid-payment. */

export const CAIRO_TIME_ZONE = "Africa/Cairo";
export const SERVICE_OPEN_HOUR = 12;
export const SERVICE_CLOSE_HOUR = 1;
export const SERVICE_GRACE_END_MINUTES = 90;
export const SESSION_REMINDER_AFTER_HOURS = 3;
export const SESSION_REMINDER_AFTER_MS =
  SESSION_REMINDER_AFTER_HOURS * 60 * 60 * 1000;
export const SESSION_EXPIRE_AFTER_HOURS = 4;
export const SESSION_EXPIRE_AFTER_MS =
  SESSION_EXPIRE_AFTER_HOURS * 60 * 60 * 1000;

export interface CairoClockParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
}

export interface ServiceHoursStatus {
  /** True during 12:00 PM – 01:00 AM Cairo (accepting new walk-in tables). */
  readonly isOpenForNewTables: boolean;
  /** True during 01:00 AM – 01:30 AM Cairo (existing tables can finish/pay). */
  readonly isInCloseGrace: boolean;
  /** True during 01:30 AM – 11:59 AM Cairo (venue closed; no active dine-in sessions). */
  readonly isClosed: boolean;
  /** Logical service-day key (YYYY-MM-DD of the 12:00 PM opening day). */
  readonly serviceDayKey: string;
  readonly opensAtLabelEn: string;
  readonly opensAtLabelAr: string;
  readonly closesAtLabelEn: string;
  readonly closesAtLabelAr: string;
  readonly clock: CairoClockParts;
}

export interface CairoClockState {
  readonly timeStr: string;
  readonly isOpen: boolean;
  readonly copyEn: string;
  readonly copyAr: string;
}

const cairoFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: CAIRO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const cairoTimeLabelFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: CAIRO_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function getCairoClockState(
  nowMs: number = Date.now(),
): CairoClockState {
  const timeStr = cairoTimeLabelFormatter.format(new Date(nowMs));
  const isOpen = getCairoServiceStatus(nowMs).isOpenForNewTables;

  if (isOpen) {
    return {
      timeStr,
      isOpen: true,
      copyEn: "Kitchen Open · Serving Now",
      copyAr: "المطبخ شغال الآن · بنستقبل الطلبات",
    };
  }

  return {
    timeStr,
    isOpen: false,
    copyEn: "Prep in Progress · Opens 12:00 PM",
    copyAr: "بنجهز العجينة والمطبخ · بنفتح 12 الظهر",
  };
}

export function getCairoClockParts(timestampMs: number): CairoClockParts {
  const parts = cairoFormatter.formatToParts(new Date(timestampMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const raw = parts.find((p) => p.type === type)?.value ?? "0";
    return Number.parseInt(raw, 10) || 0;
  };
  const rawHour = read("hour");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: read("minute"),
  };
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getServiceDayKey(timestampMs: number): string {
  const clock = getCairoClockParts(timestampMs);
  const minutesSinceMidnight = clock.hour * 60 + clock.minute;
  if (minutesSinceMidnight < SERVICE_GRACE_END_MINUTES) {
    const prev = new Date(Date.UTC(clock.year, clock.month - 1, clock.day - 1));
    return formatDateKey(
      prev.getUTCFullYear(),
      prev.getUTCMonth() + 1,
      prev.getUTCDate(),
    );
  }
  return formatDateKey(clock.year, clock.month, clock.day);
}

export function getCairoServiceStatus(nowMs: number = Date.now()): ServiceHoursStatus {
  const clock = getCairoClockParts(nowMs);
  const minutesSinceMidnight = clock.hour * 60 + clock.minute;

  const isOpenForNewTables =
    clock.hour >= SERVICE_OPEN_HOUR ||
    minutesSinceMidnight < SERVICE_CLOSE_HOUR * 60;
  const isInCloseGrace =
    !isOpenForNewTables && minutesSinceMidnight < SERVICE_GRACE_END_MINUTES;
  const isClosed = !isOpenForNewTables && !isInCloseGrace;

  return {
    isOpenForNewTables,
    isInCloseGrace,
    isClosed,
    serviceDayKey: getServiceDayKey(nowMs),
    opensAtLabelEn: "12:00 PM",
    opensAtLabelAr: "12:00 الظهر",
    closesAtLabelEn: "1:00 AM",
    closesAtLabelAr: "1:00 صباحاً",
    clock,
  };
}

export function formatTimeUntilOpen(
  nowMs: number = Date.now(),
  isAr = false,
): string | null {
  const status = getCairoServiceStatus(nowMs);
  if (status.isOpenForNewTables) {
    return null;
  }
  const minutesSinceMidnight = status.clock.hour * 60 + status.clock.minute;
  const openMinutes = SERVICE_OPEN_HOUR * 60;
  const remainingMinutes = Math.max(1, openMinutes - minutesSinceMidnight);
  const hours = Math.floor(remainingMinutes / 60);
  const mins = remainingMinutes % 60;

  if (isAr) {
    const minLabel = mins === 1 ? "دقيقة" : mins === 2 ? "دقيقتين" : mins <= 10 ? `${mins} دقائق` : `${mins} دقيقة`;
    if (hours === 0) {
      return `بعد ${minLabel}`;
    }
    const hourLabel =
      hours === 1
        ? "ساعة"
        : hours === 2
          ? "ساعتين"
          : hours <= 10
            ? `${hours} ساعات`
            : `${hours} ساعة`;
    return mins > 0 ? `بعد ${hourLabel} و${minLabel}` : `بعد ${hourLabel}`;
  }

  if (hours === 0) {
    return `in ${mins}m`;
  }
  return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
}

export type TableSessionExpiryResult =
  | {
      readonly expired: true;
      readonly reason: "venue_closed" | "crossed_service_day" | "max_duration";
    }
  | {
      readonly expired: false;
      readonly reason: null;
    };

export interface TableSessionExpiryOptions {
  /** Most recent activity timestamp (e.g. order, cart, or stay-seated check-in). */
  readonly lastActivityAtMs?: number;
  /** True when this table currently has an active (non-served, non-cancelled) order. */
  readonly hasLiveOrder?: boolean;
}

export function shouldAutoEndTableSession(
  openedAtMs: number,
  nowMs: number = Date.now(),
  options?: TableSessionExpiryOptions,
): TableSessionExpiryResult {
  if (options?.hasLiveOrder) {
    return { expired: false, reason: null };
  }
  const status = getCairoServiceStatus(nowMs);
  if (status.isClosed) {
    return { expired: true, reason: "venue_closed" };
  }
  if (getServiceDayKey(openedAtMs) !== status.serviceDayKey) {
    return { expired: true, reason: "crossed_service_day" };
  }
  const activityAnchorMs = Math.max(
    openedAtMs,
    options?.lastActivityAtMs ?? openedAtMs,
  );
  if (nowMs - activityAnchorMs >= SESSION_EXPIRE_AFTER_MS) {
    return { expired: true, reason: "max_duration" };
  }
  return { expired: false, reason: null };
}
