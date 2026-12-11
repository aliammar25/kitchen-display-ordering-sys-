/**
 * Convex HTTP router for server-to-server webhooks (currently Stripe).
 *
 * Why a webhook matters alongside frontend checkout:
 * Even if a customer closes their browser right after paying by card, Stripe still POSTs
 * `payment_intent.succeeded` here. We verify Stripe's HMAC-SHA256 signature and 5-minute
 * timestamp window, then idempotently mark the order/split share as paid in Convex.
 */
import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { bytesToHex, constantTimeEqual } from "./lib/security/crypto";
import { getVenueConfig } from "./lib/core/venueConfig";
import { orderPaidArgsFromIntent } from "./lib/payments/intentMetadata";
import {
  HOLD_RECONCILE_DELAY_MS,
  WEBHOOK_HOLD_SETTLE_DELAY_MS,
} from "./lib/payments/holdDecision";

const http = httpRouter();
const WEBHOOK_TOLERANCE_SEC = 300; // 5-minute Stripe replay window
const MAX_WEBHOOK_BODY_BYTES = 1_000_000;
// Settlement outcomes that a redelivery can never fix. They are recorded and
// acknowledged with 200 so Stripe does not retry them for days; transient
// failures throw instead, and Convex answers 500 so Stripe retries those.
const PERMANENT_SETTLEMENT_ERRORS: ReadonlySet<string> = new Set([
  "not_found",
  "payment_intent_already_used",
  "amount_mismatch",
]);

interface StripeWebhookEvent {
  readonly id?: string;
  readonly type?: string;
  readonly data?: {
    readonly object?: {
      readonly id?: string;
      readonly status?: string;
      readonly payment_intent?: string | { readonly id?: string };
      readonly failure_reason?: string;
      readonly currency?: string;
      readonly amount_received?: number;
      readonly amount_capturable?: number;
      readonly amount?: number;
      readonly metadata?: Record<string, string>;
      readonly last_payment_error?: { readonly message?: string };
      readonly cancellation_reason?: string;
    };
  };
}

async function readWebhookBody(request: Request): Promise<string | null> {
  const contentLength = Number(request.headers.get("content-length"));
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_WEBHOOK_BODY_BYTES
  ) {
    return null;
  }

  if (!request.body) {
    return "";
  }

  const reader = request.body.getReader();
  const chunks: Array<Uint8Array> = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > MAX_WEBHOOK_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

/**
 * Stripe webhook endpoint: https://<deployment>.convex.site/stripe/webhook
 * - Fails CLOSED when STRIPE_WEBHOOK_SECRET is missing (503).
 * - Verifies replay timestamp and HMAC-SHA256 v1 signature.
 * - Reconciles BOTH `cashier_hold_upgrade` AND `table_checkout` captures idempotently.
 * - Transitions failed/canceled PIs on `pendingCheckouts` and logs every event to `stripeEvents`.
 */
http.route({
  path: "/stripe/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const contentLength = Number(request.headers.get("content-length"));
    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_WEBHOOK_BODY_BYTES
    ) {
      return new Response("Webhook payload too large", { status: 413 });
    }

    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      return new Response("Webhook secret not configured", { status: 503 });
    }

    const signature = request.headers.get("stripe-signature");
    if (!signature) {
      return new Response("Missing stripe-signature header", { status: 400 });
    }

    const rawBody = await readWebhookBody(request);
    if (rawBody === null) {
      return new Response("Webhook payload too large", { status: 413 });
    }
    let event: StripeWebhookEvent;

    try {
      let timestamp = "";
      const v1Signatures: Array<string> = [];
      for (const part of signature.split(",")) {
        const eqIdx = part.indexOf("=");
        if (eqIdx <= 0) {
          continue;
        }
        const key = part.slice(0, eqIdx).trim();
        const val = part.slice(eqIdx + 1).trim();
        if (key === "t" && !timestamp) {
          timestamp = val;
        } else if (key === "v1" && val) {
          v1Signatures.push(val);
        }
      }

      const timestampSec = Number(timestamp);
      if (
        !timestamp ||
        !Number.isFinite(timestampSec) ||
        v1Signatures.length === 0
      ) {
        return new Response("Invalid signature format", { status: 400 });
      }

      const nowSec = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSec - timestampSec) > WEBHOOK_TOLERANCE_SEC) {
        return new Response("Webhook timestamp outside tolerance", {
          status: 400,
        });
      }

      const signedPayload = `${timestamp}.${rawBody}`;
      const cryptoKey = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(webhookSecret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const sigBytes = await crypto.subtle.sign(
        "HMAC",
        cryptoKey,
        new TextEncoder().encode(signedPayload),
      );
      const computed = bytesToHex(new Uint8Array(sigBytes));
      const matched = v1Signatures.some((sig) =>
        constantTimeEqual(computed, sig),
      );
      if (!matched) {
        return new Response("Signature verification failed", { status: 400 });
      }

      event = JSON.parse(rawBody) as StripeWebhookEvent;
    } catch {
      return new Response("Invalid webhook payload", { status: 400 });
    }

    const venue = getVenueConfig();
    const pi = event.data?.object;
    const eventType = event.type ?? "unknown";
    const flow = pi?.metadata?.flow?.trim();
    const ticketCode = pi?.metadata?.ticketCode?.trim();
    const validVenueAndCurrency =
      pi?.currency?.toLowerCase() === venue.currency &&
      pi?.metadata?.venue?.toLowerCase() === venue.venueId;
    // Set only when a captured payment failed to settle and was not already
    // handed off to the terminal refund path. Responding 503 makes Stripe
    // retry delivery; settlement handlers are idempotent (consumedStripeIntents)
    // so a redelivery cannot double-settle.
    let settlementFailed = false;

    if (eventType === "payment_intent.amount_capturable_updated") {
      if (!pi?.id || !validVenueAndCurrency) {
        await ctx.runMutation(internal.orders.recordStripeEventInternal, {
          stripeEventId: event.id,
          eventType,
          paymentIntentId: pi?.id,
          flow,
          ticketCode,
          outcome: "ignored_venue_or_currency_mismatch",
        });
      } else if (flow === "table_checkout") {
        await ctx.runMutation(internal.orders.markCartHoldAuthorizedInternal, {
          stripePaymentIntentId: pi.id,
          authorizedAmountPiasters: pi.amount_capturable ?? pi.amount ?? 0,
          stripeEventId: event.id,
        });
      } else if (flow === "cashier_hold_upgrade" && ticketCode) {
        await ctx.scheduler.runAfter(
          WEBHOOK_HOLD_SETTLE_DELAY_MS,
          internal.stripe.settleAuthorizedHoldInternal,
          { paymentIntentId: pi.id, flow },
        );
        await ctx.scheduler.runAfter(
          HOLD_RECONCILE_DELAY_MS,
          internal.stripe.reconcilePaymentHoldInternal,
          { paymentIntentId: pi.id },
        );
        await ctx.runMutation(internal.orders.recordStripeEventInternal, {
          stripeEventId: event.id,
          eventType,
          paymentIntentId: pi.id,
          flow,
          ticketCode,
          outcome: "order_hold_scheduled",
        });
      } else {
        await ctx.runMutation(internal.orders.recordStripeEventInternal, {
          stripeEventId: event.id,
          eventType,
          paymentIntentId: pi.id,
          flow,
          ticketCode,
          outcome: "unrecognized_flow_or_missing_ticket",
        });
      }
    } else if (eventType === "payment_intent.succeeded") {
      if (!pi?.id || !validVenueAndCurrency) {
        await ctx.runMutation(internal.orders.recordStripeEventInternal, {
          stripeEventId: event.id,
          eventType,
          paymentIntentId: pi?.id,
          flow,
          ticketCode,
          outcome: "ignored_venue_or_currency_mismatch",
          errorDetail: `Expected venue=${venue.venueId}, currency=${venue.currency}; received venue=${pi?.metadata?.venue ?? "missing"}, currency=${pi?.currency ?? "missing"}`,
        });
      } else if (flow === "cashier_hold_upgrade" && ticketCode) {
        const result = await ctx.runMutation(
          internal.orders.markOrderPaidFromStripeInternal,
          { ...orderPaidArgsFromIntent({ ...pi, id: pi.id }, ticketCode), stripeEventId: event.id },
        );
        if (
          !result.ok &&
          result.errorCode !== "double_collection_refunded" &&
          result.errorCode !== "share_changed_refunded" &&
          result.errorCode !== "cancelled_order_refunded"
        ) {
          settlementFailed = !PERMANENT_SETTLEMENT_ERRORS.has(result.errorCode);
          await ctx.runMutation(internal.orders.recordStripeEventInternal, {
            stripeEventId: event.id,
            eventType,
            paymentIntentId: pi.id,
            flow,
            ticketCode,
            outcome: "settlement_failed",
            errorDetail: result.errorCode,
          });
        }
      } else if (flow === "table_checkout") {
        const settled = await ctx.runMutation(
          internal.orders.settlePendingCheckoutInternal,
          {
            stripePaymentIntentId: pi.id,
            paidSharePiasters: pi.amount_received ?? pi.amount ?? 0,
            stripeEventId: event.id,
            eventType,
          },
        );
        if (!settled.ok) {
          const refundScheduled: boolean = settled.refundScheduled;
          if (!refundScheduled) {
            settlementFailed = true;
            await ctx.runMutation(internal.orders.recordStripeEventInternal, {
              stripeEventId: event.id,
              eventType,
              paymentIntentId: pi.id,
              flow,
              ticketCode,
              outcome: "settlement_failed",
              errorDetail: settled.errorCode,
            });
          }
        }
      } else {
        await ctx.runMutation(internal.orders.recordStripeEventInternal, {
          stripeEventId: event.id,
          eventType,
          paymentIntentId: pi.id,
          flow,
          ticketCode,
          outcome: "unrecognized_flow_or_missing_ticket",
        });
      }
    } else if (
      (eventType === "payment_intent.payment_failed" ||
        eventType === "payment_intent.canceled") &&
      pi?.id
    ) {
      const nextStatus =
        eventType === "payment_intent.payment_failed" ? "failed" : "canceled";
      const failureReason =
        eventType === "payment_intent.payment_failed"
          ? pi.last_payment_error?.message
          : pi.cancellation_reason;
      await ctx.runMutation(internal.orders.transitionPendingCheckoutInternal, {
        stripePaymentIntentId: pi.id,
        nextStatus,
        failureReason,
        ticketCode,
        stripeEventId: event.id,
        eventType,
        flow,
      });
    } else if (
      (eventType === "refund.updated" || eventType === "charge.refund.updated") &&
      pi?.id &&
      pi.metadata?.kind === "order_cancelled"
    ) {
      const refundPiId =
        typeof pi.payment_intent === "string"
          ? pi.payment_intent
          : pi.payment_intent?.id;
      const refundStatus = pi.status ?? "pending";
      const isFailed =
        refundStatus === "failed" || refundStatus === "canceled";
      if (refundPiId && ticketCode) {
        await ctx.runMutation(internal.orders.recordStripeRefundResultInternal, {
          paymentIntentId: refundPiId,
          ticketCode,
          ok: !isFailed,
          refundId: pi.id,
          refundStatus,
          errorDetail: isFailed
            ? (pi.failure_reason ?? `Stripe refund ${refundStatus}`)
            : undefined,
          kind: "order_cancelled",
        });
      }
    } else {
      await ctx.runMutation(internal.orders.recordStripeEventInternal, {
        stripeEventId: event.id,
        eventType,
        paymentIntentId: pi?.id,
        flow,
        ticketCode,
        outcome: "ignored_event_type",
      });
    }

    if (settlementFailed) {
      return new Response(
        JSON.stringify({ received: false, settlement_failed: true }),
        {
          status: 503,
          headers: { "content-type": "application/json" },
        },
      );
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }),
});

export default http;
