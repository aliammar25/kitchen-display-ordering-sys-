/** Node.js Stripe action runners for manual-capture card holds: capture, free cancel, batch split capture, 15s crash reconcile. */
import { settleUncancellableHold } from "./stripeRefunds";
import type Stripe from "stripe";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import type { ActionCtx } from "../../_generated/server";
import { getVenueConfig } from "../core/venueConfig";
import { holdReleaseMessage } from "./checkoutRejection";
import { orderPaidArgsFromIntent } from "./intentMetadata";
import {
  classifyStripeCaptureError,
  type OrderHoldCaptureEntry,
} from "./holdDecision";
import { getStripeClient } from "./stripeClient";

export interface HoldActionResult {
  readonly ok: boolean;
  readonly ticketCode?: string;
  readonly trackingToken?: string;
  readonly stripeReceiptUrl?: string;
  readonly holdReleased?: boolean;
  readonly splitHeld?: boolean;
  readonly capturing?: boolean;
  readonly refunded?: boolean;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export function extractReceiptUrl(pi: Stripe.PaymentIntent): string | undefined {
  const charge =
    pi.latest_charge && typeof pi.latest_charge !== "string"
      ? pi.latest_charge
      : null;
  return charge?.receipt_url ?? undefined;
}
/** Releases an uncaptured PaymentIntent hold for free (fresh key per attempt so 5xx never sticks). */
export async function cancelStripeHold(
  stripe: Stripe,
  paymentIntentId: string,
  attemptKey: string = `t${Date.now()}`,
): Promise<boolean> {
  try {
    await stripe.paymentIntents.cancel(paymentIntentId, undefined, {
      idempotencyKey: `cancel-${paymentIntentId}-${attemptKey}`,
    });
    return true;
  } catch (error) {
    if (classifyStripeCaptureError(error) === "unexpected_state") {
      return settleUncancellableHold(stripe, paymentIntentId);
    }
    console.warn(`cancelStripeHold failed for ${paymentIntentId}:`, error);
    return false;
  }
}

type CaptureSingleOutcome =
  | { readonly ok: true; readonly pi: Stripe.PaymentIntent }
  | {
      readonly ok: false;
      readonly disposition: "retryable" | "terminal";
      readonly detail: string;
    };

/** "processing" / "requires_capture" after an unexpected-state error mean another capture may be mid-flight. */
export function isCaptureInFlightStatus(status: string): boolean {
  return status === "processing" || status === "requires_capture";
}

/** Captures a held PaymentIntent (full or partial); fresh key per retry avoids replayed 5xx. */
export async function captureStripeHold(
  stripe: Stripe,
  entry: OrderHoldCaptureEntry,
  attemptKey: string = `t${Date.now()}`,
): Promise<CaptureSingleOutcome> {
  try {
    const params: Stripe.PaymentIntentCaptureParams = entry.isPartial
      ? { amount_to_capture: entry.amountToCapturePiasters, expand: ["latest_charge"] }
      : { expand: ["latest_charge"] };
    const captured = await stripe.paymentIntents.capture(entry.paymentIntentId, params, {
      idempotencyKey: `capture-${entry.paymentIntentId}-${attemptKey}`,
    });
    return { ok: true, pi: captured };
  } catch (error) {
    const disposition = classifyStripeCaptureError(error);
    if (disposition === "unexpected_state") {
      try {
        const fresh = await stripe.paymentIntents.retrieve(entry.paymentIntentId, { expand: ["latest_charge"] });
        if (fresh.status === "succeeded") {
          return { ok: true, pi: fresh };
        }
        // Another capture still in flight: failing here would refund a paid meal.
        return { ok: false, disposition: isCaptureInFlightStatus(fresh.status) ? "retryable" : "terminal", detail: `PaymentIntent in state ${fresh.status}` };
      } catch (error_) {
        return { ok: false, disposition: "retryable", detail: error_ instanceof Error ? error_.message : String(error_) };
      }
    }
    return { ok: false, disposition, detail: error instanceof Error ? error.message : String(error) };
  }
}

export async function settleCartHoldAction(
  ctx: ActionCtx,
  stripe: Stripe,
  pi: Stripe.PaymentIntent,
  opts: {
    readonly allowStaleCaptureTakeover?: boolean;
    readonly eventType?: string;
  },
): Promise<HoldActionResult> {
  const authorizedAmount = pi.amount_capturable || pi.amount;
  const decision = await ctx.runMutation(internal.orders.decideCartHoldInternal, {
    stripePaymentIntentId: pi.id,
    authorizedAmountPiasters: authorizedAmount,
    allowStaleCaptureTakeover: opts.allowStaleCaptureTakeover,
    eventType: opts.eventType,
  });

  if (decision.decision === "already_fulfilled") {
    return { ok: true, ticketCode: decision.ticketCode, trackingToken: decision.trackingToken, stripeReceiptUrl: extractReceiptUrl(pi) };
  }
  if (decision.decision === "already_capturing") {
    return { ok: false, capturing: true, errorEn: "Payment is confirming with the kitchen. One moment...", errorAr: "جاري تأكيد الدفع مع المطبخ. لحظة واحدة..." };
  }
  if (decision.decision === "already_released" || decision.decision === "cancel") {
    await cancelStripeHold(stripe, pi.id);
    return { ok: false, holdReleased: true, ...holdReleaseMessage(decision.reason) };
  }
  if (decision.decision === "split_held") {
    return { ok: true, splitHeld: true, ticketCode: decision.ticketCode, trackingToken: decision.trackingToken };
  }

  const captured = await captureStripeHold(stripe, {
    paymentIntentId: pi.id,
    amountToCapturePiasters: decision.amountToCapturePiasters,
    authorizedPiasters: decision.amountToCapturePiasters,
    isPartial: false,
  });

  if (!captured.ok) {
    if (captured.disposition === "retryable") {
      return {
        ok: false,
        capturing: true,
        errorEn: "Confirming payment with your bank. Check your order tracker in a moment.",
        errorAr: "جاري تأكيد الدفع مع البنك. راجع صفحة المتابعة بعد لحظة.",
      };
    }
    await ctx.runMutation(internal.orders.recordCartCaptureFailureInternal, { stripePaymentIntentId: pi.id, detail: captured.detail });
    // Scheduled so a failed Stripe call retries with backoff and alerts staff, unlike a bare cancelStripeHold.
    await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, { paymentIntentId: pi.id });
    return {
      ok: false,
      holdReleased: true,
      errorEn: "Your card could not be charged and no order was placed. Please try another card.",
      errorAr: "مقدرناش نخصم من الكارت والأوردر ماتبعتش. جرب كارت تاني.",
    };
  }

  const receiptUrl = extractReceiptUrl(captured.pi);
  const completed = await ctx.runMutation(
    internal.orders.completeCartCaptureInternal,
    {
      stripePaymentIntentId: pi.id,
      capturedPiasters: captured.pi.amount_received || captured.pi.amount,
      stripeReceiptUrl: receiptUrl,
      eventType: opts.eventType ?? "payment_intent.captured",
    },
  );
  if (!completed.ok) {
    if (completed.refundScheduled) {
      return {
        ok: false,
        refunded: true,
        errorEn: "We could not finish your order after your card was charged. An automatic refund has been initiated.",
        errorAr: "تعذر إتمام الطلب بعد خصم الكارت، وتم بدء رد المبلغ تلقائياً لبطاقتك.",
      };
    }
    return { ok: false, errorEn: "Could not finish creating the order after capture.", errorAr: "تعذر إتمام الأوردر بعد خصم الكارت." };
  }
  return {
    ok: true,
    ticketCode: completed.ticketCode,
    trackingToken: completed.trackingToken,
    stripeReceiptUrl: receiptUrl,
  };
}

export async function executeOrderHoldsCaptureAction(
  ctx: ActionCtx,
  stripe: Stripe,
  params: {
    readonly orderId: Id<"orders">;
    readonly ticketCode: string;
    readonly trackingToken?: string;
    readonly captures: ReadonlyArray<OrderHoldCaptureEntry>;
    readonly cancels: ReadonlyArray<string>;
    readonly checkExistingStatusFirst?: boolean;
  },
): Promise<HoldActionResult> {
  for (const cancelPiId of params.cancels) {
    const canceled = await cancelStripeHold(stripe, cancelPiId);
    if (!canceled) {
      await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, { paymentIntentId: cancelPiId, ticketCode: params.ticketCode });
    }
  }

  const capturedIntents: Array<{
    readonly paymentIntentId: string;
    readonly amountPiasters: number;
    readonly receiptUrl?: string;
  }> = [];

  for (let i = 0; i < params.captures.length; i += 1) {
    const entry = params.captures[i]!;
    let outcome: CaptureSingleOutcome | null = null;
    if (params.checkExistingStatusFirst) {
      try {
        const existing = await stripe.paymentIntents.retrieve(entry.paymentIntentId, { expand: ["latest_charge"] });
        if (existing.status === "succeeded") {
          outcome = { ok: true, pi: existing };
        } else if (existing.status !== "requires_capture") {
          outcome = { ok: false, disposition: "terminal", detail: `PaymentIntent in state ${existing.status}` };
        }
      } catch (error) {
        outcome = { ok: false, disposition: "retryable", detail: error instanceof Error ? error.message : String(error) };
      }
    }
    if (!outcome) {
      outcome = await captureStripeHold(stripe, entry);
    }

    if (!outcome.ok) {
      if (outcome.disposition === "retryable") {
        return {
          ok: false,
          capturing: true,
          ticketCode: params.ticketCode,
          errorEn:
            "Finalizing payment with your bank. Check your order tracker in a moment.",
          errorAr: "جاري تأكيد الدفع مع البنك. راجع صفحة المتابعة بعد لحظة.",
        };
      }
      const uncapturedPiIds = params.captures
        .slice(i + 1)
        .map((c) => c.paymentIntentId);
      await ctx.runMutation(
        internal.orders.recordOrderHoldsCaptureFailureInternal,
        {
          orderId: params.orderId,
          failedPaymentIntentId: entry.paymentIntentId,
          alreadyCapturedPiIds: capturedIntents.map((c) => c.paymentIntentId),
          uncapturedPiIds,
          detail: outcome.detail,
        },
      );
      return {
        ok: false,
        holdReleased: true,
        ticketCode: params.ticketCode,
        errorEn:
          "A card hold could not be charged. No charge was kept — check the bill and try again.",
        errorAr:
          "مقدرناش نخصم أحد حجوزات الكارت. مفيش أي مبلغ اتخصم — راجع الحساب وجرب تاني.",
      };
    }

    capturedIntents.push({
      paymentIntentId: entry.paymentIntentId,
      amountPiasters: outcome.pi.amount_received || entry.amountToCapturePiasters,
      receiptUrl: extractReceiptUrl(outcome.pi),
    });
  }

  const completed = await ctx.runMutation(
    internal.orders.completeOrderHoldsCaptureInternal,
    {
      orderId: params.orderId,
      capturedIntents,
      canceledIntentIds: [...params.cancels],
    },
  );
  if (!completed.ok) {
    if (completed.cancelledRefunded) {
      return {
        ok: false,
        refunded: true,
        ticketCode: completed.ticketCode,
        errorEn: "This order was cancelled before capture finished. Your payment is being automatically refunded.",
        errorAr: "الأوردر ده اتلغى قبل ما الدفع يكتمل. جاري رد المبلغ تلقائياً لكارتك.",
      };
    }
    return {
      ok: false,
      errorEn: "Could not finalize order after capture.",
      errorAr: "تعذر تأكيد الأوردر بعد خصم الكارت.",
    };
  }
  return {
    ok: true,
    ticketCode: completed.ticketCode,
    trackingToken: completed.trackingToken,
    stripeReceiptUrl: capturedIntents[0]?.receiptUrl,
  };
}

export async function settleOrderHoldAction(
  ctx: ActionCtx,
  stripe: Stripe,
  pi: Stripe.PaymentIntent,
  args: {
    readonly existingTicketCode?: string;
    readonly tipPercent?: 0 | 5 | 10;
    readonly tipPiasters?: number;
    readonly splitShareDinerIds?: ReadonlyArray<string>;
    readonly payerName?: string;
    readonly guestName?: string;
    readonly eventType?: string;
  },
): Promise<HoldActionResult> {
  const metaTicket = pi.metadata?.ticketCode?.trim().toUpperCase();
  const ticketCode =
    args.existingTicketCode?.trim().toUpperCase() || metaTicket;
  if (!ticketCode || !metaTicket || metaTicket !== ticketCode) {
    return {
      ok: false,
      errorEn: "Payment intent does not match this order ticket.",
      errorAr: "عملية الدفع لا تطابق رقم هذا الأوردر.",
    };
  }

  const rawMetaSplitIds = pi.metadata?.splitShareDinerIds?.trim();
  const metaSplitIds = rawMetaSplitIds
    ? rawMetaSplitIds.split(",").map((id) => id.trim()).filter(Boolean)
    : undefined;
  const effectiveSplitIds = metaSplitIds && metaSplitIds.length > 0 ? metaSplitIds : args.splitShareDinerIds;
  const rawTip = Number(pi.metadata?.tipPercent ?? args.tipPercent ?? 0);
  const tipPercent: 0 | 5 | 10 = rawTip === 10 ? 10 : rawTip === 5 ? 5 : 0;
  const rawTipPiasters = pi.metadata?.tipPiasters?.trim();
  const parsedTip = rawTipPiasters !== undefined && rawTipPiasters !== "" ? Number(rawTipPiasters) : undefined;
  const tipPiasters =
    parsedTip !== undefined && Number.isFinite(parsedTip) && parsedTip >= 0
      ? Math.round(parsedTip)
      : args.tipPiasters;

  const decision = await ctx.runMutation(internal.orders.decideOrderHoldInternal, {
    ticketCode,
    stripePaymentIntentId: pi.id,
    authorizedAmountPiasters: pi.amount_capturable || pi.amount,
    tipPercent,
    tipPiasters,
    splitShareDinerIds: effectiveSplitIds ? [...effectiveSplitIds] : undefined,
    payerName:
      args.payerName ??
      args.guestName ??
      pi.metadata?.payerName?.trim() ??
      undefined,
    eventType: args.eventType,
  });

  if (decision.decision === "already_processed") {
    return {
      ok: true,
      ticketCode: decision.ticketCode,
      trackingToken: decision.trackingToken,
      stripeReceiptUrl: extractReceiptUrl(pi),
    };
  }
  if (decision.decision === "already_capturing") {
    return {
      ok: false,
      capturing: true,
      ticketCode: decision.ticketCode,
      errorEn: "Payment is confirming with the kitchen. One moment...",
      errorAr: "جاري تأكيد الدفع مع المطبخ. لحظة واحدة...",
    };
  }
  if (decision.decision === "already_released" || decision.decision === "cancel") {
    await cancelStripeHold(stripe, pi.id);
    return {
      ok: false,
      holdReleased: true,
      ticketCode: decision.ticketCode,
      ...holdReleaseMessage(decision.reason),
    };
  }
  if (decision.decision === "split_held") {
    return {
      ok: true,
      splitHeld: true,
      ticketCode: decision.ticketCode,
      trackingToken: decision.trackingToken,
    };
  }

  return executeOrderHoldsCaptureAction(ctx, stripe, {
    orderId: decision.orderId,
    ticketCode: decision.ticketCode,
    trackingToken: decision.trackingToken,
    captures: decision.captures,
    cancels: decision.cancels,
  });
}

/** Settles an authorized hold (scheduled 2s after webhook or 15s reconcile). */
export async function reconcilePaymentHoldAction(
  ctx: ActionCtx,
  args: {
    readonly paymentIntentId: string;
    readonly allowStaleCaptureTakeover: boolean;
  },
): Promise<{ readonly ok: boolean; readonly outcome: string }> {
  const stripe = getStripeClient();
  const venue = getVenueConfig();
  const pi = await stripe.paymentIntents.retrieve(args.paymentIntentId, {
    expand: ["latest_charge"],
  });
  if (
    pi.currency.toLowerCase() !== venue.currency ||
    pi.metadata?.venue?.toLowerCase() !== venue.venueId
  ) {
    return { ok: false, outcome: "venue_mismatch" };
  }
  const flow = pi.metadata?.flow?.trim();

  if (pi.status === "succeeded") {
    if (flow === "table_checkout") {
      await ctx.runMutation(internal.orders.settlePendingCheckoutInternal, {
        stripePaymentIntentId: pi.id,
        paidSharePiasters: pi.amount_received || pi.amount,
        stripeReceiptUrl: extractReceiptUrl(pi),
        eventType: "reconcile.already_captured",
      });
    }
    // An order payment captured while its webhook is late or lost: settle it the same
    // way (a paid order is a no-op, a cancelled one is refunded once).
    const ticketCode = pi.metadata?.ticketCode?.trim();
    if (flow === "cashier_hold_upgrade" && ticketCode) {
      await ctx.runMutation(internal.orders.markOrderPaidFromStripeInternal, {
        ...orderPaidArgsFromIntent(pi, ticketCode),
        stripeReceiptUrl: extractReceiptUrl(pi),
      });
    }
    return { ok: true, outcome: "completed_succeeded" };
  }

  if (pi.status === "requires_capture") {
    if (flow === "cashier_hold_upgrade") {
      const res = await settleOrderHoldAction(ctx, stripe, pi, {
        eventType: args.allowStaleCaptureTakeover ? "reconcile.order_hold" : "webhook.order_hold",
      });
      return { ok: res.ok, outcome: res.ok ? "order_settled" : "order_released" };
    }
    if (flow === "table_checkout") {
      const res = await settleCartHoldAction(ctx, stripe, pi, {
        allowStaleCaptureTakeover: args.allowStaleCaptureTakeover,
        eventType: args.allowStaleCaptureTakeover ? "reconcile.cart_hold" : "webhook.cart_hold",
      });
      return { ok: res.ok, outcome: res.ok ? "cart_settled" : "cart_released" };
    }
    return { ok: false, outcome: "unknown_flow" };
  }

  if (pi.status === "canceled" || pi.status === "requires_payment_method") {
    await ctx.runMutation(internal.orders.transitionPendingCheckoutInternal, {
      stripePaymentIntentId: pi.id,
      nextStatus: pi.status === "canceled" ? "canceled" : "failed",
      failureReason:
        pi.last_payment_error?.message ?? pi.cancellation_reason ?? pi.status,
      ticketCode: pi.metadata?.ticketCode,
      eventType: "reconcile.terminal_intent",
      flow,
    });
    return { ok: true, outcome: `terminal_${pi.status}` };
  }

  return { ok: true, outcome: `ignored_${pi.status}` };
}

/** Reconciles an order stuck in `captureState: "capturing"` after a crash or transient error. */
export async function reconcileOrderHoldsAction(
  ctx: ActionCtx,
  orderId: Id<"orders">,
): Promise<{ readonly ok: boolean; readonly outcome: string }> {
  const plan = await ctx.runMutation(
    internal.orders.getOrderHoldsForReconcileInternal,
    { orderId },
  );
  if (plan.kind !== "reconcile") {
    return { ok: true, outcome: plan.kind };
  }
  const stripe = getStripeClient();
  const res = await executeOrderHoldsCaptureAction(ctx, stripe, {
    orderId: plan.orderId,
    ticketCode: plan.ticketCode,
    captures: plan.captures,
    cancels: plan.cancels,
    checkExistingStatusFirst: true,
  });
  return { ok: res.ok, outcome: res.ok ? "reconciled_paid" : "reconcile_incomplete" };
}
