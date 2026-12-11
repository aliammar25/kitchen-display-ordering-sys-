/** Stripe refunds for cancelled orders and for part of a split share (Node actions only). */
import type Stripe from "stripe";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import type { ActionCtx } from "../../_generated/server";
import { classifyStripeRefundError } from "./doubleCollectionDb";
import { classifyStripeCaptureError, nextCancelRetryDelayMs } from "./holdDecision";
import { getStripeClient } from "./stripeClient";

/**
 * Convex never retries a scheduled action, so a refund that meets a passing Stripe or
 * network error schedules itself again (same idempotency key, so it can never refund
 * twice) before it is given up and flagged for staff.
 */
const MAX_REFUND_ATTEMPTS = 5;
const retryDelayMs = (attempt: number) => 30_000 * 2 ** attempt;

export interface WholeRefundArgs {
  readonly paymentIntentId: string;
  readonly reason: "duplicate" | "requested_by_customer";
  readonly pendingCheckoutId?: Id<"pendingCheckouts">;
  readonly ticketCode?: string;
  readonly kind: "unfulfilled_checkout" | "double_collection" | "order_cancelled";
  readonly failureReason?: string;
  /** Retries already made after passing errors (0 or missing on the first run). */
  readonly attempt?: number;
}

/** Stable idempotency key for a whole-intent refund so retries can never double-refund. */
export function wholeRefundIdempotencyKey(paymentIntentId: string): string {
  return `auto-refund-${paymentIntentId}`;
}

/** Refunds whatever is left on a PaymentIntent and records the outcome on the order. */
export async function refundWholeIntent(
  ctx: ActionCtx,
  args: WholeRefundArgs,
): Promise<{ readonly ok: boolean }> {
  try {
    const stripe = getStripeClient();
    const refund = await stripe.refunds.create(
      {
        payment_intent: args.paymentIntentId,
        reason: args.reason,
        metadata: {
          kind: args.kind,
          ticketCode: args.ticketCode ?? "",
          failureReason: args.failureReason ?? "",
        },
      },
      { idempotencyKey: wholeRefundIdempotencyKey(args.paymentIntentId) },
    );

    const refundStatus = refund.status ?? "pending";
    const failed = refundStatus === "failed" || refundStatus === "canceled";
    await ctx.runMutation(internal.orders.recordStripeRefundResultInternal, {
      paymentIntentId: args.paymentIntentId,
      pendingCheckoutId: args.pendingCheckoutId,
      ticketCode: args.ticketCode,
      ok: !failed,
      refundId: refund.id,
      refundStatus,
      errorDetail: failed ? `Stripe refund status: ${refundStatus}` : undefined,
      kind: args.kind,
    });
    return { ok: !failed };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const disposition = classifyStripeRefundError(error);
    const alreadyRefunded = disposition === "already_refunded";
    const attempt = args.attempt ?? 0;
    const retry = disposition === "retryable" && attempt + 1 < MAX_REFUND_ATTEMPTS;
    let existingRefundId: string | undefined;
    if (alreadyRefunded) {
      try {
        // Resolve the real refund id so retrying a multi-share split never double-counts
        // an already-recorded share under a synthetic `already_refunded:<piId>` token.
        const existing = await getStripeClient().refunds.list({
          payment_intent: args.paymentIntentId,
          limit: 1,
        });
        existingRefundId = existing.data[0]?.id;
      } catch (listError) {
        console.warn("Could not look up existing Stripe refund id:", args.paymentIntentId, listError);
      }
    }
    await ctx.runMutation(internal.orders.recordStripeRefundResultInternal, {
      paymentIntentId: args.paymentIntentId,
      pendingCheckoutId: args.pendingCheckoutId,
      ticketCode: args.ticketCode,
      ok: alreadyRefunded,
      refundId: existingRefundId,
      refundStatus: alreadyRefunded ? "already_refunded" : retry ? "retrying" : "failed",
      errorDetail: detail,
      kind: args.kind,
    });
    if (alreadyRefunded) {
      return { ok: true };
    }
    if (retry) {
      await ctx.scheduler.runAfter(retryDelayMs(attempt), internal.stripe.refundStripePaymentIntentInternal, {
        ...args,
        attempt: attempt + 1,
      });
    }
    return { ok: false };
  }
}

/** Refunds part of a PaymentIntent (piasters are EGP minor units, as Stripe expects). */
export async function refundIntentPortion(
  ctx: ActionCtx,
  args: {
    readonly paymentIntentId: string;
    readonly amountPiasters: number;
    readonly ticketCode: string;
    readonly refundKey: string;
    readonly attempt?: number;
  },
): Promise<{ readonly ok: boolean }> {
  const amount = Math.round(args.amountPiasters);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: true };
  }
  try {
    const refund = await getStripeClient().refunds.create(
      {
        payment_intent: args.paymentIntentId,
        amount,
        reason: "requested_by_customer",
        metadata: { kind: "split_dishes_removed", ticketCode: args.ticketCode },
      },
      { idempotencyKey: args.refundKey },
    );
    const failed = refund.status === "failed" || refund.status === "canceled";
    await ctx.runMutation(internal.tableSeats.recordShareRefundInternal, {
      ticketCode: args.ticketCode,
      ok: !failed,
      refundId: refund.id,
      amountPiasters: amount,
      errorDetail: failed ? `Stripe refund status: ${refund.status}` : undefined,
    });
    return { ok: !failed };
  } catch (error) {
    const disposition = classifyStripeRefundError(error);
    const attempt = args.attempt ?? 0;
    if (disposition === "retryable" && attempt + 1 < MAX_REFUND_ATTEMPTS) {
      await ctx.scheduler.runAfter(retryDelayMs(attempt), internal.stripe.refundSharePortionInternal, {
        ...args,
        attempt: attempt + 1,
      });
      return { ok: false };
    }
    // A whole-order refund (cancellation) already gave this money back: nothing is owed.
    if (disposition === "already_refunded") {
      return { ok: true };
    }
    await ctx.runMutation(internal.tableSeats.recordShareRefundInternal, {
      ticketCode: args.ticketCode,
      ok: false,
      amountPiasters: amount,
      errorDetail: error instanceof Error ? error.message : String(error),
    });
    return { ok: false };
  }
}

async function wasOrderPaymentCaptured(paymentIntentId: string): Promise<boolean> {
  try {
    const pi = await getStripeClient().paymentIntents.retrieve(paymentIntentId);
    return pi.status === "succeeded" && pi.metadata?.flow === "cashier_hold_upgrade";
  } catch {
    return false;
  }
}

/**
 * Cancels an uncaptured PaymentIntent hold with bounded backoff retries (30s, 2m, 10m)
 * on transient Stripe/network errors, using a fresh idempotency key per attempt so
 * Stripe never replays a saved 5xx. Never retries already-canceled/succeeded intents.
 */
export async function cancelPaymentIntentWithRetry(
  ctx: ActionCtx,
  args: {
    readonly paymentIntentId: string;
    readonly ticketCode?: string;
    readonly attempt?: number;
  },
): Promise<{ readonly ok: boolean }> {
  const attempt = args.attempt ?? 0;
  try {
    const stripe = getStripeClient();
    await stripe.paymentIntents.cancel(args.paymentIntentId, undefined, {
      idempotencyKey: `cancel-${args.paymentIntentId}-a${attempt}`,
    });
    await ctx.runMutation(internal.orders.recordStripeEventInternal, {
      eventType: "payment_intent.cancel_hold",
      paymentIntentId: args.paymentIntentId,
      flow: "hold_cancel",
      ticketCode: args.ticketCode,
      outcome: "canceled",
    });
    return { ok: true };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const disposition = classifyStripeCaptureError(error);
    const code =
      error && typeof error === "object" && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;
    if (disposition === "unexpected_state" || code === "resource_missing") {
      await ctx.runMutation(internal.orders.recordStripeEventInternal, {
        eventType: "payment_intent.cancel_hold",
        paymentIntentId: args.paymentIntentId,
        flow: "hold_cancel",
        ticketCode: args.ticketCode,
        outcome: "cancel_already_terminal",
        errorDetail: detail,
      });
      // An order payment may have been charged after all (a capture that landed late):
      // the reconcile settles it like the webhook would (a cancelled order is refunded
      // once), so the refund never waits on Stripe.
      if (code !== "resource_missing" && (await wasOrderPaymentCaptured(args.paymentIntentId))) {
        await ctx.scheduler.runAfter(0, internal.stripe.reconcilePaymentHoldInternal, {
          paymentIntentId: args.paymentIntentId,
        });
      }
      return { ok: false };
    }
    const delayMs = disposition === "retryable" ? nextCancelRetryDelayMs(attempt) : null;
    if (delayMs !== null) {
      await ctx.runMutation(internal.orders.recordStripeEventInternal, {
        eventType: "payment_intent.cancel_hold",
        paymentIntentId: args.paymentIntentId,
        flow: "hold_cancel",
        ticketCode: args.ticketCode,
        outcome: "cancel_retrying",
        errorDetail: `attempt ${attempt + 1} failed (${detail}); retrying in ${Math.round(delayMs / 1000)}s`,
      });
      await ctx.scheduler.runAfter(delayMs, internal.stripe.cancelPaymentIntentInternal, {
        paymentIntentId: args.paymentIntentId,
        ticketCode: args.ticketCode,
        attempt: attempt + 1,
      });
      return { ok: false };
    }
    await ctx.runMutation(internal.orders.recordStripeEventInternal, {
      eventType: "payment_intent.cancel_hold",
      paymentIntentId: args.paymentIntentId,
      flow: "hold_cancel",
      ticketCode: args.ticketCode,
      outcome: "cancel_failed_needs_staff",
      errorDetail: detail,
    });
    return { ok: false };
  }
}

/** A hold that can't be cancelled was either already released, or captured by a racing path: money with no order goes back. */
export async function settleUncancellableHold(stripe: Stripe, paymentIntentId: string): Promise<boolean> {
  try {
    const fresh = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (fresh.status === "succeeded") {
      console.error(`cancelStripeHold: ${paymentIntentId} was captured; refunding`);
      await stripe.refunds.create({ payment_intent: paymentIntentId }, { idempotencyKey: wholeRefundIdempotencyKey(paymentIntentId) });
    }
    return fresh.status === "canceled" || fresh.status === "succeeded";
  } catch (error) {
    console.warn(`cancelStripeHold recheck failed for ${paymentIntentId}:`, error);
    return false;
  }
}
