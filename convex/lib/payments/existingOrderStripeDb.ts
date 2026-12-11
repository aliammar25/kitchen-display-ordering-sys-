/** Settles unpaid cashier holds and split-check shares on existing orders via Stripe. */
import { heldPiasters } from "../orders/splitAdjust";
import { internal } from "../../_generated/api";
import type { MutationCtx } from "../../_generated/server";
import { writeSystemAuditLog } from "../auth/rbac";
import {
  isPaymentIntentCoveredByOrderCancellation,
  settledCaptureStateCleanup,
} from "../orders/orderLifecycleRules";
import { computeServerCheckBreakdown } from "../orders/orderState";
import { normalizeTicketCode } from "../security/validation";
import { recordAndRefundOrderConflict } from "./doubleCollectionDb";
import { insertStripeEventLog } from "./stripeLogDb";
import { grantTablePerkIfPaid } from "../menu/tablePerk";

export async function settleExistingOrderFromStripe(
  ctx: MutationCtx,
  args: {
    readonly ticketCode: string;
    readonly stripePaymentIntentId: string;
    readonly stripeReceiptUrl?: string;
    readonly tipPercent: 0 | 5 | 10;
    readonly tipPiasters?: number;
    readonly paidSharePiasters: number;
    readonly splitShareDinerIds?: ReadonlyArray<string>;
    readonly payerName?: string;
    readonly stripeEventId?: string;
  },
) {
  const targetTicketCode = normalizeTicketCode(args.ticketCode);
  const existingConsumed = await ctx.db
    .query("consumedStripeIntents")
    .withIndex("by_payment_intent", (q) =>
      q.eq("paymentIntentId", args.stripePaymentIntentId),
    )
    .unique();
  if (existingConsumed) {
    if (existingConsumed.ticketCode === targetTicketCode) {
      if (existingConsumed.flow === "double_collection_refund") {
        return {
          ok: false as const,
          errorCode: "double_collection_refunded" as const,
          ticketCode: existingConsumed.ticketCode,
        };
      }
      if (existingConsumed.flow === "cancelled_order_refund") {
        return {
          ok: false as const,
          errorCode: "cancelled_order_refunded" as const,
          ticketCode: existingConsumed.ticketCode,
        };
      }
      const existingOrder = await ctx.db
        .query("orders")
        .withIndex("by_ticket_code", (q) =>
          q.eq("ticketCode", existingConsumed.ticketCode),
        )
        .first();
      return {
        ok: true as const,
        ticketCode: existingConsumed.ticketCode,
        trackingToken: existingOrder?.trackingToken,
        alreadyProcessed: true as const,
      };
    }
    return {
      ok: false as const,
      errorCode: "payment_intent_already_used" as const,
    };
  }

  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) => q.eq("ticketCode", targetTicketCode))
    .first();
  if (!order) {
    // The order was deleted while the card was confirming: the money goes back.
    await ctx.db.insert("consumedStripeIntents", {
      paymentIntentId: args.stripePaymentIntentId,
      ticketCode: targetTicketCode,
      flow: "cancelled_order_refund",
      amountPiasters: Math.max(0, Math.round(args.paidSharePiasters)),
      consumedAtMs: Date.now(),
    });
    await writeSystemAuditLog(ctx, {
      action: "payment.cancelled_order_capture_alert",
      targetType: "payment_intent",
      targetId: args.stripePaymentIntentId,
      summary: `Card charge (${args.stripePaymentIntentId}) landed on deleted order #${targetTicketCode} — automatic refund scheduled.`,
    });
    await ctx.scheduler.runAfter(0, internal.stripe.refundStripePaymentIntentInternal, {
      paymentIntentId: args.stripePaymentIntentId,
      reason: "requested_by_customer",
      kind: "unfulfilled_checkout",
      failureReason: "order_deleted",
    });
    return { ok: false as const, errorCode: "cancelled_order_refunded" as const, ticketCode: targetTicketCode };
  }

  const processedIds = order.processedStripePaymentIntentIds ?? [];
  // K-1 Guard: check cancelled status BEFORE `alreadySeenPi` so a PI that was
  // on a released/held split share (never refunded on cancel) still gets
  // refunded once if a concurrent capture run charged it.
  if (order.status === "cancelled") {
    if (
      isPaymentIntentCoveredByOrderCancellation(
        order,
        args.stripePaymentIntentId,
      )
    ) {
      return {
        ok: true as const,
        ticketCode: order.ticketCode,
        trackingToken: order.trackingToken,
        alreadyProcessed: true as const,
      };
    }
    return recordAndRefundOrderConflict(ctx, {
      kind: "cancelled_order",
      order,
      paymentIntentId: args.stripePaymentIntentId,
      amountPiasters: args.paidSharePiasters,
      stripeEventId: args.stripeEventId,
    });
  }

  const alreadySeenPi =
    processedIds.includes(args.stripePaymentIntentId) ||
    order.stripePaymentIntentId === args.stripePaymentIntentId ||
    Boolean(
      order.splitShares?.some(
        (s) =>
          s.stripePaymentIntentId === args.stripePaymentIntentId &&
          s.holdStatus !== "released",
      ),
    );
  if (alreadySeenPi) {
    return {
      ok: true as const,
      ticketCode: order.ticketCode,
      trackingToken: order.trackingToken,
      alreadyProcessed: true as const,
    };
  }

  const now = Date.now();
  const nextProcessedIds = [...processedIds, args.stripePaymentIntentId];

  // C-4 Double-Collection Guard: order was ALREADY paid via another channel or PI!
  // Never silently swallow — flag alert, audit log, and schedule automatic Stripe refund.
  if (order.paymentStatus === "paid") {
    return recordAndRefundOrderConflict(ctx, {
      kind: "double_collection",
      order,
      paymentIntentId: args.stripePaymentIntentId,
      amountPiasters: args.paidSharePiasters,
      stripeEventId: args.stripeEventId,
    });
  }

  if (order.splitShares && order.splitShares.length > 0) {
    const targetIds = new Set(
      args.splitShareDinerIds && args.splitShareDinerIds.length > 0
        ? args.splitShareDinerIds
        : order.splitShares.filter((s) => !s.paid).map((s) => s.dinerId),
    );
    const targetShares = order.splitShares.filter(
      (share) => !share.paid && targetIds.has(share.dinerId),
    );
    if (targetShares.length === 0) {
      return recordAndRefundOrderConflict(ctx, {
        kind: "double_collection",
        order,
        paymentIntentId: args.stripePaymentIntentId,
        amountPiasters: args.paidSharePiasters,
        stripeEventId: args.stripeEventId,
      });
    }
    const expectedAmountPiasters = targetShares.reduce(
      (sum, share) => sum + share.amountPiasters,
      0,
    );
    if (
      !Number.isFinite(expectedAmountPiasters) ||
      expectedAmountPiasters <= 0 ||
      !Number.isFinite(args.paidSharePiasters)
    ) {
      return { ok: false as const, errorCode: "amount_mismatch" as const };
    }
    // The server priced this payment from the shares, so a short amount means the shares
    // were recalculated while the guest was paying. Give it back; they pay the new amount.
    if (args.paidSharePiasters < expectedAmountPiasters) {
      return recordAndRefundOrderConflict(ctx, {
        kind: "share_changed",
        order,
        paymentIntentId: args.stripePaymentIntentId,
        amountPiasters: args.paidSharePiasters,
        stripeEventId: args.stripeEventId,
      });
    }
    // Race guard: diner paid for multiple shares (e.g. A+B), but one share was already settled concurrently.
    // Never silently over-collect — auto-refund the conflicting capture and let the guest pay the remaining share cleanly.
    if (args.paidSharePiasters > expectedAmountPiasters) {
      return recordAndRefundOrderConflict(ctx, {
        kind: "double_collection",
        order,
        paymentIntentId: args.stripePaymentIntentId,
        amountPiasters: args.paidSharePiasters,
        stripeEventId: args.stripeEventId,
      });
    }

    const nextShares = order.splitShares.map((share) =>
      !share.paid && targetIds.has(share.dinerId)
        ? {
            ...share,
            paid: true,
            paidByName: args.payerName?.trim() || share.dinerName,
            paidChannel: "card" as const,
            paidAtMs: now,
            stripePaymentIntentId: args.stripePaymentIntentId,
          }
        : share,
    );
    const collected = nextShares.reduce((sum, s) => sum + heldPiasters(s), 0);
    const fullyPaid = nextShares.every((s) => s.paid);

    await ctx.db.patch("orders", order._id, {
      splitShares: nextShares,
      paidSharePiasters: collected,
      paymentStatus: fullyPaid ? "paid" : "unpaid",
      paidChannel: "card",
      paidAtMs: fullyPaid ? now : order.paidAtMs,
      // Paid up: no pay-by clock; an ask about a guest whose share is now paid is over.
      payByMs: fullyPaid ? undefined : order.payByMs,
      dishRemoval:
        fullyPaid || (order.dishRemoval && targetIds.has(order.dishRemoval.targetDinerId))
          ? undefined
          : order.dishRemoval,
      stripePaymentIntentId:
        order.stripePaymentIntentId ?? args.stripePaymentIntentId,
      pendingStripePaymentIntentId: undefined,
      processedStripePaymentIntentIds: nextProcessedIds,
      captureState:
        fullyPaid && order.captureState === "capturing"
          ? "captured"
          : order.captureState,
      capturingPaymentIntentId: fullyPaid
        ? undefined
        : order.capturingPaymentIntentId,
      pendingTipPercent: fullyPaid ? undefined : order.pendingTipPercent,
      pendingTipPiasters: fullyPaid ? undefined : order.pendingTipPiasters,
      // Each share payer gets their own receipt back; the order keeps the placer's.
    });
    await grantTablePerkIfPaid(ctx, order._id);

    await ctx.db.insert("consumedStripeIntents", {
      paymentIntentId: args.stripePaymentIntentId,
      ticketCode: order.ticketCode,
      flow: "cashier_hold_upgrade",
      amountPiasters: Math.max(0, Math.round(args.paidSharePiasters)),
      consumedAtMs: now,
    });

    await insertStripeEventLog(ctx, {
      stripeEventId: args.stripeEventId,
      eventType: "payment_intent.succeeded",
      paymentIntentId: args.stripePaymentIntentId,
      flow: "cashier_hold_upgrade",
      ticketCode: order.ticketCode,
      outcome: "settled_split_share",
    });

    return {
      ok: true as const,
      ticketCode: order.ticketCode,
      trackingToken: order.trackingToken,
      alreadyProcessed: false as const,
    };
  }

  const menuTotal = order.items.reduce(
    (sum, item) => sum + item.lineTotalPiasters,
    0,
  );
  const effectiveExplicitTip =
    args.tipPiasters !== undefined
      ? args.tipPiasters
      : args.tipPercent === 0 && order.tipPiasters > 0
        ? order.tipPiasters
        : undefined;
  const breakdown = computeServerCheckBreakdown(
    menuTotal,
    args.tipPercent,
    effectiveExplicitTip,
  );
  const expectedAmountPiasters = breakdown.totalPiasters;
  if (
    !Number.isFinite(expectedAmountPiasters) ||
    expectedAmountPiasters <= 0 ||
    !Number.isFinite(args.paidSharePiasters)
  ) {
    return { ok: false as const, errorCode: "amount_mismatch" as const };
  }
  // Captured but short of the bill: never keep it unapplied; give it back.
  if (Math.round(args.paidSharePiasters) < Math.round(expectedAmountPiasters)) {
    return recordAndRefundOrderConflict(ctx, {
      kind: "share_changed",
      order,
      paymentIntentId: args.stripePaymentIntentId,
      amountPiasters: args.paidSharePiasters,
      stripeEventId: args.stripeEventId,
    });
  }
  if (Math.round(args.paidSharePiasters) > Math.round(expectedAmountPiasters)) {
    return recordAndRefundOrderConflict(ctx, {
      kind: "double_collection",
      order,
      paymentIntentId: args.stripePaymentIntentId,
      amountPiasters: args.paidSharePiasters,
      stripeEventId: args.stripeEventId,
    });
  }

  await ctx.db.patch("orders", order._id, {
    subtotalPiasters: breakdown.subtotalPiasters,
    servicePiasters: breakdown.servicePiasters,
    vatPiasters: breakdown.vatPiasters,
    tipPercent: breakdown.tipPercent,
    tipPiasters: breakdown.tipPiasters,
    totalPiasters: breakdown.totalPiasters,
    paymentStatus: "paid",
    ...settledCaptureStateCleanup(order),
    paidChannel: "card",
    paidSharePiasters: Math.max(0, Math.round(args.paidSharePiasters)),
    paidAtMs: now,
    payByMs: undefined,
    dishRemoval: undefined,
    stripePaymentIntentId: args.stripePaymentIntentId,
    pendingStripePaymentIntentId: undefined,
    processedStripePaymentIntentIds: nextProcessedIds,
    stripeReceiptUrl: args.stripeReceiptUrl,
  });
  await grantTablePerkIfPaid(ctx, order._id);

  await ctx.db.insert("consumedStripeIntents", {
    paymentIntentId: args.stripePaymentIntentId,
    ticketCode: order.ticketCode,
    flow: "cashier_hold_upgrade",
    amountPiasters: Math.max(0, Math.round(args.paidSharePiasters)),
    consumedAtMs: now,
  });

  await insertStripeEventLog(ctx, {
    stripeEventId: args.stripeEventId,
    eventType: "payment_intent.succeeded",
    paymentIntentId: args.stripePaymentIntentId,
    flow: "cashier_hold_upgrade",
    ticketCode: order.ticketCode,
    outcome: "settled",
  });

  return {
    ok: true as const,
    ticketCode: order.ticketCode,
    trackingToken: order.trackingToken,
    alreadyProcessed: false as const,
  };
}
