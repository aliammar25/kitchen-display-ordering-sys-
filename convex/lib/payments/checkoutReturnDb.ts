/** Reconciles Stripe redirect-return checkouts back to their created or settled order. */
import type { Id } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { constantTimeEqual, sha256Hex } from "../security/crypto";
import { findAuthorizedDinerIndex } from "../tables/tableSessionMutations";
import { findPendingCheckoutByIntent } from "./stripeLogDb";

export interface CheckoutReturnAuth {
  readonly clientSecret?: string;
  readonly sessionToken?: string;
  readonly dinerToken?: string;
}

async function canRevealReturnTrackingToken(
  ctx: QueryCtx,
  target: {
    readonly clientSecretHash?: string;
    readonly sessionId?: Id<"tableSessions">;
    readonly memberId?: Id<"members">;
    /** Only this seated diner (the one who placed it) gets the private link back. */
    readonly dinerId?: string;
  },
  auth: CheckoutReturnAuth,
): Promise<boolean> {
  const cleanedSecret = auth.clientSecret?.trim();
  if (target.clientSecretHash && cleanedSecret) {
    const hashed = await sha256Hex(cleanedSecret);
    if (constantTimeEqual(target.clientSecretHash, hashed)) {
      return true;
    }
  }

  const member = await resolveMemberBySessionToken(ctx, auth.sessionToken);
  if (member && target.memberId && target.memberId === member.memberId) {
    return true;
  }

  if (target.sessionId && target.dinerId && (auth.dinerToken?.trim() || member?.memberId)) {
    const session = await ctx.db.get("tableSessions", target.sessionId);
    const idx = session
      ? findAuthorizedDinerIndex(session, {
          dinerToken: auth.dinerToken,
          memberId: member?.memberId,
        })
      : -1;
    if (session?.status === "active" && idx >= 0 && session.diners[idx]?.id === target.dinerId) {
      return true;
    }
  }

  return false;
}

export async function queryCheckoutReturnStatus(
  ctx: QueryCtx,
  args: {
    readonly paymentIntentId: string;
    readonly clientSecret?: string;
    readonly sessionToken?: string;
    readonly dinerToken?: string;
  },
) {
  const cleanedPi = args.paymentIntentId.trim();
  if (!cleanedPi.startsWith("pi_")) {
    return { status: "unknown" as const };
  }

  const auth: CheckoutReturnAuth = {
    clientSecret: args.clientSecret,
    sessionToken: args.sessionToken,
    dinerToken: args.dinerToken,
  };

  // The receipt shows items, total and email, so it follows the same proof as the ticket.
  const pending = await findPendingCheckoutByIntent(ctx, cleanedPi);
  if (pending) {
    const revealToken = await canRevealReturnTrackingToken(
      ctx,
      {
        clientSecretHash: pending.clientSecretHash,
        sessionId: pending.sessionId,
        memberId: pending.memberId,
        dinerId: pending.dinerId,
      },
      auth,
    );
    return {
      status: pending.status,
      ticketCode: revealToken ? pending.ticketCode : undefined,
      trackingToken: revealToken ? pending.trackingToken : undefined,
      stripeReceiptUrl: revealToken ? pending.stripeReceiptUrl : undefined,
      failureReason: pending.failureReason,
      refundStatus: pending.refundStatus,
    };
  }

  const consumed = await ctx.db
    .query("consumedStripeIntents")
    .withIndex("by_payment_intent", (q) => q.eq("paymentIntentId", cleanedPi))
    .unique();
  if (consumed) {
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) =>
        q.eq("ticketCode", consumed.ticketCode),
      )
      .first();
    const revealToken = order
      ? await canRevealReturnTrackingToken(
          ctx,
          { sessionId: order.sessionId, memberId: order.memberId, dinerId: order.dinerId },
          auth,
        )
      : false;
    if (consumed.flow === "hold_released") {
      return {
        status: "hold_released" as const,
        ticketCode: revealToken ? consumed.ticketCode : undefined,
        failureReason: "hold_released",
      };
    }
    if (
      consumed.flow === "double_collection_refund" ||
      consumed.flow === "cancelled_order_refund"
    ) {
      return {
        status: "refunded" as const,
        ticketCode: revealToken ? consumed.ticketCode : undefined,
        trackingToken: revealToken ? order?.trackingToken : undefined,
        failureReason:
          consumed.flow === "cancelled_order_refund"
            ? "order_cancelled"
            : "double_collection",
        refundStatus: order?.doubleCollectionRefundId ? "succeeded" : "pending",
      };
    }
    return {
      status: "fulfilled" as const,
      ticketCode: revealToken ? consumed.ticketCode : undefined,
      trackingToken: revealToken ? order?.trackingToken : undefined,
      stripeReceiptUrl: revealToken ? order?.stripeReceiptUrl : undefined,
    };
  }

  const orderByPi = await ctx.db
    .query("orders")
    .withIndex("by_stripe_payment_intent", (q) =>
      q.eq("stripePaymentIntentId", cleanedPi),
    )
    .first();
  if (orderByPi) {
    const revealToken = await canRevealReturnTrackingToken(
      ctx,
      { sessionId: orderByPi.sessionId, memberId: orderByPi.memberId, dinerId: orderByPi.dinerId },
      auth,
    );
    return {
      status: "fulfilled" as const,
      ticketCode: revealToken ? orderByPi.ticketCode : undefined,
      trackingToken: revealToken ? orderByPi.trackingToken : undefined,
      stripeReceiptUrl: revealToken ? orderByPi.stripeReceiptUrl : undefined,
    };
  }

  return { status: "pending" as const };
}
