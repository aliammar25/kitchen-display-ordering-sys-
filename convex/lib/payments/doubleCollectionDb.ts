/**
 * Automatic conflict & duplicate-charge safety net.
 *
 * Edge cases this protects against:
 * 1. `double_collection`: a customer starts paying by card online at the exact same moment
 *    the cashier marks the order paid in cash at the counter.
 * 2. `cancelled_order`: a card payment settles after staff already cancelled the order.
 * 3. `share_changed`: a card payment for a split share settles after the shares were
 *    recalculated (a guest's dishes were taken out), so it no longer matches what is owed.
 *
 * In both cases, we log an audit alert and automatically schedule a Stripe refund so a
 * guest is never charged twice or charged for a cancelled meal.
 */
import { internal } from "../../_generated/api";
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { writeSystemAuditLog } from "../auth/rbac";
import { releaseCheckoutLineClaims } from "./cartClaimsDb";
import type { PendingCheckoutStatus } from "./holdDecision";
import { insertStripeEventLog } from "./stripeLogDb";

export type OrderConflictKind = "double_collection" | "cancelled_order" | "share_changed";

export interface OrderConflictRefundInput {
  readonly kind: OrderConflictKind;
  readonly order: Doc<"orders">;
  readonly paymentIntentId: string;
  readonly amountPiasters: number;
  readonly stripeEventId?: string;
}

const CONFLICT_SPECS = {
  double_collection: (order: Doc<"orders">, paymentIntentId: string) => ({
    consumedFlow: "double_collection_refund" as const,
    eventOutcome: "double_collection_refund_scheduled",
    eventErrorDetail: `Order #${order.ticketCode} already paid via ${order.paidChannel ?? "unknown"}; refunding duplicate PI ${paymentIntentId}`,
    auditAction: "payment.double_collection_alert",
    auditSummary: `Duplicate card charge (${paymentIntentId}) received on already-paid order #${order.ticketCode} (${order.paidChannel ?? "cashier"}) — automatic refund scheduled.`,
    refundReason: "duplicate" as const,
    refundKind: "double_collection" as const,
    failureReason: undefined,
    errorCode: "double_collection_refunded" as const,
  }),
  cancelled_order: (order: Doc<"orders">, paymentIntentId: string) => ({
    consumedFlow: "cancelled_order_refund" as const,
    eventOutcome: "cancelled_order_refund_scheduled",
    eventErrorDetail: `Captured PI ${paymentIntentId} landed on cancelled order #${order.ticketCode} — automatic refund scheduled.`,
    auditAction: "payment.cancelled_order_capture_alert",
    auditSummary: `Captured card charge (${paymentIntentId}) received on cancelled order #${order.ticketCode} — automatic refund scheduled.`,
    refundReason: "requested_by_customer" as const,
    refundKind: "unfulfilled_checkout" as const,
    failureReason: "order_cancelled",
    errorCode: "cancelled_order_refunded" as const,
  }),
  share_changed: (order: Doc<"orders">, paymentIntentId: string) => ({
    consumedFlow: "double_collection_refund" as const,
    eventOutcome: "share_changed_refund_scheduled",
    eventErrorDetail: `Order #${order.ticketCode} shares changed while PI ${paymentIntentId} was paying; refunding it`,
    auditAction: "payment.share_changed_refund",
    auditSummary: `Card payment (${paymentIntentId}) on order #${order.ticketCode} was short of what was owed (the bill or split changed) — automatic refund scheduled.`,
    refundReason: "requested_by_customer" as const,
    refundKind: "double_collection" as const,
    failureReason: undefined,
    errorCode: "share_changed_refunded" as const,
  }),
} as const;

/**
 * Records a conflicting Stripe capture (already-paid double collection or capture
 * landing on a cancelled order), writes event + audit logs, and schedules an
 * automatic Stripe refund.
 */
export async function recordAndRefundOrderConflict(
  ctx: MutationCtx,
  input: OrderConflictRefundInput,
) {
  const { kind, order, paymentIntentId, amountPiasters, stripeEventId } = input;
  const now = Date.now();
  const spec = CONFLICT_SPECS[kind](order, paymentIntentId);
  // The conflicting charge is refunded here and recorded in consumedStripeIntents (which
  // stops replays). It stays out of processedStripePaymentIntentIds, so a later
  // cancellation never refunds it a second time, however many conflicts an order has.
  await ctx.db.patch("orders", order._id, {
    doubleCollectionAlert: true,
    doubleCollectionPaymentIntentId: paymentIntentId,
    pendingStripePaymentIntentId: undefined,
  });

  await ctx.db.insert("consumedStripeIntents", {
    paymentIntentId,
    ticketCode: order.ticketCode,
    flow: spec.consumedFlow,
    amountPiasters: Math.max(0, Math.round(amountPiasters)),
    consumedAtMs: now,
  });

  await insertStripeEventLog(ctx, {
    stripeEventId,
    eventType: "payment_intent.succeeded",
    paymentIntentId,
    flow: "cashier_hold_upgrade",
    ticketCode: order.ticketCode,
    outcome: spec.eventOutcome,
    errorDetail: spec.eventErrorDetail,
  });

  await writeSystemAuditLog(ctx, {
    action: spec.auditAction,
    targetType: "order",
    targetId: order.ticketCode,
    summary: spec.auditSummary,
  });

  await ctx.scheduler.runAfter(
    0,
    internal.stripe.refundStripePaymentIntentInternal,
    {
      paymentIntentId,
      reason: spec.refundReason,
      ticketCode: order.ticketCode,
      kind: spec.refundKind,
      failureReason: spec.failureReason,
    },
  );

  return {
    ok: false as const,
    errorCode: spec.errorCode,
    ticketCode: order.ticketCode,
  };
}

export type CartCaptureGate =
  | "already_fulfilled"
  | "complete"
  | "already_refunding"
  | "split_not_capturable"
  | "reject_and_refund";

/**
 * Decides whether `completeCartCaptureRecord` may create an order for a captured
 * `table_checkout` PaymentIntent. Only a live single-payer `"capturing"` draft
 * may be fulfilled here; terminal or aborted drafts are rejected without creating
 * an order so the charge is refunded once instead of creating a phantom ticket.
 */
export function classifyCartCaptureStatus(
  status: PendingCheckoutStatus,
  hasTicketCode: boolean,
  isMultiDinerSplit: boolean,
): CartCaptureGate {
  if (status === "fulfilled" && hasTicketCode) {
    return "already_fulfilled";
  }
  if (status === "needs_refund" || status === "refunded") {
    return "already_refunding";
  }
  if (status === "capturing") {
    return isMultiDinerSplit ? "split_not_capturable" : "complete";
  }
  return "reject_and_refund";
}

/**
 * Schedules a one-time automatic refund when a `table_checkout` PaymentIntent
 * was captured on Stripe but its `pendingCheckouts` row is missing or no longer
 * in `"capturing"` (e.g. a concurrent stale takeover released the hold).
 */
export async function refundUnfulfilledCartCapture(
  ctx: MutationCtx,
  args: {
    readonly stripePaymentIntentId: string;
    readonly pending: Doc<"pendingCheckouts"> | null;
    readonly failureReason: string;
    readonly stripeEventId?: string;
    readonly eventType?: string;
    readonly now: number;
  },
) {
  const { pending, failureReason } = args;
  if (pending) {
    await releaseCheckoutLineClaims(ctx, pending._id, pending.claimedCartItemIds);
    await ctx.db.patch("pendingCheckouts", pending._id, {
      status: "needs_refund",
      failureReason: pending.failureReason ?? failureReason,
      updatedAtMs: args.now,
    });
  }
  await insertStripeEventLog(ctx, {
    stripeEventId: args.stripeEventId,
    eventType: args.eventType ?? "payment_intent.succeeded",
    paymentIntentId: args.stripePaymentIntentId,
    flow: "table_checkout",
    outcome: pending ? "needs_refund" : "missing_pending_checkout_refund_scheduled",
    errorDetail: failureReason,
  });
  await writeSystemAuditLog(ctx, {
    action: "payment.captured_unfulfilled_alert",
    targetType: "payment_intent",
    targetId: args.stripePaymentIntentId,
    summary: pending
      ? `Captured checkout PI ${args.stripePaymentIntentId} (Table ${pending.tableNumber}) rejected in status "${pending.status}" (${failureReason}) — automatic refund scheduled.`
      : `Captured table_checkout PI ${args.stripePaymentIntentId} had no pending draft — automatic refund scheduled.`,
  });
  await ctx.scheduler.runAfter(
    0,
    internal.stripe.refundStripePaymentIntentInternal,
    {
      paymentIntentId: args.stripePaymentIntentId,
      reason: "requested_by_customer",
      pendingCheckoutId: pending?._id,
      kind: "unfulfilled_checkout",
      failureReason: pending?.failureReason ?? failureReason,
    },
  );
}

/** Refunds captured PIs if their order row was deleted before capture completion ran. */
export async function refundCapturedOnMissingOrder(
  ctx: MutationCtx,
  args: {
    readonly orderId: string;
    readonly capturedIntents: ReadonlyArray<{
      readonly paymentIntentId: string;
      readonly amountPiasters: number;
    }>;
    readonly now: number;
  },
): Promise<number> {
  let scheduled = 0;
  for (const captured of args.capturedIntents) {
    const seen = await ctx.db
      .query("consumedStripeIntents")
      .withIndex("by_payment_intent", (q) => q.eq("paymentIntentId", captured.paymentIntentId))
      .unique();
    if (seen?.flow === "cancelled_order_refund" || seen?.flow === "double_collection_refund") {
      continue;
    }
    scheduled += 1;
    if (!seen) {
      await ctx.db.insert("consumedStripeIntents", {
        paymentIntentId: captured.paymentIntentId,
        ticketCode: args.orderId,
        flow: "cancelled_order_refund",
        amountPiasters: Math.max(0, Math.round(captured.amountPiasters)),
        consumedAtMs: args.now,
      });
    }
    await ctx.scheduler.runAfter(0, internal.stripe.refundStripePaymentIntentInternal, {
      paymentIntentId: captured.paymentIntentId,
      reason: "requested_by_customer",
      kind: "unfulfilled_checkout",
      failureReason: "order_deleted",
    });
  }
  if (scheduled > 0) {
    await writeSystemAuditLog(ctx, {
      action: "payment.cancelled_order_capture_alert",
      targetType: "order",
      targetId: args.orderId,
      summary: `Order ${args.orderId} was deleted before capture finished; scheduled refund for ${scheduled} captured PI(s).`,
    });
  }
  return scheduled;
}

export type PendingSettlementGate =
  | "already_fulfilled"
  | "complete_capture"
  | "already_refunding"
  | "reject_and_refund"
  | "settle_legacy";

/**
 * Decides how `settlePendingCheckoutRecord` handles a captured `table_checkout`
 * PI: `"capturing"` completes via `completeCartCaptureRecord`, `"hold_released"`
 * and `"canceled"` refund without creating an order, and `"pending"` keeps the
 * legacy automatic-capture fallback path.
 */
export function classifyPendingSettlementStatus(
  status: PendingCheckoutStatus,
  hasTicketCode: boolean,
): PendingSettlementGate {
  if (status === "fulfilled" && hasTicketCode) {
    return "already_fulfilled";
  }
  if (status === "capturing") {
    return "complete_capture";
  }
  if (status === "needs_refund" || status === "refunded") {
    return "already_refunding";
  }
  if (status === "hold_released" || status === "canceled") {
    return "reject_and_refund";
  }
  return "settle_legacy";
}

/**
 * Replaces `order.stripePaymentIntentId` when a reverted capture failure strips
 * that PI from its share, so a later cancellation never tries to refund it.
 */
export function nextOrderPrimaryPaymentIntentId(
  current: string | undefined,
  failedPiId: string,
  remainingShares:
    | ReadonlyArray<{ readonly paid: boolean; readonly stripePaymentIntentId?: string }>
    | undefined,
): string | undefined {
  if (current !== failedPiId) {
    return current;
  }
  return remainingShares?.find((s) => s.paid && s.stripePaymentIntentId)
    ?.stripePaymentIntentId;
}

export type RefundErrorDisposition =
  | "already_refunded"
  | "terminal"
  | "retryable";

/**
 * Classifies Stripe refund errors so transient 5xx / 429 / connection blips
 * are re-thrown for Convex scheduled-action retry, while `charge_already_refunded`
 * is an idempotent success and non-429 4xx errors terminate cleanly.
 */
export function classifyStripeRefundError(
  error: unknown,
): RefundErrorDisposition {
  const err =
    error && typeof error === "object"
      ? (error as {
          readonly code?: unknown;
          readonly type?: unknown;
          readonly statusCode?: unknown;
        })
      : null;
  const code = typeof err?.code === "string" ? err.code : undefined;
  const type = typeof err?.type === "string" ? err.type : undefined;
  const statusCode =
    typeof err?.statusCode === "number" ? err.statusCode : undefined;

  if (code === "charge_already_refunded") {
    return "already_refunded";
  }
  if (
    type === "StripeConnectionError" ||
    type === "StripeAPIError" ||
    type === "StripeRateLimitError" ||
    statusCode === 429 ||
    (statusCode !== undefined && statusCode >= 500)
  ) {
    return "retryable";
  }
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
    return "terminal";
  }
  return "retryable";
}
