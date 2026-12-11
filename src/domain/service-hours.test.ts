/** Tests for Service hours. */
import { describe, expect, it } from "vitest";
import {
  getCairoClockState,
  getCairoServiceStatus,
  getServiceDayKey,
  SESSION_EXPIRE_AFTER_MS,
  SESSION_REMINDER_AFTER_MS,
  shouldAutoEndTableSession,
} from "./service-hours";

function cairoIso(date: string, time: string): number {
  return Date.parse(`${date}T${time}:00+02:00`);
}

describe("service-hours (Cairo 12:00 PM – 01:00 AM + 30m close grace)", () => {
  it("reports closed at 11:24 AM Cairo before opening", () => {
    const status = getCairoServiceStatus(cairoIso("2026-11-26", "11:24"));
    expect(status.isOpenForNewTables).toBe(false);
    expect(status.isInCloseGrace).toBe(false);
    expect(status.isClosed).toBe(true);
  });

  it("reports open at 12:00 PM Cairo and late night 00:45 AM Cairo", () => {
    const noon = getCairoServiceStatus(cairoIso("2026-11-26", "12:00"));
    expect(noon.isOpenForNewTables).toBe(true);
    expect(noon.isClosed).toBe(false);

    const late = getCairoServiceStatus(cairoIso("2026-11-27", "00:45"));
    expect(late.isOpenForNewTables).toBe(true);
    expect(late.serviceDayKey).toBe("2026-11-26");
  });

  it("allows 30-minute close grace between 01:00 AM and 01:29 AM Cairo", () => {
    const grace = getCairoServiceStatus(cairoIso("2026-11-27", "01:15"));
    expect(grace.isOpenForNewTables).toBe(false);
    expect(grace.isInCloseGrace).toBe(true);
    expect(grace.isClosed).toBe(false);
    expect(grace.serviceDayKey).toBe("2026-11-26");

    const afterGrace = getCairoServiceStatus(cairoIso("2026-11-27", "01:30"));
    expect(afterGrace.isClosed).toBe(true);
  });

  it("auto-ends last night's Table 3 session when the guest opens the app at 11:24 AM", () => {
    const joinedLastNight = cairoIso("2026-11-25", "22:30");
    const nextMorning = cairoIso("2026-11-26", "11:24");
    const verdict = shouldAutoEndTableSession(joinedLastNight, nextMorning);
    expect(verdict.expired).toBe(true);
    expect(verdict.reason).toBe("venue_closed");
  });

  it("auto-ends a previous-day session even after reopening at 12:15 PM", () => {
    const joinedYesterday = cairoIso("2026-11-25", "23:30");
    const reopenedNextDay = cairoIso("2026-11-26", "12:15");
    expect(getServiceDayKey(joinedYesterday)).toBe("2026-11-25");
    expect(getServiceDayKey(reopenedNextDay)).toBe("2026-11-26");
    const verdict = shouldAutoEndTableSession(joinedYesterday, reopenedNextDay);
    expect(verdict.expired).toBe(true);
    expect(verdict.reason).toBe("crossed_service_day");
  });

  it("keeps an active dinner session alive at 00:40 AM same service night", () => {
    const joinedAtDinner = cairoIso("2026-11-26", "22:15");
    const pastMidnight = cairoIso("2026-11-27", "00:40");
    const verdict = shouldAutoEndTableSession(joinedAtDinner, pastMidnight);
    expect(verdict.expired).toBe(false);
  });

  it("shows reminder at 3h and expires idle table sessions at the 4h unified cap", () => {
    const opened = cairoIso("2026-11-26", "14:00");
    const atThreeHours = opened + SESSION_REMINDER_AFTER_MS;
    const atFourHours = opened + SESSION_EXPIRE_AFTER_MS;

    expect(shouldAutoEndTableSession(opened, atThreeHours).expired).toBe(false);
    const expired = shouldAutoEndTableSession(opened, atFourHours);
    expect(expired.expired).toBe(true);
    expect(expired.reason).toBe("max_duration");
  });

  it("never auto-ends an active table session with a live order or recent activity at 4h from join", () => {
    const opened = cairoIso("2026-11-26", "14:00");
    const atFourHours = opened + SESSION_EXPIRE_AFTER_MS;
    const recentOrderAt = opened + 3.5 * 60 * 60 * 1000;

    expect(
      shouldAutoEndTableSession(opened, atFourHours + 30 * 60 * 1000, {
        hasLiveOrder: true,
      }).expired,
    ).toBe(false);

    expect(
      shouldAutoEndTableSession(opened, atFourHours, {
        lastActivityAtMs: recentOrderAt,
      }).expired,
    ).toBe(false);

    const afterIdleFromLastActivity = recentOrderAt + SESSION_EXPIRE_AFTER_MS;
    const expired = shouldAutoEndTableSession(
      opened,
      afterIdleFromLastActivity,
      { lastActivityAtMs: recentOrderAt, hasLiveOrder: false },
    );
    expect(expired.expired).toBe(true);
    expect(expired.reason).toBe("max_duration");
  });

  it("formats Cairo clock state consistently with open and prep hours", () => {
    const openClock = getCairoClockState(cairoIso("2026-11-26", "20:30"));
    expect(openClock.isOpen).toBe(true);
    expect(openClock.timeStr).toMatch(/8:30\s*PM/i);
    expect(openClock.copyEn).toContain("Kitchen Open");

    const prepClock = getCairoClockState(cairoIso("2026-11-26", "10:15"));
    expect(prepClock.isOpen).toBe(false);
    expect(prepClock.timeStr).toMatch(/10:15\s*AM/i);
    expect(prepClock.copyEn).toContain("Prep in Progress");
  });
});
