/** Scoped order queries for guests, active tables, kitchen pass (KDS), cashier, and admin. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { constantTimeEqual } from "../security/crypto";
import {
  evaluateOrderAccess,
  getCairoServiceDayStartUtcMs,
  sanitizeCancelledOrderForSharedSession,
  sanitizeOrderForClient,
  sanitizeOrderForSharedSession,
} from "./orderDb";
import { requireRole } from "../auth/rbac";
import { leftGuestItemsForOrder } from "../cashier/leftGuestItemsDb";
import type { LeftGuestItem } from "../cashier/leftGuestItems";

import { findAuthorizedDinerIndex } from "../tables/tableSessionMutations";
import { normalizeTicketCode } from "../security/validation";
import { planOrderCancellationRefund } from "./orderLifecycleRules";

/** A pending hold plus the dishes whose owner already left the table. */
interface PendingHoldWithLeftGuestItems {
  readonly leftGuestItems: Array<LeftGuestItem>;
}

export interface CashierCancelledOrderSlice {
  readonly status: string;
  readonly paymentStatus: "unpaid" | "paid";
  readonly totalPiasters: number;
  readonly refundStatus?: string;
  readonly refundError?: string;
  readonly doubleCollectionAlert?: boolean;
  readonly stripePaymentIntentId?: string;
  readonly splitShares?: ReadonlyArray<{
    readonly paid: boolean;
    readonly stripePaymentIntentId?: string;
  }>;
  readonly cancelledAtMs?: number;
  readonly paidAtMs?: number;
  readonly createdAtMs: number;
}

/**
 * True when a cancelled order still needs cashier/staff action: cash hand-back
 * (`manual_cashier`), failed Stripe refund (`failed`), an explicit refund note
 * (`refundError`, including mixed-split cash hand-back), or a double-collection alert.
 */
export function cancelledOrderNeedsCashierAction(
  order: CashierCancelledOrderSlice,
): boolean {
  if (order.status !== "cancelled") {
    return false;
  }
  if (
    order.refundStatus === "manual_cashier" ||
    order.refundStatus === "failed" ||
    Boolean(order.refundError?.trim()) ||
    Boolean(order.doubleCollectionAlert)
  ) {
    return true;
  }
  const hasStripePayment =
    Boolean(order.stripePaymentIntentId) ||
    Boolean(order.splitShares?.some((s) => s.paid && s.stripePaymentIntentId));
  return order.paymentStatus === "paid" && !order.refundStatus && !hasStripePayment;
}

function orderCashierActivityMs(order: CashierCancelledOrderSlice): number {
  return order.cancelledAtMs ?? order.paidAtMs ?? order.createdAtMs;
}

export interface CashierReceiptsBoardResult<TOrder> {
  readonly orders: Array<TOrder>;
  readonly todayCollectedPiasters: number;
  readonly todayPaidCount: number;
}

/**
 * Partitions today's cashier receipts without counting cancelled orders in the
 * daily revenue or paid-order tally, while surfacing today's cancelled orders
 * that need staff refund action so cashiers can see and search them by ticket code.
 */
export function buildCashierReceiptsBoard<
  TOrder extends CashierCancelledOrderSlice & { readonly _id: string },
>(params: {
  readonly todayPaidRows: ReadonlyArray<TOrder>;
  readonly recentCancelledRows: ReadonlyArray<TOrder>;
  readonly serviceDayStartMs: number;
  readonly maxPaidRows?: number;
  readonly maxActionRows?: number;
}): CashierReceiptsBoardResult<TOrder> {
  const maxPaidRows = params.maxPaidRows ?? 100;
  const maxActionRows = params.maxActionRows ?? 50;
  let todayCollectedPiasters = 0;
  let todayPaidCount = 0;
  const activePaid: Array<TOrder> = [];
  const cancelledActionById = new Map<string, TOrder>();

  const considerCancelled = (order: TOrder) => {
    if (
      cancelledOrderNeedsCashierAction(order) &&
      orderCashierActivityMs(order) >= params.serviceDayStartMs
    ) {
      cancelledActionById.set(order._id, order);
    }
  };

  for (const order of params.todayPaidRows) {
    if (order.status === "cancelled") {
      considerCancelled(order);
      continue;
    }
    todayPaidCount += 1;
    todayCollectedPiasters += order.totalPiasters;
    if (activePaid.length < maxPaidRows) {
      activePaid.push(order);
    }
  }

  for (const order of params.recentCancelledRows) {
    considerCancelled(order);
  }

  const cancelledActionOrders = [...cancelledActionById.values()]
    .toSorted((a, b) => orderCashierActivityMs(b) - orderCashierActivityMs(a))
    .slice(0, maxActionRows);

  return {
    orders: [...cancelledActionOrders, ...activePaid],
    todayCollectedPiasters,
    todayPaidCount,
  };
}

export async function queryCashierOrdersBoard(
  ctx: QueryCtx,
  sessionToken: string,
) {
  await requireRole(ctx, sessionToken, ["cashier", "admin"]);
  const serviceDayStartMs = getCairoServiceDayStartUtcMs(Date.now());

  const [pendingHolds, todayPaidRows, paidCancelledRows, unpaidCancelledRows] =
    await Promise.all([
      ctx.db
        .query("orders")
        .withIndex("by_payment_and_status", (q) =>
          q.eq("paymentStatus", "unpaid").eq("status", "new"),
        )
        .order("desc")
        // Holds expire at their 20-minute pay-by time, so this covers a full rush.
        .take(400),
      ctx.db
        .query("orders")
        .withIndex("by_paid_at", (q) =>
          q.eq("paymentStatus", "paid").gte("paidAtMs", serviceDayStartMs),
        )
        .order("desc")
        .take(1000),
      ctx.db
        .query("orders")
        .withIndex("by_payment_and_status", (q) =>
          q.eq("paymentStatus", "paid").eq("status", "cancelled"),
        )
        .order("desc")
        .take(100),
      ctx.db
        .query("orders")
        .withIndex("by_payment_and_status", (q) =>
          q.eq("paymentStatus", "unpaid").eq("status", "cancelled"),
        )
        .order("desc")
        .take(200),
    ]);

  const receiptsBoard = buildCashierReceiptsBoard({
    todayPaidRows,
    recentCancelledRows: [...paidCancelledRows, ...unpaidCancelledRows],
    serviceDayStartMs,
  });
  const paidOrders = receiptsBoard.orders.map(sanitizeOrderForClient);

  // A dish whose owner left before paying, or that sold out since the order
  // was sent, rides along so the cashier can ask before charging. One session
  // read per table and one menu read per dish, both cached here.
  const sessionCache = new Map<Id<"tableSessions">, Doc<"tableSessions"> | null>();
  const dishCache = new Map<string, boolean>();
  const pendingWithLeftGuestItems: Array<
    ReturnType<typeof sanitizeOrderForClient> & PendingHoldWithLeftGuestItems
  > = [];
  for (const order of pendingHolds) {
    pendingWithLeftGuestItems.push({
      ...sanitizeOrderForClient(order),
      leftGuestItems: await leftGuestItemsForOrder(ctx, order, sessionCache, dishCache),
    });
  }

  return {
    pendingHolds: pendingWithLeftGuestItems,
    paidOrders,
    todayCollectedPiasters: receiptsBoard.todayCollectedPiasters,
    todayPaidCount: receiptsBoard.todayPaidCount,
  };
}

/** Bounded compatibility query for already-open clients during the KDS rollout. */
export async function queryLegacyKdsTickets(
  ctx: QueryCtx,
  sessionToken: string,
  includeServed?: boolean,
) {
  await requireRole(ctx, sessionToken, ["kitchen", "admin"]);
  const paidNew = await ctx.db
    .query("orders")
    .withIndex("by_payment_and_status", (q) =>
      q.eq("paymentStatus", "paid").eq("status", "new"),
    )
    .take(40);
  const paidFiring = await ctx.db
    .query("orders")
    .withIndex("by_payment_and_status", (q) =>
      q.eq("paymentStatus", "paid").eq("status", "firing"),
    )
    .take(40);
  const paidReady = await ctx.db
    .query("orders")
    .withIndex("by_payment_and_status", (q) =>
      q.eq("paymentStatus", "paid").eq("status", "ready"),
    )
    .take(40);

  if (!includeServed) {
    return [...paidNew, ...paidFiring, ...paidReady].map(
      sanitizeOrderForClient,
    );
  }

  const paidServed = await ctx.db
    .query("orders")
    .withIndex("by_payment_and_status", (q) =>
      q.eq("paymentStatus", "paid").eq("status", "served"),
    )
    .order("desc")
    .take(20);
  return [...paidNew, ...paidFiring, ...paidReady, ...paidServed].map(
    sanitizeOrderForClient,
  );
}

/** Minimal reactive status lookup for an undo banner across kitchen displays. */
export async function queryKdsTicketStatus(
  ctx: QueryCtx,
  args: { readonly sessionToken: string; readonly ticketCode: string },
) {
  await requireRole(ctx, args.sessionToken, ["kitchen", "admin"]);
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) =>
      q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
    )
    .first();
  if (!order || order.paymentStatus !== "paid") {
    return null;
  }
  return { ticketCode: order.ticketCode, status: order.status };
}

export async function queryAdminOrdersOverview(
  ctx: QueryCtx,
  sessionToken: string,
) {
  await requireRole(ctx, sessionToken, ["admin"]);
  const serviceDayStartMs = getCairoServiceDayStartUtcMs(Date.now());

  const [
    recentOrders,
    todayPaidRows,
    pendingHolds,
    paidNew,
    paidFiring,
    paidReady,
  ] = await Promise.all([
    ctx.db.query("orders").order("desc").take(120),
    ctx.db
      .query("orders")
      .withIndex("by_paid_at", (q) =>
        q.eq("paymentStatus", "paid").gte("paidAtMs", serviceDayStartMs),
      )
      .take(2000),
    ctx.db
      .query("orders")
      .withIndex("by_payment_and_status", (q) =>
        q.eq("paymentStatus", "unpaid").eq("status", "new"),
      )
      .take(200),
    ctx.db
      .query("orders")
      .withIndex("by_payment_and_status", (q) =>
        q.eq("paymentStatus", "paid").eq("status", "new"),
      )
      .take(100),
    ctx.db
      .query("orders")
      .withIndex("by_payment_and_status", (q) =>
        q.eq("paymentStatus", "paid").eq("status", "firing"),
      )
      .take(100),
    ctx.db
      .query("orders")
      .withIndex("by_payment_and_status", (q) =>
        q.eq("paymentStatus", "paid").eq("status", "ready"),
      )
      .take(100),
  ]);

  let todayPaidCount = 0;
  let todayRevenuePiasters = 0;
  for (const order of todayPaidRows) {
    if (order.status === "cancelled") {
      continue;
    }
    todayPaidCount += 1;
    todayRevenuePiasters += order.totalPiasters;
  }

  // Live tickets and holds always reach the list, however many newer orders exist,
  // so a stuck ticket can still be found and fixed.
  const byId = new Map(recentOrders.map((order) => [order._id, order]));
  for (const order of [...pendingHolds, ...paidNew, ...paidFiring, ...paidReady]) {
    byId.set(order._id, order);
  }
  const orders = [...byId.values()].toSorted((a, b) => b._creationTime - a._creationTime);

  // Flag unpaid counter orders that have left-guest or sold-out dishes so /admin
  // sends staff to /cashier instead of confirming past those checks.
  const sessionCache = new Map<Id<"tableSessions">, Doc<"tableSessions"> | null>();
  const dishCache = new Map<string, boolean>();
  const cashierReviewTicketCodes: Array<string> = [];
  for (const order of orders) {
    const itemsNeedingReview = await leftGuestItemsForOrder(
      ctx,
      order,
      sessionCache,
      dishCache,
    );
    if (itemsNeedingReview.length > 0) {
      cashierReviewTicketCodes.push(order.ticketCode);
    }
  }

  return {
    orders: orders.map(sanitizeOrderForClient),
    cashierReviewTicketCodes,
    summary: {
      todayPaidCount,
      todayRevenuePiasters,
      pendingHoldCount: pendingHolds.length,
      activeKitchenCount: paidNew.length + paidFiring.length + paidReady.length,
    },
  };
}

export async function queryGuestOrdersFeed(
  ctx: QueryCtx,
  args: {
    readonly sessionToken?: string;
    readonly sessionId?: Id<"tableSessions">;
    readonly dinerToken?: string;
    readonly trackingTokens?: ReadonlyArray<{
      readonly ticketCode: string;
      readonly trackingToken: string;
    }>;
    readonly ticketCodes?: ReadonlyArray<string>;
  },
) {
  const byCode = new Map<string, ReturnType<typeof sanitizeOrderForClient>>();
  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  const memberOrders = member
    ? await ctx.db
        .query("orders")
        .withIndex("by_member", (q) => q.eq("memberId", member.memberId))
        .order("desc")
        .take(30)
    : [];

  for (const order of memberOrders) {
    byCode.set(order.ticketCode, sanitizeOrderForClient(order));
  }

  if (args.trackingTokens && args.trackingTokens.length > 0) {
    for (const entry of args.trackingTokens.slice(0, 20)) {
      const code = normalizeTicketCode(entry.ticketCode);
      const token = entry.trackingToken.trim();
      if (!code || !token || byCode.has(code)) {
        continue;
      }
      const match = await ctx.db
        .query("orders")
        .withIndex("by_ticket_code", (q) => q.eq("ticketCode", code))
        .first();
      if (
        match &&
        Boolean(match.trackingToken) &&
        constantTimeEqual(match.trackingToken!, token)
      ) {
        byCode.set(match.ticketCode, sanitizeOrderForClient(match));
      }
    }
  }

  if (args.sessionId) {
    const session = await ctx.db.get("tableSessions", args.sessionId);
    const isSeated =
      session &&
      session.status === "active" &&
      findAuthorizedDinerIndex(session, {
        dinerToken: args.dinerToken,
        memberId: member?.memberId,
      }) >= 0;
    if (isSeated) {
      const sessionOrders = await ctx.db
        .query("orders")
        .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
        .order("desc")
        .take(30);
      for (const order of sessionOrders) {
        if (byCode.has(order.ticketCode)) {
          continue;
        }
        if (order.status === "cancelled") {
          const refundPlan = planOrderCancellationRefund(order);
          byCode.set(
            order.ticketCode,
            sanitizeCancelledOrderForSharedSession(
              order,
              order.refundStatus ?? refundPlan.refundStatus,
              refundPlan.refundablePiasters,
            ),
          );
        } else {
          byCode.set(order.ticketCode, sanitizeOrderForSharedSession(order));
        }
      }
    }
  }

  return [...byCode.values()].toSorted(
    (a, b) => b.createdAtMs - a.createdAtMs,
  );
}

export async function queryOrderByTicketCode(
  ctx: QueryCtx,
  args: {
    readonly ticketCode: string;
    readonly trackingToken?: string;
    readonly dinerToken?: string;
    readonly sessionToken?: string;
  },
) {
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) =>
      q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
    )
    .first();
  if (!order) {
    return null;
  }

  const access = await evaluateOrderAccess(ctx, order, {
    sessionToken: args.sessionToken,
    dinerToken: args.dinerToken,
    trackingToken: args.trackingToken,
  });
  if (!access.canRead) {
    return null;
  }

  if (!access.canReadPrivatePaymentDetails) {
    if (order.status === "cancelled") {
      const refundPlan = planOrderCancellationRefund(order);
      return sanitizeCancelledOrderForSharedSession(
        order,
        order.refundStatus ?? refundPlan.refundStatus,
        refundPlan.refundablePiasters,
      );
    }
    return sanitizeOrderForSharedSession(order);
  }

  return sanitizeOrderForClient(order);
}
