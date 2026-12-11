import { describe, expect, it } from "vitest";
import { reminderSendAtMs } from "./reservationReminders";

// Cairo is UTC+2 in December.
const cairo = (iso: string) => Date.parse(`${iso}+02:00`);

describe("reminderSendAtMs", () => {
  it("sends at 10:00 AM on the booking day", () => {
    expect(reminderSendAtMs(cairo("2026-12-20T21:00:00"), cairo("2026-12-18T15:00:00"))).toBe(cairo("2026-12-20T10:00:00"));
  });

  it("treats an after-midnight booking as the evening before", () => {
    expect(reminderSendAtMs(cairo("2026-12-21T00:30:00"), cairo("2026-12-18T15:00:00"))).toBe(cairo("2026-12-20T10:00:00"));
  });

  it("falls back to 3 hours before when booked the same day after the morning", () => {
    expect(reminderSendAtMs(cairo("2026-12-20T21:00:00"), cairo("2026-12-20T13:00:00"))).toBe(cairo("2026-12-20T18:00:00"));
  });

  it("falls back to 60 minutes before when booked 2-3 hours ahead", () => {
    expect(reminderSendAtMs(cairo("2026-12-20T21:00:00"), cairo("2026-12-20T18:30:00"))).toBe(cairo("2026-12-20T20:00:00"));
    expect(reminderSendAtMs(cairo("2026-12-20T21:00:00"), cairo("2026-12-20T17:50:00"))).toBe(cairo("2026-12-20T20:00:00"));
    expect(reminderSendAtMs(cairo("2026-12-20T21:00:00"), cairo("2026-12-20T19:45:00"))).toBe(cairo("2026-12-20T20:00:00"));
  });

  it("skips when even the 60-minute fallback is under 15 minutes away", () => {
    expect(reminderSendAtMs(cairo("2026-12-20T21:00:00"), cairo("2026-12-20T19:50:00"))).toBeNull();
  });
});
