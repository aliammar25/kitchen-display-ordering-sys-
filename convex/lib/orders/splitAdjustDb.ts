/**
 * Taking a guest's dishes out of a split order that is still waiting for payment:
 * by the guest when they leave, or by a tablemate (the guest has KEEP_WINDOW_MS to keep
 * them, which covers a dead phone). Refunds the difference when the others overpaid.
 */
import { internal } from "../../_generated/api";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { writeSystemAuditLog } from "../auth/rbac";
import { cancelOrderAndReconcile } from "./orderLifecycle";
import {
  evaluateOrderRemovalAsk,
  heldPiasters,
  KEEP_WINDOW_MS,
  planDinerRemoval,
} from "./splitAdjust";
import { scheduleUnpaidOrderExpiry } from "./unpaidOrderExpiry";
import { grantTablePerkIfPaid } from "../menu/tablePerk";
import { findUnavailableDishIdsFromDb } from "./pricing";
import {
  buildOrderHoldCapturePlan,
  HOLD_RECONCILE_DELAY_MS,
} from "../payments/holdDecision";

/** After a recalculation leaves something to pay, the table has at least this long. */
const PAY_AFTER_CHANGE_MS = 10 * 60 * 1000;

export type TakeOutResult =
  | { readonly ok: true; readonly outcome: "adjusted" | "cancelled" }
  | { readonly ok: false; readonly reason: "not_waiting" | "not_in_split" | "share_paid" };

/** A split order that has not been fully paid, is not mid-capture, and has not reached the kitchen. */
export function isWaitingSplitOrder(order: Doc<"orders">): boolean {
  return (
    order.status === "new" &&
    order.paymentStatus === "unpaid" &&
    order.captureState !== "capturing" &&
    (order.splitShares?.length ?? 0) > 0
  );
}

/** Every split order at this table still waiting for payment. */
export async function waitingSplitOrders(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<Array<Doc<"orders">>> {
  const rows: Array<Doc<"orders">> = [];
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    if (isWaitingSplitOrder(order)) {
      rows.push(order);
    }
  }
  return rows;
}

/** Split orders at this table still waiting on this guest's share. */
export async function waitingSharesFor(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
  dinerId: string,
): Promise<Array<Doc<"orders">>> {
  return (await waitingSplitOrders(ctx, sessionId)).filter((order) =>
    order.splitShares!.some((s) => s.dinerId === dinerId && !s.paid && !s.restOfBill),
  );
}

export async function takeDinerOutOfSplit(
  ctx: MutationCtx,
  order: Doc<"orders">,
  dinerId: string,
  opts: { readonly now: number; readonly actorName: string },
): Promise<TakeOutResult> {
  if (!isWaitingSplitOrder(order)) {
    return { ok: false, reason: "not_waiting" };
  }
  const plan = planDinerRemoval({
    shares: order.splitShares ?? [],
    items: order.items,
    dinerId,
    tipPercent: order.tipPercent,
    tipPiasters: order.tipPiasters,
  });
  if (plan.kind === "not_in_split" || plan.kind === "share_paid") {
    return { ok: false, reason: plan.kind };
  }
  if (plan.kind === "cancel_order") {
    await cancelOrderAndReconcile(ctx, order, {
      cancellationCode: "guest_cancelled",
      reason: "The only dishes left on the order were taken out",
      actorName: opts.actorName,
      now: opts.now,
    });
    return { ok: true, outcome: "cancelled" };
  }

  const hasHeldCardShares = plan.shares.some(
    (s) => s.paid && s.holdStatus === "held",
  );
  if (plan.fullyPaid && hasHeldCardShares) {
    const unavailable = await findUnavailableDishIdsFromDb(ctx, plan.items);
    if (unavailable.length > 0) {
      await cancelOrderAndReconcile(ctx, order, {
        cancellationCode: "sold_out",
        reason: "A remaining dish sold out before card holds were captured",
        actorName: opts.actorName,
        now: opts.now,
      });
      return { ok: true, outcome: "cancelled" };
    }
  }

  const shouldCaptureBatch = plan.fullyPaid && hasHeldCardShares;
  const patchedShares = shouldCaptureBatch
    ? plan.shares.map((share) =>
        share.holdStatus === "held"
          ? {
              ...share,
              holdStatus: "capturing" as const,
              captureAmountPiasters: Math.min(
                share.authorizedPiasters ?? share.amountPiasters,
                heldPiasters(share),
              ),
            }
          : share,
      )
    : plan.shares;

  // Keep a valid payByMs while batch capture runs so a reverted capture never leaves
  // the unpaid order without a deadline; completeOrderHoldsCapture clears payByMs on paid.
  const payByMs =
    plan.fullyPaid && !shouldCaptureBatch
      ? undefined
      : Math.max(order.payByMs ?? 0, opts.now + PAY_AFTER_CHANGE_MS);
  await ctx.db.patch("orders", order._id, {
    items: plan.items,
    subtotalPiasters: plan.breakdown.subtotalPiasters,
    servicePiasters: plan.breakdown.servicePiasters,
    vatPiasters: plan.breakdown.vatPiasters,
    tipPercent: plan.breakdown.tipPercent,
    tipPiasters: plan.breakdown.tipPiasters,
    totalPiasters: plan.breakdown.totalPiasters,
    splitShares: patchedShares,
    paidSharePiasters: patchedShares.reduce((sum, s) => sum + heldPiasters(s), 0),
    paymentStatus: plan.fullyPaid && !shouldCaptureBatch ? "paid" : "unpaid",
    paidAtMs: plan.fullyPaid && !shouldCaptureBatch ? opts.now : undefined,
    captureState: shouldCaptureBatch ? "capturing" : order.captureState,
    captureStartedAtMs: shouldCaptureBatch ? opts.now : order.captureStartedAtMs,
    payByMs,
    dishRemoval: undefined,
  });
  if (shouldCaptureBatch) {
    const capturePlan = buildOrderHoldCapturePlan(patchedShares);
    await ctx.scheduler.runAfter(0, internal.stripe.captureOrderHoldsInternal, {
      orderId: order._id,
      ticketCode: order.ticketCode,
      captures: capturePlan.captures,
      cancels: capturePlan.cancels,
    });
    await ctx.scheduler.runAfter(
      HOLD_RECONCILE_DELAY_MS,
      internal.stripe.reconcileOrderHoldsInternal,
      { orderId: order._id },
    );
  } else {
    await grantTablePerkIfPaid(ctx, order._id);
  }
  if (payByMs !== undefined && payByMs !== order.payByMs) {
    await scheduleUnpaidOrderExpiry(ctx, order._id, payByMs);
  }
  // Held shares shrink via partial capture at completion (zero Stripe refunds).
  // Only legacy already-captured shares need a partial Stripe refund here.
  let scheduledRefunds = 0;
  for (const refund of plan.refunds) {
    const share = plan.shares[refund.shareIndex];
    if (
      share?.stripePaymentIntentId &&
      share.holdStatus !== "held" &&
      share.holdStatus !== "capturing" &&
      share.holdStatus !== "released"
    ) {
      scheduledRefunds += 1;
      await ctx.scheduler.runAfter(0, internal.stripe.refundSharePortionInternal, {
        paymentIntentId: share.stripePaymentIntentId,
        amountPiasters: refund.amountPiasters,
        ticketCode: order.ticketCode,
        refundKey: `split-${order._id}-${refund.shareIndex}-${share.dinerId}-${share.stripePaymentIntentId}-${share.refundPiasters ?? 0}`,
      });
    }
  }
  const removedFor = order.splitShares?.find((s) => s.dinerId === dinerId)?.dinerName ?? dinerId;
  await writeSystemAuditLog(ctx, {
    actorName: opts.actorName,
    action: "order.split_dishes_removed",
    targetType: "order",
    targetId: order.ticketCode,
    summary: `${opts.actorName} took ${removedFor}'s ${plan.removedCount} dish(es) out of order #${order.ticketCode}; new total ${plan.breakdown.totalPiasters / 100} EGP${scheduledRefunds > 0 ? `, ${scheduledRefunds} refund(s) scheduled` : ""}.`,
  });
  return { ok: true, outcome: "adjusted" };
}

export type DishRemovalRequestResult =
  | { readonly ok: true; readonly deadlineMs: number | null }
  | {
      readonly ok: false;
      readonly reason:
        | "not_waiting"
        | "not_in_split"
        | "share_paid"
        | "own_dishes"
        | "already_asked"
        | "just_kept";
    };

/**
 * A tablemate asks to take `targetDinerId`'s dishes out. If that guest is no longer at
 * the table there is nobody to ask, so it happens now; otherwise they get KEEP_WINDOW_MS.
 */
export async function requestDishRemoval(
  ctx: MutationCtx,
  order: Doc<"orders">,
  params: {
    readonly session: Doc<"tableSessions">;
    readonly requester: { readonly id: string; readonly name: string };
    readonly targetDinerId: string;
    readonly now: number;
  },
): Promise<DishRemovalRequestResult> {
  if (!isWaitingSplitOrder(order)) {
    return { ok: false, reason: "not_waiting" };
  }
  if (params.targetDinerId === params.requester.id) {
    return { ok: false, reason: "own_dishes" };
  }
  const share = order.splitShares!.find(
    (s) => s.dinerId === params.targetDinerId && !s.restOfBill,
  );
  if (!share) {
    return { ok: false, reason: "not_in_split" };
  }
  if (share.paid) {
    return { ok: false, reason: "share_paid" };
  }
  const stillSeated = params.session.diners.some((d) => d.id === params.targetDinerId);
  if (!stillSeated) {
    const done = await takeDinerOutOfSplit(ctx, order, params.targetDinerId, {
      now: params.now,
      actorName: params.requester.name,
    });
    return done.ok ? { ok: true, deadlineMs: null } : done;
  }
  const previous = order.dishRemoval;
  const ask = evaluateOrderRemovalAsk(previous, params.targetDinerId, params.now);
  if (ask === "already_asked" || ask === "just_kept") {
    return { ok: false, reason: ask };
  }
  if (previous && ask === "expired") {
    // The last ask ran out and its job has not run yet: settle it first, so a new
    // ask never overwrites (and so silently drops) a removal that was already due.
    const done = await takeDinerOutOfSplit(ctx, order, previous.targetDinerId, {
      now: params.now,
      actorName: previous.requestedByName,
    });
    if (!done.ok) {
      await ctx.db.patch("orders", order._id, { dishRemoval: undefined });
    }
    if (previous.targetDinerId === params.targetDinerId) {
      return done.ok ? { ok: true, deadlineMs: null } : done;
    }
    const fresh = await ctx.db.get("orders", order._id);
    return fresh ? requestDishRemoval(ctx, fresh, params) : { ok: false, reason: "not_waiting" };
  }
  const deadlineMs = params.now + KEEP_WINDOW_MS;
  await ctx.db.patch("orders", order._id, {
    dishRemoval: {
      targetDinerId: params.targetDinerId,
      targetName: share.dinerName,
      requestedByDinerId: params.requester.id,
      requestedByName: params.requester.name,
      requestedAtMs: params.now,
      deadlineMs,
    },
  });
  await ctx.scheduler.runAt(deadlineMs, internal.tableSeats.applyDishRemovalInternal, {
    orderId: order._id,
    requestedAtMs: params.now,
  });
  return { ok: true, deadlineMs };
}
