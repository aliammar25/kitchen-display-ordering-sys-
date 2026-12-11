/**
 * Table-visit lifecycle timers.
 *
 * Phone taps no longer extend a visit. A visit frees on exactly one clock:
 * - no order ever served (or every order cancelled): openedAtMs + NO_ORDER_MS, or later
 *   when floor staff keep the table for a party still waiting to order;
 * - food served: last served plate + AFTER_MEAL_MS (+ EXTENSION_MS per extension, up to MAX_EXTENSIONS a visit).
 * A later booking never cuts a visit short; staff get an alert from its finish-by
 * (S - 20 min) instead. A paid order that is new, firing or ready
 * never frees the table. An unpaid order waiting for payment holds the table until its
 * pay-by time, and once one expires (or a guest cancels one) the table gets
 * REORDER_GRACE_MS to order again.
 */
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { isOrderMidCapture } from "../orders/orderLifecycleRules";
import { PAYMENT_CONFIRM_HOLD_MS, paymentAttempts } from "./seatUsage";

/**
 * How long the others at the table have to say they are still there after "We've all
 * left". Long enough to notice the notice; a wrong release only means reopening the table.
 */
export const LEAVING_GRACE_MS = 5 * 60 * 1000;

const MINUTE_MS = 60 * 1000;

export const CLEARING_MS = 10 * MINUTE_MS;
export const FINISH_BEFORE_BOOKING_MS = 20 * MINUTE_MS;
/** Enough for a quick meal; the guest sees the finish-by time, so the table earns a cover instead of sitting empty. */
export const WALK_IN_MIN_MS = 45 * MINUTE_MS;
export const AFTER_MEAL_MS = 40 * MINUTE_MS;
export const EXTENSION_MS = 15 * MINUTE_MS;
/** Guests may ask for more time this many times a visit. */
export const MAX_EXTENSIONS = 2;
export const NO_ORDER_MS = 30 * MINUTE_MS;
/** After an order expires unpaid or a guest cancels it, those still seated get this long to reorder. */
export const REORDER_GRACE_MS = 10 * MINUTE_MS;

export type VisitReleaseMode = "no_order" | "after_meal";

export interface VisitRelease {
  readonly releaseAtMs: number;
  readonly releaseMode: VisitReleaseMode;
}

export interface VisitIdleFacts {
  /** Any non-cancelled, non-served order (kept for the "We've all left" guard). */
  readonly hasOpenOrder: boolean;
  /** A paid order the kitchen has not finished: never frees the table. */
  readonly hasBlockingOpenOrder: boolean;
  /** When the newest card payment still waiting to go through was started, or null. */
  readonly lastPaymentStartedAtMs: number | null;
  /** Latest served plate (bumpedAtMs ?? createdAtMs), or null if none served. */
  readonly lastServedAtMs: number | null;
  /** The table is held at least until then: an order waiting for payment, or a reorder grace. */
  readonly holdUntilMs: number | null;
}

export function computeVisitRelease(params: {
  readonly openedAtMs: number;
  readonly staffHoldUntilMs?: number;
  readonly extensionsUsedAtMs?: ReadonlyArray<number>;
  readonly hasBlockingOpenOrder: boolean;
  readonly lastServedAtMs: number | null;
  readonly holdUntilMs?: number | null;
}): VisitRelease | null {
  if (params.hasBlockingOpenOrder) {
    return null;
  }
  const held = (releaseAtMs: number) => Math.max(releaseAtMs, params.holdUntilMs ?? 0);
  if (params.lastServedAtMs === null) {
    const noOrderReleaseMs = Math.max(params.openedAtMs + NO_ORDER_MS, params.staffHoldUntilMs ?? 0);
    return { releaseAtMs: held(noOrderReleaseMs), releaseMode: "no_order" };
  }
  // An extension counts only for the round it was asked after; a later round starts clean.
  const lastServedAtMs = params.lastServedAtMs;
  const extensions = (params.extensionsUsedAtMs ?? []).filter((at) => at >= lastServedAtMs).length;
  // Never cut short by a later booking: guests who are still eating stay on the system, so
  // staff get the "ask them to finish" alert instead of a table that looks free but is not.
  return {
    releaseAtMs: held(lastServedAtMs + AFTER_MEAL_MS + extensions * EXTENSION_MS),
    releaseMode: "after_meal",
  };
}

/**
 * Another 15 minutes is available after a meal, up to MAX_EXTENSIONS a visit, and only
 * while the longer visit still ends by the next booking's finish-by.
 */
export function isExtensionAvailable(params: {
  readonly lastServedAtMs: number | null;
  readonly hasBlockingOpenOrder: boolean;
  readonly extensionsUsedAtMs?: ReadonlyArray<number>;
  readonly finishByMs?: number | null;
}): boolean {
  const used = params.extensionsUsedAtMs ?? [];
  if (params.hasBlockingOpenOrder || params.lastServedAtMs === null || used.length >= MAX_EXTENSIONS) {
    return false;
  }
  const lastServedAtMs = params.lastServedAtMs;
  const thisRound = used.filter((at) => at >= lastServedAtMs).length;
  const extendedReleaseMs = lastServedAtMs + AFTER_MEAL_MS + (thisRound + 1) * EXTENSION_MS;
  return (
    params.finishByMs === undefined ||
    params.finishByMs === null ||
    extendedReleaseMs <= params.finishByMs
  );
}

/** A walk-in may open only with at least WALK_IN_MIN_MS before the finish-by. */
export function isWalkInAllowed(params: {
  readonly now: number;
  readonly finishByMs: number;
}): boolean {
  return params.finishByMs - params.now >= WALK_IN_MIN_MS;
}

export async function loadVisitIdleFacts(
  ctx: QueryCtx | MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<VisitIdleFacts> {
  let hasOpenOrder = false;
  let hasBlockingOpenOrder = false;
  let lastServedAtMs: number | null = null;
  let holdUntilMs: number | null = null;
  const holdUntil = (ms: number) => {
    holdUntilMs = Math.max(holdUntilMs ?? 0, ms);
  };
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    if (order.status === "cancelled") {
      // A guest whose order ran out of time, or who cancelled it, gets a moment to reorder.
      const mayReorder =
        order.cancellationCode === "unpaid_timeout" || order.cancellationCode === "guest_cancelled" || order.cancellationCode === "sold_out";
      if (mayReorder && order.cancelledAtMs !== undefined) {
        holdUntil(order.cancelledAtMs + REORDER_GRACE_MS);
      }
      continue;
    }
    if (order.status === "served") {
      const servedAtMs = order.bumpedAtMs ?? order.createdAtMs;
      lastServedAtMs =
        lastServedAtMs === null ? servedAtMs : Math.max(lastServedAtMs, servedAtMs);
      continue;
    }
    hasOpenOrder = true;
    const paid =
      order.paymentStatus === "paid" ||
      isOrderMidCapture(order) ||
      Boolean(order.splitShares?.some((share) => share.paid));
    if (
      paid &&
      (order.status === "new" || order.status === "firing" || order.status === "ready")
    ) {
      hasBlockingOpenOrder = true;
    } else if (order.status === "new" && order.payByMs !== undefined) {
      // Waiting for payment (e.g. paying at the counter): keep the table until it is due.
      holdUntil(order.payByMs);
    }
  }
  // Someone tapping Pay is clearly still at the table: hold it while the card goes through.
  let lastPaymentStartedAtMs: number | null = null;
  for (const checkout of await paymentAttempts(ctx, sessionId)) {
    lastPaymentStartedAtMs = Math.max(lastPaymentStartedAtMs ?? 0, checkout.createdAtMs);
  }
  if (lastPaymentStartedAtMs !== null) {
    holdUntil(lastPaymentStartedAtMs + PAYMENT_CONFIRM_HOLD_MS);
  }
  return {
    hasOpenOrder,
    hasBlockingOpenOrder,
    lastPaymentStartedAtMs,
    lastServedAtMs,
    holdUntilMs,
  };
}

/** Every extension this visit, including one stored before extensions could repeat. */
export function sessionExtensions(session: {
  readonly extensionsUsedAtMs?: ReadonlyArray<number>;
  readonly extensionUsedAtMs?: number;
}): ReadonlyArray<number> {
  return (
    session.extensionsUsedAtMs ??
    (session.extensionUsedAtMs === undefined ? [] : [session.extensionUsedAtMs])
  );
}
