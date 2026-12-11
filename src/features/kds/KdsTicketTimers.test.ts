/** Tests for Kds Ticket Timers. */
import { describe, expect, it } from "vitest";
import { OVERDUE_MS, WARNING_MS } from "@/features/kds/kds-helpers";
import {
  evaluateTicketAlertState,
  nextTicketThresholdDelayMs,
} from "./KdsTicketTimers";

describe("nextTicketThresholdDelayMs", () => {
  const baseMs = 1_700_000_000_000;

  it("steps through warning (6m), overdue (12m), late_15 (15m), and late_30 (30m) for new paid tickets", () => {
    const order = {
      status: "new" as const,
      paymentStatus: "paid" as const,
      createdAtMs: baseMs,
      paidAtMs: baseMs,
    };

    expect(nextTicketThresholdDelayMs(order, baseMs + 60_000)).toBe(
      WARNING_MS - 60_000,
    );
    expect(nextTicketThresholdDelayMs(order, baseMs + WARNING_MS)).toBe(
      OVERDUE_MS - WARNING_MS,
    );
    expect(nextTicketThresholdDelayMs(order, baseMs + OVERDUE_MS)).toBe(
      15 * 60_000 - OVERDUE_MS,
    );
    expect(nextTicketThresholdDelayMs(order, baseMs + 15 * 60_000)).toBe(
      15 * 60_000,
    );
    expect(nextTicketThresholdDelayMs(order, baseMs + 30 * 60_000)).toBeNull();
  });

  it("stops after overdue (12m) once a ticket is firing", () => {
    const order = {
      status: "firing" as const,
      paymentStatus: "paid" as const,
      createdAtMs: baseMs,
      paidAtMs: baseMs,
    };

    expect(nextTicketThresholdDelayMs(order, baseMs + WARNING_MS)).toBe(
      OVERDUE_MS - WARNING_MS,
    );
    expect(nextTicketThresholdDelayMs(order, baseMs + OVERDUE_MS)).toBeNull();
  });

  it("returns null for ready and served tickets", () => {
    expect(
      nextTicketThresholdDelayMs(
        { status: "ready", paymentStatus: "paid", createdAtMs: baseMs },
        baseMs + 1000,
      ),
    ).toBeNull();
    expect(
      nextTicketThresholdDelayMs(
        { status: "served", paymentStatus: "paid", createdAtMs: baseMs },
        baseMs + 1000,
      ),
    ).toBeNull();
  });
});

describe("evaluateTicketAlertState", () => {
  const baseMs = 1_700_000_000_000;

  it("matches the warning, overdue, and wait-alert thresholds", () => {
    const order = {
      status: "new" as const,
      paymentStatus: "paid" as const,
      createdAtMs: baseMs,
      paidAtMs: baseMs,
    };

    expect(evaluateTicketAlertState(order, baseMs + 5 * 60_000)).toEqual({
      isWarning: false,
      isOverdue: false,
      waitAlert: "none",
    });
    expect(evaluateTicketAlertState(order, baseMs + WARNING_MS)).toEqual({
      isWarning: true,
      isOverdue: false,
      waitAlert: "none",
    });
    expect(evaluateTicketAlertState(order, baseMs + OVERDUE_MS)).toEqual({
      isWarning: false,
      isOverdue: true,
      waitAlert: "none",
    });
    expect(evaluateTicketAlertState(order, baseMs + 15 * 60_000)).toEqual({
      isWarning: false,
      isOverdue: true,
      waitAlert: "late_15",
    });
    expect(evaluateTicketAlertState(order, baseMs + 30 * 60_000)).toEqual({
      isWarning: false,
      isOverdue: true,
      waitAlert: "late_30",
    });
  });
});
