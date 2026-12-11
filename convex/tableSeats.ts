/**
 * Seat changes during a table visit.
 *
 * - The cashier or admin can add a seat when more guests arrive than the table
 *   seats (up to MAX_EXTRA_SEATS), so nobody is turned away when the floor is full.
 * - Anyone seated at the table, or the cashier or admin, can remove a seat that
 *   is empty: a guest who joined but has no dishes in the bag, no orders, no
 *   bill share and no online payment in progress. This clears abandoned seats (for example a guest who rejoined
 *   from another browser) so an equal split is not divided by a ghost guest.
 */
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { resolveMemberBySessionToken } from "./auth";
import { requireRole, writeAuditLog, writeSystemAuditLog } from "./lib/auth/rbac";
import { MAADI_FLOOR_TABLE_MAP } from "./lib/reservations/reservationEngine";
import { isSeatInUse, loadSeatUsage, MAX_EXTRA_SEATS } from "./lib/tables/seatUsage";
import { isSessionStale, clearLeavingRequest } from "./lib/tables/tableHelpers";
import { applyCartLineRemoval, requestCartLineRemoval } from "./lib/tables/cartRemoval";
import { isClaimBlockedByOther } from "./lib/payments/holdDecision";
import { cancelOrderAndReconcile } from "./lib/orders/orderLifecycle";
import { withCashNote } from "./lib/orders/orderLifecycleRules";
import { requestDishRemoval, takeDinerOutOfSplit } from "./lib/orders/splitAdjustDb";
import { findAuthorizedDinerIndex } from "./lib/tables/tableSessionMutations";
import { normalizeTicketCode } from "./lib/security/validation";

async function activeSessionFor(
  ctx: MutationCtx,
  tableNumber: string,
): Promise<Doc<"tableSessions"> | null> {
  const session = await ctx.db
    .query("tableSessions")
    .withIndex("by_table_and_status", (q) =>
      q.eq("tableNumber", tableNumber).eq("status", "active"),
    )
    .first();
  // A visit that has gone stale is over; changing seats must not revive it.
  if (!session || (await isSessionStale(ctx, session, Date.now()))) {
    return null;
  }
  return session;
}

export const addTableSeat = mutation({
  args: {
    sessionToken: v.string(),
    tableNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["floor", "cashier", "admin"]);
    const session = await activeSessionFor(ctx, args.tableNumber);
    if (!session) {
      return { ok: false as const, reason: "no_active_session" as const };
    }
    const current = session.extraSeats ?? 0;
    if (current >= MAX_EXTRA_SEATS) {
      return { ok: false as const, reason: "max_extra_seats" as const };
    }
    await ctx.db.patch("tableSessions", session._id, {
      extraSeats: current + 1,
    });
    await writeAuditLog(ctx, {
      actor,
      action: "table.add_seat",
      targetType: "table",
      targetId: args.tableNumber,
      summary: `Added a seat to table ${args.tableNumber} (${current + 1} extra)`,
    });
    return { ok: true as const, extraSeats: current + 1 };
  },
});

/** Takes back an extra seat the cashier added, as long as nobody sits in it. */
export const removeTableSeat = mutation({
  args: {
    sessionToken: v.string(),
    tableNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["floor", "cashier", "admin"]);
    const session = await activeSessionFor(ctx, args.tableNumber);
    if (!session) {
      return { ok: false as const, reason: "no_active_session" as const };
    }
    const current = session.extraSeats ?? 0;
    if (current <= 0) {
      return { ok: false as const, reason: "no_extra_seats" as const };
    }
    const table = await ctx.db
      .query("tables")
      .withIndex("by_number", (q) => q.eq("number", args.tableNumber))
      .first();
    // Same base the floor uses (canonical first); an unknown table is never guessed at 8.
    const baseSeats = MAADI_FLOOR_TABLE_MAP.get(args.tableNumber)?.seats ?? table?.seats;
    if (baseSeats === undefined) {
      return { ok: false as const, reason: "seats_taken" as const };
    }
    const capacityAfter = baseSeats + current - 1;
    if (session.diners.length > capacityAfter) {
      return { ok: false as const, reason: "seats_taken" as const };
    }
    await ctx.db.patch("tableSessions", session._id, {
      extraSeats: current - 1,
    });
    await writeAuditLog(ctx, {
      actor,
      action: "table.remove_seat",
      targetType: "table",
      targetId: args.tableNumber,
      summary: `Removed an added seat from table ${args.tableNumber} (${current - 1} extra)`,
    });
    return { ok: true as const, extraSeats: current - 1 };
  },
});

export const removeEmptySeat = mutation({
  args: {
    tableNumber: v.string(),
    targetDinerId: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const session = await activeSessionFor(ctx, args.tableNumber);
    if (!session) {
      return { ok: false as const, reason: "no_active_session" as const };
    }
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    const isStaff =
      member?.role === "cashier" ||
      member?.role === "admin";
    const callerIdx = findAuthorizedDinerIndex(session, {
      dinerToken: args.dinerToken,
      memberId: member?.memberId,
    });
    if (!isStaff && callerIdx < 0) {
      return { ok: false as const, reason: "not_allowed" as const };
    }
    const targetIdx = session.diners.findIndex((d) => d.id === args.targetDinerId);
    if (targetIdx < 0) {
      return { ok: true as const };
    }
    if (targetIdx === callerIdx) {
      // Leaving your own seat goes through leaveTableSession.
      return { ok: false as const, reason: "use_leave" as const };
    }
    if (session.diners.length <= 1) {
      // The last guest closes the visit by leaving; removing them would leave
      // an open table nobody can rejoin.
      return { ok: false as const, reason: "last_seat" as const };
    }
    const target = session.diners[targetIdx]!;
    if (isSeatInUse(target, await loadSeatUsage(ctx, session._id))) {
      return { ok: false as const, reason: "seat_in_use" as const };
    }
    await ctx.db.patch("tableSessions", session._id, {
      diners: session.diners.filter((_, idx) => idx !== targetIdx),
    });
    if (!isStaff) {
      // A tablemate tidying seats is still at the table, so "We've all left" no longer holds.
      await clearLeavingRequest(ctx, session._id);
    }
    if (isStaff && member) {
      const actor = await requireRole(ctx, args.sessionToken, ["cashier", "admin"]);
      await writeAuditLog(ctx, {
        actor,
        action: "table.remove_empty_seat",
        targetType: "table",
        targetId: args.tableNumber,
        summary: `Removed empty seat "${target.name}" from table ${args.tableNumber}`,
      });
    }
    return { ok: true as const };
  },
});

/** The live visit at this table and the caller's seat in it, or null. */
async function seatedCaller(
  ctx: MutationCtx,
  args: { readonly tableNumber: string; readonly dinerToken?: string; readonly sessionToken?: string },
) {
  const session = await activeSessionFor(ctx, args.tableNumber);
  if (!session) {
    return null;
  }
  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  const idx = findAuthorizedDinerIndex(session, {
    dinerToken: args.dinerToken,
    memberId: member?.memberId,
  });
  const diner = idx >= 0 ? session.diners[idx] : undefined;
  return diner ? { session, diner } : null;
}

const seatArgs = {
  tableNumber: v.string(),
  dinerToken: v.optional(v.string()),
  sessionToken: v.optional(v.string()),
};

/** Guests know an order by its ticket code, as everywhere else in the app. */
async function orderByTicketCode(ctx: MutationCtx, ticketCode: string): Promise<Doc<"orders"> | null> {
  return ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) => q.eq("ticketCode", normalizeTicketCode(ticketCode)))
    .first();
}

/**
 * Takes a guest's dishes out of a split order still waiting for payment. Your own go
 * at once; a tablemate's are asked for first (they have 3 minutes to keep them).
 */
export const takeOutDishes = mutation({
  args: { ...seatArgs, ticketCode: v.string(), targetDinerId: v.string() },
  handler: async (ctx, args) => {
    const caller = await seatedCaller(ctx, args);
    const order = await orderByTicketCode(ctx, args.ticketCode);
    if (!caller || !order || order.sessionId !== caller.session._id) {
      return { ok: false as const, reason: "not_allowed" as const };
    }
    const now = Date.now();
    if (args.targetDinerId === caller.diner.id) {
      const done = await takeDinerOutOfSplit(ctx, order, caller.diner.id, {
        now,
        actorName: caller.diner.name,
      });
      return done.ok ? { ok: true as const, deadlineMs: null } : done;
    }
    return requestDishRemoval(ctx, order, {
      session: caller.session,
      requester: caller.diner,
      targetDinerId: args.targetDinerId,
      now,
    });
  },
});

/** The guest whose dishes were asked about keeps them. */
export const keepMyDishes = mutation({
  args: { ...seatArgs, ticketCode: v.string() },
  handler: async (ctx, args) => {
    const caller = await seatedCaller(ctx, args);
    const order = await orderByTicketCode(ctx, args.ticketCode);
    const request = order?.dishRemoval;
    if (!caller || !order || order.sessionId !== caller.session._id || request?.targetDinerId !== caller.diner.id) {
      return { ok: false as const };
    }
    const now = Date.now();
    await ctx.db.patch("orders", order._id, { dishRemoval: { ...request, deadlineMs: now, keptAtMs: now } });
    await clearLeavingRequest(ctx, caller.session._id);
    return { ok: true as const };
  },
});

/** Asks to take a tablemate's dish out of the shared bag (they have 3 minutes to keep it). */
export const askToRemoveBagLine = mutation({
  args: { ...seatArgs, itemId: v.id("cartItems") },
  handler: async (ctx, args) => {
    const caller = await seatedCaller(ctx, args);
    if (!caller) {
      return { ok: false as const, reason: "not_found" as const };
    }
    await clearLeavingRequest(ctx, caller.session._id);
    return requestCartLineRemoval(ctx, {
      session: caller.session,
      itemId: args.itemId,
      requester: caller.diner,
      now: Date.now(),
    });
  },
});

/**
 * Keeps a bag line: the owner answering a tablemate's ask, or, when the owner has left the
 * table, whoever is paying answering "keep it?" once. The answer lives on the line, so it
 * survives a reload and stops any pending removal.
 */
export const keepBagLine = mutation({
  args: { ...seatArgs, itemId: v.id("cartItems") },
  handler: async (ctx, args) => {
    const caller = await seatedCaller(ctx, args);
    const line = await ctx.db.get("cartItems", args.itemId);
    if (!caller || !line || line.sessionId !== caller.session._id) {
      return { ok: false as const };
    }
    const ownerLeft = !caller.session.diners.some((d) => d.id === line.ownerDinerId);
    const request = line.removalRequest;
    if (line.ownerDinerId !== caller.diner.id && !ownerLeft) {
      return { ok: false as const };
    }
    if (!request && !ownerLeft) {
      return { ok: false as const };
    }
    const now = Date.now();
    if (isClaimBlockedByOther(line.checkoutClaim, caller.diner.id, now)) {
      return { ok: false as const, reason: "payment_in_progress" as const };
    }
    await ctx.db.patch("cartItems", line._id, {
      removalRequest: request
        ? { ...request, deadlineMs: now, keptAtMs: now }
        : { requestedByDinerId: caller.diner.id, requestedByName: caller.diner.name, requestedAtMs: now, deadlineMs: now, keptAtMs: now },
    });
    await clearLeavingRequest(ctx, caller.session._id);
    return { ok: true as const };
  },
});

export const applyDishRemovalInternal = internalMutation({
  args: { orderId: v.id("orders"), requestedAtMs: v.number() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get("orders", args.orderId);
    const request = order?.dishRemoval;
    if (!order || request?.requestedAtMs !== args.requestedAtMs || request.keptAtMs !== undefined) {
      return;
    }
    const done = await takeDinerOutOfSplit(ctx, order, request.targetDinerId, {
      now: Date.now(),
      actorName: request.requestedByName,
    });
    if (!done.ok) {
      // Their share got paid (or the order moved on) meanwhile: the question is void.
      await ctx.db.patch("orders", order._id, { dishRemoval: undefined });
    }
  },
});

export const applyCartLineRemovalInternal = internalMutation({
  args: { itemId: v.id("cartItems"), requestedAtMs: v.number() },
  handler: (ctx, args) => applyCartLineRemoval(ctx, args.itemId, args.requestedAtMs),
});

/** Cancels an order still not fully paid at its pay-by time (paid shares are refunded). */
export const expireUnpaidOrderInternal = internalMutation({
  args: { orderId: v.id("orders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get("orders", args.orderId);
    const now = Date.now();
    if (
      !order ||
      order.status !== "new" ||
      order.paymentStatus !== "unpaid" ||
      order.captureState === "capturing" ||
      order.payByMs === undefined ||
      order.payByMs > now
    ) {
      return;
    }
    await cancelOrderAndReconcile(ctx, order, {
      cancellationCode: "unpaid_timeout",
      reason: "Unpaid order was not fully paid within 20 minutes",
      actorName: "Order Lifecycle",
      now,
    });
  },
});

/**
 * Logs the result of a partial card refund on a split share (see refundSharePortionInternal).
 * The share already carries refundPiasters; the order's own refund fields stay for a
 * cancellation, so they are not touched here. A failure is flagged for staff to refund by hand.
 */
export const recordShareRefundInternal = internalMutation({
  args: {
    ticketCode: v.string(),
    ok: v.boolean(),
    refundId: v.optional(v.string()),
    amountPiasters: v.number(),
    errorDetail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) => q.eq("ticketCode", args.ticketCode))
      .first();
    if (!order) {
      return;
    }
    const egp = (args.amountPiasters / 100).toFixed(2);
    if (!args.ok) {
      await ctx.db.patch("orders", order._id, {
        refundError: withCashNote(
          order.refundError,
          `Split refund of ${egp} EGP failed: ${args.errorDetail ?? "unknown"}`.slice(0, 200),
        ),
      });
    }
    await writeSystemAuditLog(ctx, {
      actorName: "Stripe",
      action: args.ok ? "payment.split_refund" : "payment.split_refund_failed",
      targetType: "order",
      targetId: order.ticketCode,
      summary: args.ok
        ? `Refunded ${egp} EGP to a card on order #${order.ticketCode} after dishes came out (${args.refundId ?? "no id"}).`
        : `Could not refund ${egp} EGP on order #${order.ticketCode}; refund it by hand in Stripe. ${args.errorDetail ?? ""}`.trim(),
    });
  },
});
