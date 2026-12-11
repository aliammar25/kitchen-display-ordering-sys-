/** Pure timing for the table-visit reminders shown on a seated guest's screen. */

export type VisitReminderKind = "none" | "no_order_first" | "no_order_last" | "after_meal";

const MINUTE_MS = 60 * 1000;

const FIRST_REMINDER_LEAD_MS = 10 * MINUTE_MS;
const NO_ORDER_LAST_REMINDER_LEAD_MS = 5 * MINUTE_MS;

export function getVisitReminderKind(params: {
  readonly nowMs: number;
  readonly releaseAtMs: number | null | undefined;
  readonly releaseMode: "no_order" | "after_meal" | null | undefined;
}): VisitReminderKind {
  const { nowMs, releaseAtMs, releaseMode } = params;
  if (releaseAtMs === null || releaseAtMs === undefined || releaseMode === null || releaseMode === undefined) {
    return "none";
  }
  if (nowMs < releaseAtMs - FIRST_REMINDER_LEAD_MS) {
    return "none";
  }
  if (releaseMode === "after_meal") {
    return "after_meal";
  }
  return nowMs >= releaseAtMs - NO_ORDER_LAST_REMINDER_LEAD_MS ? "no_order_last" : "no_order_first";
}

/** Dismissal is per reminder on this device only; a new reminder kind re-shows. */
export function visitReminderKey(
  kind: Exclude<VisitReminderKind, "none">,
  releaseAtMs: number,
): string {
  return `${kind}:${releaseAtMs}`;
}
