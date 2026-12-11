/**
 * Atomic Convex mutation handlers for manual-capture holds on existing orders
 * (`cashier_hold_upgrade` full orders and multi-share split bills).
 */
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { writeSystemAuditLog } from "../auth/rbac";
import { grantTablePerkIfPaid } from "../menu/tablePerk";
import { cancelOrderAndReconcile } from "../orders/orderLifecycle";
import { hasLeftoverCaptureFields, isPaymentIntentCoveredByOrderCancellation, settledCaptureStateCleanup } from "../orders/orderLifecycleRules";
import { computeServerCheckBreakdown } from "../orders/orderState";
import { findUnavailableDishIdsFromDb } from "../orders/pricing";
import { heldPiasters } from "../orders/splitAdjust";
import { scheduleUnpaidOrderExpiry } from "../orders/unpaidOrderExpiry";
import { normalizeTicketCode } from "../security/validation";
import { buildOrderHoldCapturePlan, decideOrderHold, HOLD_RECONCILE_DELAY_MS, STALE_CAPTURING_TAKEOVER_MS, type OrderHoldCaptureEntry } from "./holdDecision";
import { nextOrderPrimaryPaymentIntentId, refundCapturedOnMissingOrder } from "./doubleCollectionDb";
import { insertStripeEventLog } from "./stripeLogDb";

const REVERT_PAY_BY_MS = 10 * 60 * 1000;

export async function decideOrderHoldRecord(
  ctx: MutationCtx,
  args: {
    readonly ticketCode: string;
    readonly stripePaymentIntentId: string;
    readonly authorizedAmountPiasters: number;
    readonly tipPercent: 0 | 5 | 10;
    readonly tipPiasters?: number;
    readonly splitShareDinerIds?: ReadonlyArray<string>;
    readonly payerName?: string;
    readonly eventType?: string;
  },
) {
  const now = Date.now();
  const targetTicket = normalizeTicketCode(args.ticketCode);
  const consumed = await ctx.db
    .query("consumedStripeIntents")
    .withIndex("by_payment_intent", (q) => q.eq("paymentIntentId", args.stripePaymentIntentId))
    .unique();
  if (consumed) {
    if (consumed.flow === "hold_released") {
      return { decision: "already_released" as const, reason: "share_changed", ticketCode: consumed.ticketCode };
    }
    const existingOrder = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) => q.eq("ticketCode", consumed.ticketCode))
      .first();
    return { decision: "already_processed" as const, ticketCode: consumed.ticketCode, trackingToken: existingOrder?.trackingToken };
  }

  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) => q.eq("ticketCode", targetTicket))
    .first();
  const unavailableDishIds = order ? await findUnavailableDishIdsFromDb(ctx, order.items) : [];

  let nonSplitExpectedPiasters: number | undefined;
  let resolvedTipPiasters: number | undefined;
  if (order && (!order.splitShares || order.splitShares.length === 0)) {
    const menuTotal = order.items.reduce((sum, i) => sum + i.lineTotalPiasters, 0);
    const effectiveTip =
      args.tipPiasters !== undefined
        ? args.tipPiasters
        : args.tipPercent === 0 && order.tipPiasters > 0
          ? order.tipPiasters
          : undefined;
    const breakdown = computeServerCheckBreakdown(menuTotal, args.tipPercent, effectiveTip);
    nonSplitExpectedPiasters = breakdown.totalPiasters;
    resolvedTipPiasters = breakdown.tipPiasters;
  }

  const decision = decideOrderHold({
    orderExists: order !== null,
    orderStatus: order?.status,
    paymentStatus: order?.paymentStatus,
    captureState: order?.captureState,
    capturingPaymentIntentId: order?.capturingPaymentIntentId,
    unavailableDishIds,
    splitShares: order?.splitShares,
    targetSplitDinerIds: args.splitShareDinerIds,
    nonSplitExpectedPiasters,
    authorizedAmountPiasters: args.authorizedAmountPiasters,
    paymentIntentId: args.stripePaymentIntentId,
  });

  if (!order || decision.kind === "cancel") {
    const reason = decision.kind === "cancel" ? decision.reason : "order_not_found";
    await ctx.db.insert("consumedStripeIntents", {
      paymentIntentId: args.stripePaymentIntentId,
      ticketCode: targetTicket,
      flow: "hold_released",
      amountPiasters: Math.max(0, Math.round(args.authorizedAmountPiasters)),
      consumedAtMs: now,
    });
    if (order && reason === "sold_out" && order.status === "new" && order.paymentStatus === "unpaid" && (order.splitShares?.length ?? 0) > 0) {
      // Cancel the whole waiting split so earlier held shares release immediately for free.
      await cancelOrderAndReconcile(ctx, order, {
        cancellationCode: "sold_out",
        reason: "A dish sold out — nothing was charged, please order again",
        actorName: "Order Hold Check",
        now,
      });
    } else if (order && order.pendingStripePaymentIntentId === args.stripePaymentIntentId) {
      await ctx.db.patch("orders", order._id, { pendingStripePaymentIntentId: undefined });
    }
    await insertStripeEventLog(ctx, { eventType: args.eventType ?? "hold.decide_order", paymentIntentId: args.stripePaymentIntentId, flow: "cashier_hold_upgrade", ticketCode: targetTicket, outcome: "order_hold_released", errorDetail: reason });
    await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, { paymentIntentId: args.stripePaymentIntentId, ticketCode: targetTicket });
    return { decision: "cancel" as const, reason, ticketCode: targetTicket, unavailableDishIds: decision.kind === "cancel" ? decision.unavailableDishIds : undefined };
  }

  if (decision.kind === "already_capturing") {
    return { decision: "already_capturing" as const, ticketCode: order.ticketCode, trackingToken: order.trackingToken };
  }
  if (decision.kind === "already_processed") {
    return order.captureState === "capturing"
      ? { decision: "already_capturing" as const, ticketCode: order.ticketCode, trackingToken: order.trackingToken }
      : { decision: "already_processed" as const, ticketCode: order.ticketCode, trackingToken: order.trackingToken };
  }

  if (decision.kind === "split_held" || decision.kind === "capture_split_batch") {
    const matchedSet = new Set(decision.matchedDinerIds);
    const sharesWithHold = (order.splitShares ?? []).map((share) =>
      !share.paid && matchedSet.has(share.dinerId)
        ? {
            ...share,
            paid: true,
            paidByName: args.payerName?.trim() || share.dinerName,
            paidChannel: "card" as const,
            paidAtMs: now,
            stripePaymentIntentId: args.stripePaymentIntentId,
            holdStatus: "held" as const,
            authorizedPiasters: share.amountPiasters,
          }
        : share,
    );
    const collected = sharesWithHold.reduce((sum, s) => sum + heldPiasters(s), 0);
    const clearRemoval =
      decision.kind === "capture_split_batch" ||
      (order.dishRemoval !== undefined && matchedSet.has(order.dishRemoval.targetDinerId));

    if (decision.kind === "split_held") {
      await ctx.db.patch("orders", order._id, {
        splitShares: sharesWithHold,
        paidSharePiasters: collected,
        paidChannel: "card",
        dishRemoval: clearRemoval ? undefined : order.dishRemoval,
        stripePaymentIntentId: order.stripePaymentIntentId ?? args.stripePaymentIntentId,
        pendingStripePaymentIntentId: undefined,
      });
      await insertStripeEventLog(ctx, { eventType: args.eventType ?? "hold.decide_order", paymentIntentId: args.stripePaymentIntentId, flow: "cashier_hold_upgrade", ticketCode: order.ticketCode, outcome: "split_share_held" });
      return { decision: "split_held" as const, ticketCode: order.ticketCode, trackingToken: order.trackingToken };
    }

    const capturingShares = sharesWithHold.map((share) =>
      share.holdStatus === "held"
        ? { ...share, holdStatus: "capturing" as const, captureAmountPiasters: Math.min(share.authorizedPiasters ?? share.amountPiasters, heldPiasters(share)) }
        : share,
    );
    const plan = buildOrderHoldCapturePlan(capturingShares);
    await ctx.db.patch("orders", order._id, {
      splitShares: capturingShares,
      paidSharePiasters: collected,
      paidChannel: "card",
      dishRemoval: undefined,
      captureState: "capturing",
      captureStartedAtMs: now,
      stripePaymentIntentId: order.stripePaymentIntentId ?? args.stripePaymentIntentId,
      pendingStripePaymentIntentId: undefined,
    });
    await ctx.scheduler.runAfter(HOLD_RECONCILE_DELAY_MS, internal.stripe.reconcileOrderHoldsInternal, { orderId: order._id });
    return { decision: "capture_order_holds" as const, orderId: order._id, ticketCode: order.ticketCode, trackingToken: order.trackingToken, captures: plan.captures, cancels: plan.cancels };
  }

  await ctx.db.patch("orders", order._id, {
    captureState: "capturing",
    captureStartedAtMs: now,
    capturingPaymentIntentId: args.stripePaymentIntentId,
    pendingTipPercent: args.tipPercent,
    pendingTipPiasters: resolvedTipPiasters,
    pendingStripePaymentIntentId: undefined,
  });
  await ctx.scheduler.runAfter(HOLD_RECONCILE_DELAY_MS, internal.stripe.reconcileOrderHoldsInternal, { orderId: order._id });
  const singleCapture: OrderHoldCaptureEntry = {
    paymentIntentId: args.stripePaymentIntentId,
    amountToCapturePiasters: decision.amountToCapturePiasters,
    authorizedPiasters: decision.amountToCapturePiasters,
    isPartial: false,
  };
  return { decision: "capture_order_holds" as const, orderId: order._id, ticketCode: order.ticketCode, trackingToken: order.trackingToken, captures: [singleCapture], cancels: [] as Array<string> };
}

export async function completeOrderHoldsCaptureRecord(
  ctx: MutationCtx,
  args: {
    readonly orderId: Id<"orders">;
    readonly capturedIntents: ReadonlyArray<{
      readonly paymentIntentId: string;
      readonly amountPiasters: number;
      readonly receiptUrl?: string;
    }>;
    readonly canceledIntentIds: ReadonlyArray<string>;
  },
) {
  const now = Date.now();
  const order = await ctx.db.get("orders", args.orderId);
  if (!order) {
    const refundedCount = await refundCapturedOnMissingOrder(ctx, {
      orderId: String(args.orderId),
      capturedIntents: args.capturedIntents,
      now,
    });
    return { ok: false as const, cancelledRefunded: refundedCount > 0, ticketCode: undefined };
  }
  if (order.status === "cancelled") {
    // Order was cancelled before capture finished: refund every captured PI
    // that was not already queued for refund by cancellation or conflict handling.
    const existingProcessed = new Set(order.processedStripePaymentIntentIds ?? []);
    let newlyScheduled = 0;
    for (const captured of args.capturedIntents) {
      const seen = await ctx.db
        .query("consumedStripeIntents")
        .withIndex("by_payment_intent", (q) => q.eq("paymentIntentId", captured.paymentIntentId))
        .unique();
      const alreadyRefunding =
        existingProcessed.has(captured.paymentIntentId) ||
        isPaymentIntentCoveredByOrderCancellation(order, captured.paymentIntentId) ||
        seen?.flow === "cancelled_order_refund" ||
        seen?.flow === "double_collection_refund";
      if (alreadyRefunding) {
        continue;
      }
      existingProcessed.add(captured.paymentIntentId);
      newlyScheduled += 1;
      if (!seen) {
        await ctx.db.insert("consumedStripeIntents", {
          paymentIntentId: captured.paymentIntentId,
          ticketCode: order.ticketCode,
          flow: "cancelled_order_refund",
          amountPiasters: Math.max(0, Math.round(captured.amountPiasters)),
          consumedAtMs: now,
        });
      }
      await ctx.scheduler.runAfter(0, internal.stripe.refundStripePaymentIntentInternal, {
        paymentIntentId: captured.paymentIntentId,
        reason: "requested_by_customer",
        ticketCode: order.ticketCode,
        kind: "order_cancelled",
        failureReason: "captured_after_cancel",
      });
    }
    const nextExpected =
      newlyScheduled > 0
        ? Math.max((order.expectedRefundCount ?? 0) + newlyScheduled, existingProcessed.size)
        : order.expectedRefundCount;
    await ctx.db.patch("orders", order._id, {
      captureState: undefined,
      capturingPaymentIntentId: undefined,
      pendingTipPercent: undefined,
      pendingTipPiasters: undefined,
      processedStripePaymentIntentIds: Array.from(existingProcessed),
      refundStatus: newlyScheduled > 0 ? "pending" : (order.refundStatus ?? "none"),
      expectedRefundCount: nextExpected,
    });
    if (newlyScheduled > 0) {
      await writeSystemAuditLog(ctx, {
        action: "payment.captured_after_cancel_refund",
        targetType: "order",
        targetId: order.ticketCode,
        summary: `Order #${order.ticketCode} was cancelled before capture finished; scheduled refund for ${newlyScheduled} captured PI(s).`,
      });
    }
    return { ok: false as const, cancelledRefunded: true as const, ticketCode: order.ticketCode };
  }
  if (order.paymentStatus === "paid") {
    if (hasLeftoverCaptureFields(order)) {
      await ctx.db.patch("orders", order._id, settledCaptureStateCleanup(order));
    }
    return { ok: true as const, alreadyProcessed: true as const, ticketCode: order.ticketCode, trackingToken: order.trackingToken };
  }

  const capturedSet = new Set(args.capturedIntents.map((c) => c.paymentIntentId));
  const canceledSet = new Set(args.canceledIntentIds);
  const existingProcessed = new Set(order.processedStripePaymentIntentIds ?? []);
  for (const item of args.capturedIntents) {
    existingProcessed.add(item.paymentIntentId);
  }
  const nextProcessedIds = Array.from(existingProcessed);

  if (order.splitShares && order.splitShares.length > 0) {
    const nextShares = order.splitShares.map((share) => {
      const piId = share.stripePaymentIntentId;
      if (piId && canceledSet.has(piId)) {
        return { ...share, holdStatus: "released" as const, captureAmountPiasters: 0 };
      }
      if (piId && (capturedSet.has(piId) || share.holdStatus === "capturing" || share.holdStatus === "held")) {
        return { ...share, holdStatus: "captured" as const, captureAmountPiasters: heldPiasters(share) };
      }
      return share;
    });
    const collected = nextShares.reduce((sum, s) => sum + heldPiasters(s), 0);
    await ctx.db.patch("orders", order._id, {
      splitShares: nextShares,
      paidSharePiasters: collected,
      paymentStatus: "paid",
      captureState: "captured",
      capturingPaymentIntentId: undefined,
      pendingTipPercent: undefined,
      pendingTipPiasters: undefined,
      paidAtMs: now,
      payByMs: undefined,
      dishRemoval: undefined,
      processedStripePaymentIntentIds: nextProcessedIds,
    });
  } else {
    const primary = args.capturedIntents[0];
    const menuTotal = order.items.reduce((sum, i) => sum + i.lineTotalPiasters, 0);
    const tipPercent = order.pendingTipPercent ?? order.tipPercent;
    const tipPiasters = order.pendingTipPiasters ?? order.tipPiasters;
    const breakdown = computeServerCheckBreakdown(menuTotal, tipPercent, tipPiasters);
    await ctx.db.patch("orders", order._id, {
      subtotalPiasters: breakdown.subtotalPiasters,
      servicePiasters: breakdown.servicePiasters,
      vatPiasters: breakdown.vatPiasters,
      tipPercent: breakdown.tipPercent,
      tipPiasters: breakdown.tipPiasters,
      totalPiasters: breakdown.totalPiasters,
      paymentStatus: "paid",
      captureState: "captured",
      paidChannel: "card",
      paidSharePiasters: primary?.amountPiasters ?? breakdown.totalPiasters,
      paidAtMs: now,
      payByMs: undefined,
      dishRemoval: undefined,
      stripePaymentIntentId: primary?.paymentIntentId ?? order.stripePaymentIntentId,
      stripeReceiptUrl: primary?.receiptUrl ?? order.stripeReceiptUrl,
      capturingPaymentIntentId: undefined,
      pendingTipPercent: undefined,
      pendingTipPiasters: undefined,
      processedStripePaymentIntentIds: nextProcessedIds,
    });
  }

  await grantTablePerkIfPaid(ctx, order._id);
  for (const captured of args.capturedIntents) {
    const existing = await ctx.db
      .query("consumedStripeIntents")
      .withIndex("by_payment_intent", (q) => q.eq("paymentIntentId", captured.paymentIntentId))
      .unique();
    if (!existing) {
      await ctx.db.insert("consumedStripeIntents", {
        paymentIntentId: captured.paymentIntentId,
        ticketCode: order.ticketCode,
        flow: "cashier_hold_upgrade",
        amountPiasters: Math.max(0, Math.round(captured.amountPiasters)),
        consumedAtMs: now,
      });
    }
    await insertStripeEventLog(ctx, {
      eventType: "payment_intent.captured",
      paymentIntentId: captured.paymentIntentId,
      flow: "cashier_hold_upgrade",
      ticketCode: order.ticketCode,
      outcome: "captured_and_settled",
    });
  }

  return { ok: true as const, alreadyProcessed: false as const, ticketCode: order.ticketCode, trackingToken: order.trackingToken };
}

export async function recordOrderHoldsCaptureFailureRecord(
  ctx: MutationCtx,
  args: {
    readonly orderId: Id<"orders">;
    readonly failedPaymentIntentId: string;
    readonly alreadyCapturedPiIds: ReadonlyArray<string>;
    readonly uncapturedPiIds: ReadonlyArray<string>;
    readonly detail: string;
  },
) {
  const now = Date.now();
  const order = await ctx.db.get("orders", args.orderId);
  if (!order || order.paymentStatus === "paid" || order.status === "cancelled") {
    return { ok: true as const };
  }

  if (args.alreadyCapturedPiIds.length === 0) {
    const revertedShares = order.splitShares?.map((share) => {
      if (share.stripePaymentIntentId === args.failedPaymentIntentId) {
        return {
          ...share,
          paid: false,
          paidByName: undefined,
          paidChannel: undefined,
          paidAtMs: undefined,
          stripePaymentIntentId: undefined,
          holdStatus: undefined,
          authorizedPiasters: undefined,
          captureAmountPiasters: undefined,
        };
      }
      if (share.holdStatus === "capturing") {
        return { ...share, holdStatus: "held" as const };
      }
      return share;
    });
    const collected = revertedShares?.reduce((sum, s) => sum + heldPiasters(s), 0);
    const nextPayByMs = Math.max(order.payByMs ?? 0, now + REVERT_PAY_BY_MS);
    await ctx.db.patch("orders", order._id, {
      splitShares: revertedShares,
      paidSharePiasters: revertedShares ? collected : order.paidSharePiasters,
      stripePaymentIntentId: nextOrderPrimaryPaymentIntentId(order.stripePaymentIntentId, args.failedPaymentIntentId, revertedShares),
      payByMs: nextPayByMs,
      captureState: undefined,
      captureStartedAtMs: undefined,
      capturingPaymentIntentId: undefined,
      pendingTipPercent: undefined,
      pendingTipPiasters: undefined,
    });
    await scheduleUnpaidOrderExpiry(ctx, order._id, nextPayByMs);
    await insertStripeEventLog(ctx, { eventType: "payment_intent.capture_failed", paymentIntentId: args.failedPaymentIntentId, flow: "cashier_hold_upgrade", ticketCode: order.ticketCode, outcome: "capture_reverted_no_charge", errorDetail: args.detail });
    // That share pays again; whatever is left of its old hold is released.
    await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, { paymentIntentId: args.failedPaymentIntentId, ticketCode: order.ticketCode });
    return { ok: true as const };
  }

  // Partial batch-capture rollback: cancelOrderAndReconcile refunds captured PIs, cancels held PIs,
  // resets shares, writes any cash hand-back note + alert, and sends the cancellation email.
  const capturedSet = new Set(args.alreadyCapturedPiIds);
  const uncapturedSet = new Set([args.failedPaymentIntentId, ...args.uncapturedPiIds]);
  const preparedShares = order.splitShares?.map((share) => {
    const piId = share.stripePaymentIntentId;
    if (piId && capturedSet.has(piId)) {
      return { ...share, holdStatus: "captured" as const };
    }
    if (share.holdStatus === "capturing" || (piId && uncapturedSet.has(piId))) {
      return { ...share, holdStatus: "held" as const };
    }
    return share;
  });
  const processedPiIds = Array.from(new Set([...(order.processedStripePaymentIntentIds ?? []), ...args.alreadyCapturedPiIds]));
  const preparedOrder = { ...order, captureState: undefined, capturingPaymentIntentId: undefined, splitShares: preparedShares, processedStripePaymentIntentIds: processedPiIds };
  await cancelOrderAndReconcile(ctx, preparedOrder, {
    cancellationCode: "staff_void",
    reason: "A card hold failed during split capture",
    actorName: "Stripe Capture",
    auditAction: "payment.split_batch_partial_capture_rollback",
    now,
  });
  await ctx.db.patch("orders", order._id, { processedStripePaymentIntentIds: processedPiIds });
  const sharePiIds = new Set((preparedShares ?? []).flatMap((s) => (s.stripePaymentIntentId ? [s.stripePaymentIntentId] : [])));
  for (const piId of uncapturedSet) {
    if (!sharePiIds.has(piId)) {
      await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, { paymentIntentId: piId, ticketCode: order.ticketCode });
    }
  }
  return { ok: true as const };
}

export async function getOrderHoldsForReconcileRecord(
  ctx: MutationCtx,
  args: { readonly orderId: Id<"orders"> },
) {
  const now = Date.now();
  const order = await ctx.db.get("orders", args.orderId);
  if (!order || order.paymentStatus === "paid" || order.status === "cancelled" || order.captureState !== "capturing") {
    return { kind: "noop" as const };
  }
  if (order.captureStartedAtMs !== undefined && now - order.captureStartedAtMs < STALE_CAPTURING_TAKEOVER_MS) {
    return { kind: "too_fresh" as const };
  }
  if (order.splitShares && order.splitShares.length > 0) {
    const plan = buildOrderHoldCapturePlan(order.splitShares);
    return { kind: "reconcile" as const, orderId: order._id, ticketCode: order.ticketCode, captures: plan.captures, cancels: plan.cancels };
  }
  if (order.capturingPaymentIntentId) {
    const menuTotal = order.items.reduce((sum, i) => sum + i.lineTotalPiasters, 0);
    const breakdown = computeServerCheckBreakdown(menuTotal, order.pendingTipPercent ?? order.tipPercent, order.pendingTipPiasters ?? order.tipPiasters);
    const entry: OrderHoldCaptureEntry = {
      paymentIntentId: order.capturingPaymentIntentId,
      amountToCapturePiasters: breakdown.totalPiasters,
      authorizedPiasters: breakdown.totalPiasters,
      isPartial: false,
    };
    return { kind: "reconcile" as const, orderId: order._id, ticketCode: order.ticketCode, captures: [entry], cancels: [] as Array<string> };
  }
  return { kind: "noop" as const };
}
