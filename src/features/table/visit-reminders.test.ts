/** Tests for Visit reminders. */
import { describe, expect, it } from "vitest";
import {
  getVisitReminderKind,
  visitReminderKey,
} from "./visit-reminders";

const MINUTE_MS = 60 * 1000;
const openedAtMs = Date.parse("2026-12-13T19:00:00+02:00");
const noOrderReleaseAtMs = openedAtMs + 30 * MINUTE_MS;
const afterMealReleaseAtMs = openedAtMs + 90 * MINUTE_MS;

describe("getVisitReminderKind", () => {
  it("stays quiet through the first 19 minutes of a no-order visit", () => {
    expect(
      getVisitReminderKind({
        nowMs: openedAtMs + 19 * MINUTE_MS,
        releaseAtMs: noOrderReleaseAtMs,
        releaseMode: "no_order",
      }),
    ).toBe("none");
  });

  it("shows the first no-order reminder at +20 and the last at +25", () => {
    expect(
      getVisitReminderKind({
        nowMs: openedAtMs + 20 * MINUTE_MS,
        releaseAtMs: noOrderReleaseAtMs,
        releaseMode: "no_order",
      }),
    ).toBe("no_order_first");
    expect(
      getVisitReminderKind({
        nowMs: openedAtMs + 25 * MINUTE_MS,
        releaseAtMs: noOrderReleaseAtMs,
        releaseMode: "no_order",
      }),
    ).toBe("no_order_last");
  });

  it("shows the after-meal reminder 10 minutes before release", () => {
    expect(
      getVisitReminderKind({
        nowMs: afterMealReleaseAtMs - 11 * MINUTE_MS,
        releaseAtMs: afterMealReleaseAtMs,
        releaseMode: "after_meal",
      }),
    ).toBe("none");
    expect(
      getVisitReminderKind({
        nowMs: afterMealReleaseAtMs - 10 * MINUTE_MS,
        releaseAtMs: afterMealReleaseAtMs,
        releaseMode: "after_meal",
      }),
    ).toBe("after_meal");
  });

  it("counts back from a release held later by an order waiting for payment", () => {
    const heldReleaseAtMs = openedAtMs + 45 * MINUTE_MS;
    expect(
      getVisitReminderKind({
        nowMs: openedAtMs + 25 * MINUTE_MS,
        releaseAtMs: heldReleaseAtMs,
        releaseMode: "no_order",
      }),
    ).toBe("none");
    expect(
      getVisitReminderKind({
        nowMs: heldReleaseAtMs - 5 * MINUTE_MS,
        releaseAtMs: heldReleaseAtMs,
        releaseMode: "no_order",
      }),
    ).toBe("no_order_last");
  });

  it("never reminds while food is cooking or the clock is unknown", () => {
    expect(
      getVisitReminderKind({
        nowMs: openedAtMs + 29 * MINUTE_MS,
        releaseAtMs: null,
        releaseMode: null,
      }),
    ).toBe("none");
    expect(
      getVisitReminderKind({
        nowMs: openedAtMs + 29 * MINUTE_MS,
        releaseAtMs: undefined,
        releaseMode: undefined,
      }),
    ).toBe("none");
  });

  it("keys dismissals per reminder so escalation re-shows", () => {
    expect(visitReminderKey("no_order_first", noOrderReleaseAtMs)).not.toBe(
      visitReminderKey("no_order_last", noOrderReleaseAtMs),
    );
  });
});
