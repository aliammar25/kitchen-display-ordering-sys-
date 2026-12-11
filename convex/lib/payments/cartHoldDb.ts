/**
 * Atomic Convex mutation handlers for manual-capture `table_checkout` card holds:
 * authorization recording, capture-or-cancel decision, post-capture order creation,
 * and permanent capture failure cleanup.
 */
import { internal } from "../../_generated/api";
import type { MutationCtx } from "../../_generated/server";
import { grantTablePerkIfPaid } from "../menu/tablePerk";
import {
  allocateUniqueTicketCode,
  attachLineOwners,
  buildSplitSharesFromSnapshot,
  clearOrderedCartLines,
  mintOrderTrackingToken,
} from "../orders/orderDb";
import { UNPAID_HOLD_TIMEOUT_MS } from "../orders/orderLifecycleRules";
import { computeServerCheckBreakdown } from "../orders/orderState";
import { findUnavailableDishIdsFromDb } from "../orders/pricing";
import { scheduleUnpaidOrderExpiry } from "../orders/unpaidOrderExpiry";
import { isSessionLive } from "../tables/tableHelpers";
import {
  attachLineOwnersFromClaimedIds,
  deleteClaimedCartLines,
  releaseCheckoutLineClaims,
  renewCartLineClaims,
  verifyClaimedCartLines,
} from "./cartClaimsDb";
import {
  decideCartHold,
  HOLD_RECONCILE_DELAY_MS,
  WEBHOOK_HOLD_SETTLE_DELAY_MS,
} from "./holdDecision";
import {
  classifyCartCaptureStatus,
  refundUnfulfilledCartCapture,
} from "./doubleCollectionDb";
import { findPendingCheckoutByIntent, insertStripeEventLog } from "./stripeLogDb";

export async function markCartHoldAuthorizedRecord(
  ctx: MutationCtx,
  args: {
    readonly stripePaymentIntentId: string;
    readonly authorizedAmountPiasters: number;
    readonly stripeEventId?: string;
  },
) {
  const now = Date.now();
  const pending = await findPendingCheckoutByIntent(ctx, args.stripePaymentIntentId);
  if (!pending) {
    await ctx.scheduler.runAfter(
      WEBHOOK_HOLD_SETTLE_DELAY_MS,
      internal.stripe.settleAuthorizedHoldInternal,
      { paymentIntentId: args.stripePaymentIntentId, flow: "table_checkout" },
    );
    return { ok: true as const, status: "missing" as const };
  }
  if (pending.status === "pending" || pending.status === "failed") {
    await ctx.db.patch("pendingCheckouts", pending._id, {
      status: "authorized",
      failureReason: undefined,
      authorizedAtMs: now,
      authorizedAmountPiasters: Math.max(0, Math.round(args.authorizedAmountPiasters)),
      updatedAtMs: now,
    });
    if (pending.claimedCartItemIds && pending.dinerId) {
      await renewCartLineClaims(ctx, {
        pendingCheckoutId: pending._id,
        cartItemIds: pending.claimedCartItemIds,
        dinerId: pending.dinerId,
        nowMs: now,
      });
    }
    await ctx.scheduler.runAfter(WEBHOOK_HOLD_SETTLE_DELAY_MS, internal.stripe.settleAuthorizedHoldInternal, {
      paymentIntentId: args.stripePaymentIntentId,
      flow: "table_checkout",
    });
    await ctx.scheduler.runAfter(HOLD_RECONCILE_DELAY_MS, internal.stripe.reconcilePaymentHoldInternal, {
      paymentIntentId: args.stripePaymentIntentId,
    });
  }
  await insertStripeEventLog(ctx, {
    stripeEventId: args.stripeEventId,
    eventType: "payment_intent.amount_capturable_updated",
    paymentIntentId: args.stripePaymentIntentId,
    flow: "table_checkout",
    ticketCode: pending.ticketCode,
    outcome: `hold_seen_${pending.status}`,
  });
  return { ok: true as const, status: pending.status };
}

async function findConsumedTableOrder(ctx: MutationCtx, stripePaymentIntentId: string) {
  const consumed = await ctx.db
    .query("consumedStripeIntents")
    .withIndex("by_payment_intent", (q) => q.eq("paymentIntentId", stripePaymentIntentId))
    .unique();
  if (!consumed) { return null; }
  if (consumed.flow !== "table_checkout") { return { consumed, order: null }; }
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) => q.eq("ticketCode", consumed.ticketCode))
    .first();
  return { consumed, order };
}

export async function decideCartHoldRecord(
  ctx: MutationCtx,
  args: {
    readonly stripePaymentIntentId: string;
    readonly authorizedAmountPiasters: number;
    readonly allowStaleCaptureTakeover?: boolean;
    readonly eventType?: string;
  },
) {
  const now = Date.now();
  const pending = await findPendingCheckoutByIntent(ctx, args.stripePaymentIntentId);
  if (!pending) {
    const found = await findConsumedTableOrder(ctx, args.stripePaymentIntentId);
    if (found?.consumed.flow === "table_checkout") {
      return { decision: "already_fulfilled" as const, ticketCode: found.consumed.ticketCode, trackingToken: found.order?.trackingToken, orderId: found.order?._id };
    }
    await insertStripeEventLog(ctx, { eventType: args.eventType ?? "hold.decide", paymentIntentId: args.stripePaymentIntentId, flow: "table_checkout", outcome: "hold_released_missing_pending" });
    await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, { paymentIntentId: args.stripePaymentIntentId });
    return { decision: "cancel" as const, reason: "missing_pending_checkout" as const };
  }

  let sessionLive = true;
  let payerSeated = true;
  if (pending.sessionId) {
    const session = await ctx.db.get("tableSessions", pending.sessionId);
    sessionLive = Boolean(session && (await isSessionLive(ctx, session, now)));
    payerSeated =
      !pending.dinerId ||
      Boolean(session?.diners.some((d) => d.id === pending.dinerId));
  }

  const claimedLinesResult = await verifyClaimedCartLines(ctx, pending, now);
  const unavailableDishIds = await findUnavailableDishIdsFromDb(ctx, pending.items);
  const decision = decideCartHold({
    status: pending.status,
    captureStartedAtMs: pending.captureStartedAtMs,
    allowStaleCaptureTakeover: args.allowStaleCaptureTakeover,
    expectedChargePiasters: pending.expectedChargePiasters,
    authorizedAmountPiasters: args.authorizedAmountPiasters,
    itemCount: pending.items.length,
    hasSession: pending.sessionId !== undefined,
    sessionLive,
    payerSeated,
    claimedLinesResult,
    unavailableDishIds,
    paymentMethod: pending.paymentMethod,
    splitSharesCount: pending.splitSharesSnapshot?.length ?? 0,
    failureReason: pending.failureReason,
    nowMs: now,
  });

  if (decision.kind === "already_fulfilled") {
    return {
      decision: "already_fulfilled" as const,
      ticketCode: pending.ticketCode,
      trackingToken: pending.trackingToken,
      orderId: pending.orderId,
    };
  }
  if (decision.kind === "already_capturing") {
    return { decision: "already_capturing" as const };
  }
  if (decision.kind === "already_released") {
    return { decision: "already_released" as const, reason: decision.reason };
  }
  if (decision.kind === "cancel") {
    await releaseCheckoutLineClaims(ctx, pending._id, pending.claimedCartItemIds);
    await ctx.db.patch("pendingCheckouts", pending._id, {
      status: "hold_released",
      failureReason: decision.reason,
      updatedAtMs: now,
    });
    await insertStripeEventLog(ctx, {
      eventType: args.eventType ?? "hold.decide",
      paymentIntentId: args.stripePaymentIntentId,
      flow: "table_checkout",
      outcome: "hold_released",
      errorDetail: decision.reason,
    });
    await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, {
      paymentIntentId: args.stripePaymentIntentId,
    });
    return {
      decision: "cancel" as const,
      reason: decision.reason,
      unavailableDishIds: decision.unavailableDishIds,
    };
  }

  if (decision.kind === "split_held") {
    const created = await insertOrderFromPending(ctx, pending, {
      stripePaymentIntentId: args.stripePaymentIntentId,
      paidSharePiasters: args.authorizedAmountPiasters,
      splitHeldOnly: true,
      now,
    });
    await ctx.db.patch("pendingCheckouts", pending._id, {
      status: "fulfilled",
      ticketCode: created.ticketCode,
      trackingToken: created.trackingToken,
      orderId: created.orderId,
      authorizedAtMs: pending.authorizedAtMs ?? now,
      authorizedAmountPiasters: Math.round(args.authorizedAmountPiasters),
      updatedAtMs: now,
    });
    await insertStripeEventLog(ctx, {
      eventType: args.eventType ?? "hold.decide",
      paymentIntentId: args.stripePaymentIntentId,
      flow: "table_checkout",
      ticketCode: created.ticketCode,
      outcome: "split_hold_placed",
    });
    return {
      decision: "split_held" as const,
      ticketCode: created.ticketCode,
      trackingToken: created.trackingToken,
      orderId: created.orderId,
    };
  }

  await ctx.db.patch("pendingCheckouts", pending._id, {
    status: "capturing",
    captureStartedAtMs: now,
    authorizedAtMs: pending.authorizedAtMs ?? now,
    authorizedAmountPiasters: Math.round(args.authorizedAmountPiasters),
    updatedAtMs: now,
  });
  if (pending.claimedCartItemIds && pending.dinerId) {
    await renewCartLineClaims(ctx, {
      pendingCheckoutId: pending._id,
      cartItemIds: pending.claimedCartItemIds,
      dinerId: pending.dinerId,
      nowMs: now,
    });
  }
  await ctx.scheduler.runAfter(HOLD_RECONCILE_DELAY_MS, internal.stripe.reconcilePaymentHoldInternal, {
    paymentIntentId: args.stripePaymentIntentId,
  });
  return {
    decision: "capture" as const,
    amountToCapturePiasters: decision.amountToCapturePiasters,
    pendingCheckoutId: pending._id,
  };
}

export async function completeCartCaptureRecord(
  ctx: MutationCtx,
  args: {
    readonly stripePaymentIntentId: string;
    readonly capturedPiasters: number;
    readonly stripeReceiptUrl?: string;
    readonly stripeEventId?: string;
    readonly eventType?: string;
  },
) {
  const now = Date.now();
  const pending = await findPendingCheckoutByIntent(ctx, args.stripePaymentIntentId);
  if (!pending) {
    const found = await findConsumedTableOrder(ctx, args.stripePaymentIntentId);
    if (found?.consumed.flow === "table_checkout") {
      return { ok: true as const, alreadyProcessed: true as const, ticketCode: found.consumed.ticketCode, trackingToken: found.order?.trackingToken, orderId: found.order?._id };
    }
    if (found?.consumed.flow === "cancelled_order_refund" || found?.consumed.flow === "double_collection_refund") {
      return { ok: false as const, errorCode: "needs_refund" as const, refundScheduled: true as const };
    }
    await refundUnfulfilledCartCapture(ctx, { stripePaymentIntentId: args.stripePaymentIntentId, pending: null, failureReason: "missing_pending_checkout", stripeEventId: args.stripeEventId, eventType: args.eventType, now });
    return { ok: false as const, errorCode: "missing_pending_checkout" as const, refundScheduled: true as const };
  }

  const gate = classifyCartCaptureStatus(
    pending.status,
    Boolean(pending.ticketCode),
    pending.paymentMethod === "split" && (pending.splitSharesSnapshot?.length ?? 0) >= 2,
  );
  if (gate === "already_fulfilled") {
    return { ok: true as const, alreadyProcessed: true as const, ticketCode: pending.ticketCode!, trackingToken: pending.trackingToken, orderId: pending.orderId };
  }
  if (gate === "already_refunding") {
    return { ok: false as const, errorCode: "needs_refund" as const, refundScheduled: true as const };
  }
  if (gate === "split_not_capturable") {
    return { ok: false as const, errorCode: "split_not_capturable" as const, refundScheduled: false as const };
  }
  if (gate === "reject_and_refund") {
    await refundUnfulfilledCartCapture(ctx, { stripePaymentIntentId: args.stripePaymentIntentId, pending, failureReason: `capture_rejected_${pending.status}`, stripeEventId: args.stripeEventId, eventType: args.eventType, now });
    return { ok: false as const, errorCode: "invalid_status" as const, refundScheduled: true as const };
  }

  const created = await insertOrderFromPending(ctx, pending, {
    stripePaymentIntentId: args.stripePaymentIntentId,
    paidSharePiasters: args.capturedPiasters,
    stripeReceiptUrl: args.stripeReceiptUrl,
    splitHeldOnly: false,
    now,
  });

  await ctx.db.patch("pendingCheckouts", pending._id, {
    status: "fulfilled",
    ticketCode: created.ticketCode,
    trackingToken: created.trackingToken,
    orderId: created.orderId,
    stripeReceiptUrl: args.stripeReceiptUrl ?? pending.stripeReceiptUrl,
    updatedAtMs: now,
  });
  await insertStripeEventLog(ctx, {
    stripeEventId: args.stripeEventId,
    eventType: args.eventType ?? "payment_intent.succeeded",
    paymentIntentId: args.stripePaymentIntentId,
    flow: "table_checkout",
    ticketCode: created.ticketCode,
    outcome: "captured_and_settled",
  });
  return {
    ok: true as const,
    alreadyProcessed: false as const,
    ticketCode: created.ticketCode,
    trackingToken: created.trackingToken,
    orderId: created.orderId,
  };
}

export async function recordCartCaptureFailureRecord(
  ctx: MutationCtx,
  args: {
    readonly stripePaymentIntentId: string;
    readonly detail: string;
  },
) {
  const now = Date.now();
  const pending = await findPendingCheckoutByIntent(ctx, args.stripePaymentIntentId);
  if (pending && pending.status !== "fulfilled") {
    await releaseCheckoutLineClaims(ctx, pending._id, pending.claimedCartItemIds);
    await ctx.db.patch("pendingCheckouts", pending._id, {
      status: "failed",
      failureReason: args.detail.slice(0, 200),
      updatedAtMs: now,
    });
  }
  await insertStripeEventLog(ctx, {
    eventType: "payment_intent.capture_failed",
    paymentIntentId: args.stripePaymentIntentId,
    flow: "table_checkout",
    outcome: "capture_failed",
    errorDetail: args.detail,
  });
  return { ok: true as const };
}

async function insertOrderFromPending(
  ctx: MutationCtx,
  pending: NonNullable<Awaited<ReturnType<typeof findPendingCheckoutByIntent>>>,
  opts: {
    readonly stripePaymentIntentId: string;
    readonly paidSharePiasters: number;
    readonly stripeReceiptUrl?: string;
    readonly splitHeldOnly: boolean;
    readonly now: number;
  },
) {
  const existingByPi = await ctx.db
    .query("orders")
    .withIndex("by_stripe_payment_intent", (q) =>
      q.eq("stripePaymentIntentId", opts.stripePaymentIntentId),
    )
    .first();
  if (existingByPi) {
    return {
      orderId: existingByPi._id,
      ticketCode: existingByPi.ticketCode,
      trackingToken: existingByPi.trackingToken,
    };
  }

  const settledItems = pending.items.map(({ cartItemId: _cid, ...item }) => ({
    ...item,
    extras: item.extras ? [...item.extras] : undefined,
  }));
  const menuTotal = settledItems.reduce((sum, i) => sum + i.lineTotalPiasters, 0);
  const derived = computeServerCheckBreakdown(
    menuTotal,
    pending.tipPercent,
    pending.tipPiasters,
  );
  const ticketCode = await allocateUniqueTicketCode(ctx);
  const trackingToken = mintOrderTrackingToken();
  const snapshot = pending.splitSharesSnapshot;
  const rawSplitShares =
    pending.paymentMethod === "split" && snapshot && snapshot.length >= 2
      ? buildSplitSharesFromSnapshot({
          snapshot,
          initiatorDinerId: pending.dinerId,
          initiatorName: pending.guestName,
          initiatorPaidOnline: true,
          paidChannel: "card",
          stripePaymentIntentId: opts.stripePaymentIntentId,
          now: opts.now,
        })
      : undefined;
  const splitShares = rawSplitShares?.map((share) =>
    share.paid && share.stripePaymentIntentId === opts.stripePaymentIntentId
      ? {
          ...share,
          holdStatus: opts.splitHeldOnly ? ("held" as const) : ("captured" as const),
          authorizedPiasters: share.amountPiasters,
          captureAmountPiasters: opts.splitHeldOnly ? undefined : share.amountPiasters,
        }
      : share,
  );
  const allPaid =
    !opts.splitHeldOnly &&
    (splitShares === undefined || splitShares.every((share) => share.paid));
  const orderLines =
    pending.claimedCartItemIds && pending.claimedCartItemIds.length === settledItems.length
      ? await attachLineOwnersFromClaimedIds(ctx, pending.claimedCartItemIds, settledItems)
      : await attachLineOwners(
          ctx,
          pending.sessionId,
          settledItems,
          pending.paymentMethod === "mine" ? (pending.targetDinerId ?? pending.dinerId) : undefined,
        );

  const payByMs = allPaid ? undefined : opts.now + UNPAID_HOLD_TIMEOUT_MS;
  const orderId = await ctx.db.insert("orders", {
    ticketCode,
    trackingToken,
    sessionId: pending.sessionId,
    memberId: pending.memberId,
    dinerId: pending.dinerId,
    targetDinerId: pending.targetDinerId,
    tableNumber: pending.tableNumber,
    guestName: pending.guestName,
    status: "new",
    allergyAlert: pending.allergyAlert,
    subtotalPiasters: pending.subtotalPiasters ?? derived.subtotalPiasters,
    servicePiasters: pending.servicePiasters ?? derived.servicePiasters,
    vatPiasters: pending.vatPiasters ?? derived.vatPiasters,
    tipPercent: derived.tipPercent,
    tipPiasters: pending.tipPiasters,
    totalPiasters: pending.totalPiasters,
    paymentMethod: pending.paymentMethod,
    paymentStatus: allPaid ? "paid" : "unpaid",
    paidChannel: "card",
    paidSharePiasters: Math.max(0, Math.round(opts.paidSharePiasters)),
    paidAtMs: allPaid ? opts.now : undefined,
    payByMs,
    splitShares,
    captureState: allPaid ? "captured" : undefined,
    stripePaymentIntentId: opts.stripePaymentIntentId,
    processedStripePaymentIntentIds: allPaid ? [opts.stripePaymentIntentId] : [],
    stripeReceiptUrl: opts.stripeReceiptUrl,
    items: orderLines.map((line) => ({ ...line, checkedOff: false })),
    createdAtMs: opts.now,
  });

  if (allPaid) {
    await grantTablePerkIfPaid(ctx, orderId);
    await ctx.db.insert("consumedStripeIntents", {
      paymentIntentId: opts.stripePaymentIntentId,
      ticketCode,
      flow: "table_checkout",
      amountPiasters: Math.max(0, Math.round(opts.paidSharePiasters)),
      consumedAtMs: opts.now,
    });
  }
  if (pending.claimedCartItemIds && pending.claimedCartItemIds.length > 0) {
    await deleteClaimedCartLines(ctx, pending.sessionId, pending.claimedCartItemIds);
  } else {
    await clearOrderedCartLines(ctx, {
      sessionId: pending.sessionId,
      paymentMethod: pending.paymentMethod,
      ownerDinerId: pending.targetDinerId ?? pending.dinerId,
      items: settledItems,
      now: opts.now,
    });
  }
  if (payByMs !== undefined) {
    await scheduleUnpaidOrderExpiry(ctx, orderId, payByMs);
  }
  return { orderId, ticketCode, trackingToken };
}
