/**
 * Pure order lifecycle rules: timeout windows, refundable Stripe PI collection,
 * piaster math, stale order classification, and refund outcome patches.
 */
import type { Doc } from "../../_generated/dataModel";
import { getCairoServiceDayKey } from "../tables/tableHelpers";

export const KITCHEN_ACK_TIMEOUT_MS = 45 * 60 * 1000;
/** Waited this long with no kitchen touch: first staff nudge. */
export const KITCHEN_NOT_STARTED_ALERT_15_MS = 15 * 60 * 1000;
/** Still untouched at this long: stronger nudge, auto-cancel is 15 minutes away. */
export const KITCHEN_NOT_STARTED_ALERT_30_MS = 30 * 60 * 1000;
/** An unpaid order (split shares still open, or pay at the counter) waits this long. */
export const UNPAID_HOLD_TIMEOUT_MS = 20 * 60 * 1000;
export const SERVICE_CLOSE_AUTO_SERVE_MS = 3 * 60 * 60 * 1000;

export type OrderRefundStatus =
  | "none"
  | "pending"
  | "succeeded"
  | "failed"
  | "manual_cashier";

export type OrderCancellationCode =
  | "kitchen_timeout"
  | "service_close"
  | "unpaid_timeout"
  | "table_closed"
  | "staff_void"
  | "guest_cancelled"
  | "sold_out";

export type RefundableOrderSlice = Pick<
  Doc<"orders">,
  | "paymentStatus"
  | "stripePaymentIntentId"
  | "capturingPaymentIntentId"
  | "processedStripePaymentIntentIds"
  | "splitShares"
  | "doubleCollectionPaymentIntentId"
>;

export type RefundableAmountSlice = Pick<
  Doc<"orders">,
  "paymentStatus" | "totalPiasters" | "splitShares"
>;

export type StaleOrderCheckSlice = Pick<
  Doc<"orders">,
  "status" | "paymentStatus" | "createdAtMs" | "recalledAtMs" | "payByMs" | "paidAtMs"
>;

/**
 * Uncaptured manual-capture PaymentIntent IDs held on an unpaid order.
 * Cancelling these releases the card hold for free (no Stripe refund or fee).
 */
export function collectCancellableHoldIntents(
  order: Partial<RefundableOrderSlice>,
): Array<string> {
  if (order.paymentStatus === "paid") {
    return [];
  }
  const seen = new Set<string>();
  const result: Array<string> = [];
  const push = (raw?: string) => {
    const trimmed = raw?.trim();
    if (!trimmed || seen.has(trimmed)) {
      return;
    }
    seen.add(trimmed);
    result.push(trimmed);
  };
  push(order.capturingPaymentIntentId);
  for (const share of order.splitShares ?? []) {
    if (
      share.paid &&
      share.stripePaymentIntentId &&
      (share.holdStatus === "held" || share.holdStatus === "capturing")
    ) {
      push(share.stripePaymentIntentId);
    }
  }
  return result;
}

/**
 * Returns deduplicated captured Stripe PaymentIntent IDs on an order,
 * excluding uncaptured holds (which are cancelled for free) and
 * `doubleCollectionPaymentIntentId` (which is already refunded separately).
 */
export function collectRefundablePaymentIntents(
  order: Partial<RefundableOrderSlice>,
): Array<string> {
  const excluded = order.doubleCollectionPaymentIntentId?.trim();
  const uncapturedHolds = new Set(collectCancellableHoldIntents(order));
  const releasedHolds = new Set<string>();
  for (const share of order.splitShares ?? []) {
    if (share.holdStatus === "released" && share.stripePaymentIntentId) {
      releasedHolds.add(share.stripePaymentIntentId.trim());
    }
  }
  const seen = new Set<string>();
  const result: Array<string> = [];

  const pushIfValid = (raw?: string) => {
    const trimmed = raw?.trim();
    if (
      !trimmed ||
      trimmed === excluded ||
      uncapturedHolds.has(trimmed) ||
      releasedHolds.has(trimmed) ||
      seen.has(trimmed)
    ) {
      return;
    }
    seen.add(trimmed);
    result.push(trimmed);
  };

  pushIfValid(order.stripePaymentIntentId);
  for (const piId of order.processedStripePaymentIntentIds ?? []) {
    pushIfValid(piId);
  }
  for (const share of order.splitShares ?? []) {
    if (
      share.paid &&
      share.stripePaymentIntentId &&
      share.holdStatus !== "held" &&
      share.holdStatus !== "capturing" &&
      share.holdStatus !== "released"
    ) {
      pushIfValid(share.stripePaymentIntentId);
    }
  }
  return result;
}

/**
 * True when a PaymentIntent on a cancelled order was already accounted for by
 * the order's cancellation refund (or an earlier conflict refund), so a late
 * `payment_intent.succeeded` webhook/reconcile must not refund it again.
 * A PI whose split share was marked `"released"` (never captured when the
 * order was cancelled) returns false — if it was captured concurrently, it
 * still needs a conflict refund.
 */
export function isPaymentIntentCoveredByOrderCancellation(
  order: Partial<RefundableOrderSlice>,
  paymentIntentId: string,
): boolean {
  const trimmed = paymentIntentId.trim();
  if (!trimmed) {
    return false;
  }
  if (
    order.doubleCollectionPaymentIntentId?.trim() === trimmed ||
    (order.processedStripePaymentIntentIds ?? []).some(
      (id) => id.trim() === trimmed,
    )
  ) {
    return true;
  }
  return collectRefundablePaymentIntents(order).includes(trimmed);
}

export type OrderCaptureFieldsSlice = Pick<
  Doc<"orders">,
  | "captureState"
  | "capturingPaymentIntentId"
  | "pendingTipPercent"
  | "pendingTipPiasters"
>;

/** True while an open order is actively capturing Stripe card holds. */
export function isOrderMidCapture(
  order: Pick<Doc<"orders">, "status" | "captureState">,
): boolean {
  return (
    order.status !== "served" &&
    order.status !== "cancelled" &&
    order.captureState === "capturing"
  );
}

export type AdminDeleteBlockReason = "capturing" | "paid" | "card_money_open";

/** Why an order cannot be permanently deleted before it is cancelled and settled. */
export function adminDeleteBlockReason(
  order: Partial<RefundableOrderSlice> & Pick<Doc<"orders">, "status" | "captureState">,
): AdminDeleteBlockReason | null {
  if (order.captureState === "capturing") {
    return "capturing";
  }
  if (order.paymentStatus === "paid" && order.status !== "cancelled") {
    return "paid";
  }
  if (
    order.status !== "cancelled" &&
    (collectRefundablePaymentIntents(order).length > 0 ||
      collectCancellableHoldIntents(order).length > 0)
  ) {
    return "card_money_open";
  }
  return null;
}

/** True when a paid order still carries leftover fields from an in-flight capture. */
export function hasLeftoverCaptureFields(order: OrderCaptureFieldsSlice): boolean {
  return (
    order.captureState === "capturing" ||
    order.capturingPaymentIntentId !== undefined ||
    order.pendingTipPercent !== undefined ||
    order.pendingTipPiasters !== undefined
  );
}

/** Patch that clears in-flight capture fields once an order reaches `paymentStatus: "paid"`. */
export function settledCaptureStateCleanup(order: OrderCaptureFieldsSlice) {
  return {
    captureState:
      order.captureState === "capturing"
        ? ("captured" as const)
        : order.captureState,
    capturingPaymentIntentId: undefined,
    pendingTipPercent: undefined,
    pendingTipPiasters: undefined,
  };
}

/**
 * Piasters Stripe can give back: only captured card shares (uncaptured holds
 * are cancelled for free and never charged), or the full total of a paid order.
 */
export function computeRefundablePiasters(
  order: RefundableAmountSlice,
): number {
  let cardShareSum = 0;
  let hasCapturedCardShare = false;
  for (const share of order.splitShares ?? []) {
    if (
      share.paid &&
      share.stripePaymentIntentId &&
      share.holdStatus !== "held" &&
      share.holdStatus !== "capturing" &&
      share.holdStatus !== "released"
    ) {
      hasCapturedCardShare = true;
      cardShareSum += Math.max(0, Math.round(share.amountPiasters - (share.refundPiasters ?? 0)));
    }
  }
  if (hasCapturedCardShare) {
    return cardShareSum;
  }
  return order.paymentStatus === "paid" ? Math.max(0, Math.round(order.totalPiasters)) : 0;
}

export type KitchenWaitAlert = "none" | "late_15" | "late_30";

export type KitchenWaitAlertSlice = Pick<
  Doc<"orders">,
  "status" | "paymentStatus" | "createdAtMs" | "paidAtMs"
>;

/**
 * How long a paid, untouched ticket has been sitting: "new" means the kitchen
 * has not ticked a line or bumped it, so staff get nudged before the
 * 45-minute auto-cancel in shouldCancelStaleNewOrder fires.
 */
export function kitchenWaitAlert(
  order: KitchenWaitAlertSlice,
  now: number,
): KitchenWaitAlert {
  if (order.status !== "new" || order.paymentStatus !== "paid") {
    return "none";
  }
  const waitedMs = now - (order.paidAtMs ?? order.createdAtMs);
  if (waitedMs >= KITCHEN_NOT_STARTED_ALERT_30_MS) {
    return "late_30";
  }
  return waitedMs >= KITCHEN_NOT_STARTED_ALERT_15_MS ? "late_15" : "none";
}

export function shouldCancelStaleNewOrder(
  order: StaleOrderCheckSlice,
  now: number,
): "kitchen_timeout" | "unpaid_timeout" | "service_close" | null {
  if (order.status !== "new") {
    return null;
  }
  if (getCairoServiceDayKey(order.createdAtMs) !== getCairoServiceDayKey(now)) {
    return "service_close";
  }
  const dueAtMs =
    order.paymentStatus === "paid"
      ? // A split order reaches the kitchen when its last share is paid, not when placed.
        (order.paidAtMs ?? order.createdAtMs) + KITCHEN_ACK_TIMEOUT_MS
      : (order.payByMs ?? order.createdAtMs + UNPAID_HOLD_TIMEOUT_MS);
  if (now >= dueAtMs) {
    return order.paymentStatus === "paid" ? "kitchen_timeout" : "unpaid_timeout";
  }
  return null;
}

export function shouldAutoServeStaleCookingOrder(
  order: StaleOrderCheckSlice,
  now: number,
): boolean {
  if (
    order.paymentStatus !== "paid" ||
    (order.status !== "firing" && order.status !== "ready")
  ) {
    return false;
  }
  // A recalled plate is back on the line from the recall, not from when it was first ordered.
  const onLineSinceMs = Math.max(order.createdAtMs, order.recalledAtMs ?? 0);
  return (
    getCairoServiceDayKey(onLineSinceMs) !== getCairoServiceDayKey(now) ||
    now - onLineSinceMs >= SERVICE_CLOSE_AUTO_SERVE_MS
  );
}

export interface CancellationRefundPlan {
  readonly piIds: Array<string>;
  readonly refundStatus: OrderRefundStatus;
  readonly expectedRefundCount: number | undefined;
  readonly refundablePiasters: number;
}

export function planOrderCancellationRefund(
  order: Partial<RefundableOrderSlice> & RefundableAmountSlice,
): CancellationRefundPlan {
  const piIds = collectRefundablePaymentIntents(order);
  const hasPaidCashShare = Boolean(
    order.splitShares?.some(
      (s) => s.paid && s.paidChannel === "cashier" && s.amountPiasters - (s.refundPiasters ?? 0) > 0,
    ),
  );
  const refundStatus: OrderRefundStatus =
    piIds.length > 0
      ? "pending"
      : order.paymentStatus === "paid" || hasPaidCashShare
        ? "manual_cashier"
        : "none";
  return {
    piIds,
    refundStatus,
    expectedRefundCount: piIds.length > 0 ? piIds.length : undefined,
    refundablePiasters: computeRefundablePiasters(order),
  };
}

/** Starts the note telling the cashier to hand back the cash part of a cancelled split. */
export const CASH_HANDBACK_PREFIX = "Hand back ";

/** A card refund's result never wipes the cash hand-back note left on the order. */
export function withCashNote(previous: string | undefined, detail: string | undefined): string | undefined {
  const cashNote = previous?.startsWith(CASH_HANDBACK_PREFIX) ? previous.split(" | ")[0] : undefined;
  return [cashNote, detail].filter(Boolean).join(" | ") || undefined;
}

export function computeOrderRefundOutcomePatch(
  order: RefundableAmountSlice &
    Pick<
      Doc<"orders">,
      "refundId" | "refundIds" | "expectedRefundCount" | "refundStatus" | "refundError"
    >,
  outcome: {
    readonly paymentIntentId: string;
    readonly ok: boolean;
    readonly refundId?: string;
    readonly refundStatus?: string;
    readonly errorDetail?: string;
    readonly now: number;
  },
) {
  if (
    !outcome.ok ||
    outcome.refundStatus === "failed" ||
    outcome.refundStatus === "canceled"
  ) {
    return {
      refundStatus: (outcome.refundStatus === "retrying" &&
      order.refundStatus !== "failed"
        ? "pending"
        : "failed") as OrderRefundStatus,
      refundError: withCashNote(order.refundError, outcome.errorDetail?.slice(0, 200)),
    };
  }
  if (outcome.refundStatus === "pending") {
    return {
      refundId: outcome.refundId ?? order.refundId,
      refundStatus: (order.refundStatus === "failed"
        ? "failed"
        : "pending") as OrderRefundStatus,
    };
  }
  const refundToken =
    outcome.refundId ??
    (outcome.refundStatus === "already_refunded"
      ? `already_refunded:${outcome.paymentIntentId}`
      : undefined);
  const existingIds = order.refundIds ?? [];
  const nextRefundIds =
    refundToken && !existingIds.includes(refundToken)
      ? [...existingIds, refundToken]
      : [...existingIds];
  const allDone = nextRefundIds.length >= (order.expectedRefundCount ?? 1);
  if (allDone) {
    return {
      refundId: outcome.refundId ?? order.refundId,
      refundIds: nextRefundIds,
      refundStatus: "succeeded" as OrderRefundStatus,
      refundedAtMs: outcome.now,
      refundedPiasters: computeRefundablePiasters(order),
      refundError: withCashNote(order.refundError, undefined),
    };
  }
  return {
    refundId: outcome.refundId ?? order.refundId,
    refundIds: nextRefundIds,
    refundStatus: (order.refundStatus === "failed"
      ? "failed"
      : "pending") as OrderRefundStatus,
  };
}
