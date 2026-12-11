/**
 * Single source of truth for order <-> table-session lifecycle reconciliation.
 *
 * Handles:
 * - Idempotent order cancellation with real Stripe refunds (`order_cancelled`) & Gmail SMTP emails
 * - Closing table sessions without abandoning active/unacknowledged orders
 * - Scheduled 5-minute sweeper for stale `new` tickets, unpaid holds, expired sessions, and service close
 */
import { internal } from "../../_generated/api";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import {
  type AuthenticatedMember,
  writeAuditLog,
  writeSystemAuditLog,
} from "../auth/rbac";
import {
  getCairoServiceDayKey,
  isCairoVenueClosed,
  isSessionStale,
} from "../tables/tableHelpers";
import { closeTableSession } from "../tables/tableSessionClose";
import {
  CASH_HANDBACK_PREFIX,
  collectCancellableHoldIntents,
  isOrderMidCapture,
  type OrderCancellationCode,
  planOrderCancellationRefund,
  shouldAutoServeStaleCookingOrder,
  shouldCancelStaleNewOrder,
} from "./orderLifecycleRules";
import { HOLD_RECONCILE_DELAY_MS } from "../payments/holdDecision";

export {
  collectCancellableHoldIntents,
  collectRefundablePaymentIntents,
  computeOrderRefundOutcomePatch,
  computeRefundablePiasters,
  KITCHEN_ACK_TIMEOUT_MS,
  KITCHEN_NOT_STARTED_ALERT_15_MS,
  KITCHEN_NOT_STARTED_ALERT_30_MS,
  kitchenWaitAlert,
  planOrderCancellationRefund,
  SERVICE_CLOSE_AUTO_SERVE_MS,
  shouldAutoServeStaleCookingOrder,
  shouldCancelStaleNewOrder,
  UNPAID_HOLD_TIMEOUT_MS,
  type KitchenWaitAlert,
  type KitchenWaitAlertSlice,
  type OrderCancellationCode,
  type OrderRefundStatus,
  type RefundableAmountSlice,
  type RefundableOrderSlice,
  type StaleOrderCheckSlice,
} from "./orderLifecycleRules";

export interface CancelOrderReconcileOpts {
  readonly cancellationCode: OrderCancellationCode;
  readonly reason: string;
  readonly actor?: AuthenticatedMember;
  readonly actorName?: string;
  readonly auditAction?: string;
  readonly skipEmail?: boolean;
  readonly now?: number;
}

export async function cancelOrderAndReconcile(
  ctx: MutationCtx,
  order: Doc<"orders">,
  opts: CancelOrderReconcileOpts,
) {
  if (order.status === "cancelled") {
    return {
      cancelled: false as const,
      alreadyCancelled: true as const,
      refundStatus: order.refundStatus ?? ("none" as const),
    };
  }

  // Cards are being charged right now: a cancel here could release holds Stripe is about
  // to capture. The capture finishes (or fails and cancels the order) within seconds; the
  // sweeps and expiry come back later.
  if (order.captureState === "capturing") {
    return {
      cancelled: false as const,
      capturing: true as const,
      refundStatus: order.refundStatus ?? ("none" as const),
    };
  }

  const now = opts.now ?? Date.now();
  const reasonText = opts.reason.trim().slice(0, 160) || "Cancelled";

  const cancelHoldPiIds = new Set<string>(collectCancellableHoldIntents(order));
  if (order.pendingStripePaymentIntentId) {
    cancelHoldPiIds.add(order.pendingStripePaymentIntentId);
  }
  for (const paymentIntentId of cancelHoldPiIds) {
    await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, {
      paymentIntentId,
      ticketCode: order.ticketCode,
    });
  }

  const { piIds, refundStatus, expectedRefundCount, refundablePiasters } =
    planOrderCancellationRefund(order);

  for (const paymentIntentId of piIds) {
    await ctx.scheduler.runAfter(
      0,
      internal.stripe.refundStripePaymentIntentInternal,
      {
        paymentIntentId,
        reason: "requested_by_customer",
        ticketCode: order.ticketCode,
        kind: "order_cancelled",
        failureReason: opts.cancellationCode,
      },
    );
  }

  if (!opts.skipEmail && order.memberId && !order.cancellationEmailSentAtMs) {
    const member = await ctx.db.get("members", order.memberId);
    if (member?.email && !member.deletedAtMs) {
      await ctx.scheduler.runAfter(
        0,
        internal.authActions.sendOrderCancelledEmailInternal,
        {
          orderId: order._id,
          ticketCode: order.ticketCode,
          tableNumber: order.tableNumber,
          guestName: order.guestName,
          toEmail: member.email,
          totalPiasters: order.totalPiasters,
          refundablePiasters,
          refundStatus,
          cancellationCode: opts.cancellationCode,
          cancelledReason: reasonText,
          items: order.items.map((item) => ({
            nameEn: item.nameEn,
            nameAr: item.nameAr,
            quantity: item.quantity,
            lineTotalPiasters: item.lineTotalPiasters,
            complimentary: item.complimentary === true ? true : undefined,
          })),
        },
      );
    }
  }

  // Card shares go back by Stripe; a part the cashier took in cash is handed back by hand.
  const cashDuePiasters =
    piIds.length === 0 && order.paymentStatus === "paid"
      ? 0
      : (order.splitShares ?? []).reduce(
          (sum, s) =>
            sum + (s.paid && s.paidChannel === "cashier" ? Math.max(0, s.amountPiasters - (s.refundPiasters ?? 0)) : 0),
          0,
        );
  const cashNote = cashDuePiasters > 0
    ? `${CASH_HANDBACK_PREFIX}${(cashDuePiasters / 100).toFixed(2)} EGP in cash at the counter (the cash part of this split).`
    : undefined;
  const releasedSplitShares = order.splitShares?.map((share) =>
    share.holdStatus === "held" || share.holdStatus === "capturing"
      ? { ...share, holdStatus: "released" as const }
      : share,
  );
  await ctx.db.patch("orders", order._id, {
    status: "cancelled",
    cancelledAtMs: now,
    cancelledReason: reasonText,
    cancellationCode: opts.cancellationCode,
    cancelledByMemberId: opts.actor?.memberId,
    pendingStripePaymentIntentId: undefined,
    captureState: undefined,
    capturingPaymentIntentId: undefined,
    splitShares: releasedSplitShares,
    refundStatus,
    expectedRefundCount,
    refundError: cashNote ?? order.refundError,
  });
  if (cashNote) {
    await writeSystemAuditLog(ctx, {
      actorName: opts.actor?.name ?? opts.actorName ?? "Order Lifecycle",
      action: "payment.split_refund_failed",
      targetType: "order",
      targetId: order.ticketCode,
      summary: `Order #${order.ticketCode} cancelled: ${cashNote}`,
    });
  }

  const auditSummary = `Cancelled #${order.ticketCode} (Table ${order.tableNumber}, ${(order.totalPiasters / 100).toFixed(0)} EGP, ${order.paymentStatus}/${order.status}, refund=${refundStatus}) — ${reasonText}`;
  if (opts.actor) {
    await writeAuditLog(ctx, {
      actor: opts.actor,
      action:
        opts.auditAction ??
        (order.paymentStatus === "paid"
          ? "order.admin_void_paid"
          : "order.admin_cancel_hold"),
      targetType: "order",
      targetId: order.ticketCode,
      summary: auditSummary,
    });
  } else {
    await writeSystemAuditLog(ctx, {
      actorName: opts.actorName ?? "Order Lifecycle Sweeper",
      action: opts.auditAction ?? `order.auto_cancel_${opts.cancellationCode}`,
      targetType: "order",
      targetId: order.ticketCode,
      summary: auditSummary,
    });
  }

  return {
    cancelled: true as const,
    alreadyCancelled: false as const,
    refundStatus,
    refundedPiCount: piIds.length,
  };
}

export async function reconcileOrdersForClosingSession(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
  opts: { readonly mode: "service_close" | "table_closed"; readonly actor?: AuthenticatedMember; readonly actorName?: string; readonly now?: number },
): Promise<{ readonly cancelledCount: number; readonly autoServedCount: number; readonly hasCapturingOrder: boolean }> {
  const now = opts.now ?? Date.now();
  const sessionOrders = await ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .collect();
  if (sessionOrders.some(isOrderMidCapture)) {
    return { cancelledCount: 0, autoServedCount: 0, hasCapturingOrder: true };
  }
  let cancelledCount = 0;
  let autoServedCount = 0;

  for (const order of sessionOrders) {
    if (order.status === "served" || order.status === "cancelled") {
      continue;
    }
    if (order.status === "new") {
      const cancellationCode: OrderCancellationCode = opts.mode === "service_close" ? "service_close" : "table_closed";
      const reason =
        opts.mode === "service_close"
          ? "Service closed before kitchen preparation began"
          : "Table session closed before kitchen preparation began";
      const res = await cancelOrderAndReconcile(ctx, order, { cancellationCode, reason, actor: opts.actor, actorName: opts.actorName, now });
      if (res.cancelled) {
        cancelledCount += 1;
      }
      continue;
    }

    if (order.status === "firing" || order.status === "ready") {
      await ctx.db.patch("orders", order._id, { status: "served", bumpedAtMs: order.bumpedAtMs ?? now });
      await writeSystemAuditLog(ctx, {
        actorName: opts.actor?.name ?? opts.actorName ?? "Table Lifecycle Sweeper",
        action: "order.auto_served_on_table_close",
        targetType: "order",
        targetId: order.ticketCode,
        summary: `Auto-marked cooking order #${order.ticketCode} (Table ${order.tableNumber}, was ${order.status}) as served when closing table session.`,
      });
      autoServedCount += 1;
    }
  }

  return { cancelledCount, autoServedCount, hasCapturingOrder: false };
}

const MAX_SWEEP_ACTIONS_PER_TICK = 150;

export async function sweepStaleOrdersAndSessions(
  ctx: MutationCtx,
  now: number,
): Promise<{
  readonly cancelledOrders: number;
  readonly closedSessions: number;
  readonly autoServedOrders: number;
}> {
  let cancelledOrders = 0;
  let closedSessions = 0;
  let autoServedOrders = 0;
  let actionsRemaining = MAX_SWEEP_ACTIONS_PER_TICK;

  // Ascending _creationTime order ensures oldest (stale) orders are always swept first without cap starvation.
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_payment_and_status", (q) =>
      q.eq("paymentStatus", "paid").eq("status", "new"),
    )) {
    if (actionsRemaining <= 0) {
      break;
    }
    const code = shouldCancelStaleNewOrder(order, now);
    if (!code) {
      continue;
    }
    const res = await cancelOrderAndReconcile(ctx, order, {
      cancellationCode: code,
      reason:
        code === "service_close"
          ? "Service closed before kitchen started order"
          : "Kitchen did not start order within 45 minutes",
      actorName: "Order Lifecycle Sweeper",
      now,
    });
    if (res.cancelled) {
      cancelledOrders += 1;
      actionsRemaining -= 1;
    }
  }

  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_payment_and_status", (q) =>
      q.eq("paymentStatus", "unpaid").eq("status", "new"),
    )) {
    if (actionsRemaining <= 0) {
      break;
    }
    const code = shouldCancelStaleNewOrder(order, now);
    if (!code) {
      continue;
    }
    const res = await cancelOrderAndReconcile(ctx, order, {
      cancellationCode: code,
      reason:
        code === "service_close"
          ? "Service closed with unpaid order hold"
          : "Unpaid order was not fully paid within 20 minutes",
      actorName: "Order Lifecycle Sweeper",
      now,
    });
    if (res.cancelled) {
      cancelledOrders += 1;
      actionsRemaining -= 1;
    }
  }

  for await (const session of ctx.db
    .query("tableSessions")
    .withIndex("by_status", (q) => q.eq("status", "active"))) {
    if (actionsRemaining <= 0) {
      break;
    }
    const stale = await isSessionStale(ctx, session, now);
    if (!stale) {
      continue;
    }
    const crossedServiceClose =
      getCairoServiceDayKey(session.openedAtMs) !== getCairoServiceDayKey(now) ||
      isCairoVenueClosed(now);
    const reconciled = await reconcileOrdersForClosingSession(ctx, session._id, {
      mode: crossedServiceClose ? "service_close" : "table_closed",
      actorName: "Table Lifecycle Sweeper",
      now,
    });
    if (reconciled.hasCapturingOrder) {
      continue;
    }
    cancelledOrders += reconciled.cancelledCount;
    autoServedOrders += reconciled.autoServedCount;
    await closeTableSession(ctx, session, { now, skipClearing: crossedServiceClose });
    closedSessions += 1;
    actionsRemaining -= 1 + reconciled.cancelledCount + reconciled.autoServedCount;
  }

  const todayKey = getCairoServiceDayKey(now);
  for (const cookingStatus of ["firing", "ready"] as const) {
    for await (const order of ctx.db
      .query("orders")
      .withIndex("by_payment_and_status", (q) =>
        q.eq("paymentStatus", "paid").eq("status", cookingStatus),
      )) {
      if (actionsRemaining <= 0) {
        break;
      }
      if (!shouldAutoServeStaleCookingOrder(order, now)) {
        continue;
      }
      const crossedDay = getCairoServiceDayKey(order.createdAtMs) !== todayKey;
      await ctx.db.patch("orders", order._id, {
        status: "served",
        bumpedAtMs: order.bumpedAtMs ?? now,
      });
      await writeSystemAuditLog(ctx, {
        actorName: "Order Lifecycle Sweeper",
        action: crossedDay
          ? "order.auto_served_service_close"
          : "order.auto_served_timeout",
        targetType: "order",
        targetId: order.ticketCode,
        summary: `Auto-served stale ${order.status} order #${order.ticketCode} (Table ${order.tableNumber}) ${crossedDay ? "across service close" : "after 3h window"}.`,
      });
      autoServedOrders += 1;
      actionsRemaining -= 1;
    }

    // Defensive guard for any anomalous unpaid ticket left in firing/ready past service close.
    for await (const order of ctx.db
      .query("orders")
      .withIndex("by_payment_and_status", (q) =>
        q.eq("paymentStatus", "unpaid").eq("status", cookingStatus),
      )) {
      if (actionsRemaining <= 0) {
        break;
      }
      if (getCairoServiceDayKey(order.createdAtMs) === todayKey) {
        continue;
      }
      const res = await cancelOrderAndReconcile(ctx, order, {
        cancellationCode: "service_close",
        reason: "Service closed with anomalous unpaid cooking ticket",
        actorName: "Order Lifecycle Sweeper",
        now,
      });
      if (res.cancelled) {
        cancelledOrders += 1;
        actionsRemaining -= 1;
      }
    }
  }

  // A phone that died after the card was held, with the webhook late or lost, leaves its
  // checkout "pending": ask Stripe once its claim has lapsed (3 min) so the hold becomes
  // an order or is released. Look back 48h so a checkout whose webhook was lost and whose
  // tab died is still reconciled instead of sitting on the card until Stripe expires it.
  for await (const pending of ctx.db
    .query("pendingCheckouts")
    .withIndex("by_status", (q) =>
      q.eq("status", "pending").gte("updatedAtMs", now - 48 * 60 * 60_000).lte("updatedAtMs", now - 3 * 60_000),
    )) {
    if (actionsRemaining <= 0) {
      break;
    }
    await ctx.scheduler.runAfter(0, internal.stripe.reconcilePaymentHoldInternal, {
      paymentIntentId: pending.stripePaymentIntentId,
    });
    actionsRemaining -= 1;
  }
  // Safety net: reconcile any card holds stuck in "authorized" or "capturing" if a 15s job missed.
  for (const stuckStatus of ["authorized", "capturing"] as const) {
    for await (const pending of ctx.db
      .query("pendingCheckouts")
      .withIndex("by_status", (q) => q.eq("status", stuckStatus))) {
      if (actionsRemaining <= 0) {
        break;
      }
      if (now - pending.updatedAtMs < HOLD_RECONCILE_DELAY_MS) {
        continue;
      }
      await ctx.scheduler.runAfter(0, internal.stripe.reconcilePaymentHoldInternal, {
        paymentIntentId: pending.stripePaymentIntentId,
      });
      actionsRemaining -= 1;
    }
  }
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_payment_and_status", (q) =>
      q.eq("paymentStatus", "unpaid").eq("status", "new"),
    )) {
    if (actionsRemaining <= 0) {
      break;
    }
    if (
      order.captureState === "capturing" &&
      order.captureStartedAtMs !== undefined &&
      now - order.captureStartedAtMs >= HOLD_RECONCILE_DELAY_MS
    ) {
      await ctx.scheduler.runAfter(0, internal.stripe.reconcileOrderHoldsInternal, {
        orderId: order._id,
      });
      actionsRemaining -= 1;
    }
  }

  return { cancelledOrders, closedSessions, autoServedOrders };
}

export async function markOrderCancellationEmailSent(
  ctx: MutationCtx,
  orderId: Id<"orders">,
): Promise<{ readonly ok: true }> {
  const order = await ctx.db.get("orders", orderId);
  if (order && !order.cancellationEmailSentAtMs) {
    await ctx.db.patch("orders", order._id, {
      cancellationEmailSentAtMs: Date.now(),
    });
  }
  return { ok: true };
}
