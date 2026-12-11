/** Places a dine-in order held for payment at the counter (online payments settle via Stripe). */
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { findAuthorizedDinerIndex, isSessionLive } from "../tables/tableSessionMutations";
import {
  orderItemInputValidator,
  paymentChannelValidator,
  paymentMethodValidator,
  tipPercentValidator,
} from "../../validators";
import {
  allocateUniqueTicketCode,
  attachLineOwners,
  checkBagForCheckout,
  buildSplitSharesForSession,
  clearOrderedCartLines,
  mintOrderTrackingToken,
} from "./orderDb";
import { UNPAID_HOLD_TIMEOUT_MS } from "./orderLifecycleRules";
import { computeServerCheckBreakdown, pickSplitPeople } from "./orderState";
import { priceOrderItemsFromDb } from "./pricing";
import { releaseDinerActiveClaims } from "../payments/cartClaimsDb";
import { scheduleUnpaidOrderExpiry } from "./unpaidOrderExpiry";

export const placeOrderArgs = {
  ticketCode: v.optional(v.string()),
  sessionId: v.optional(v.id("tableSessions")),
  sessionToken: v.optional(v.string()),
  dinerId: v.optional(v.string()),
  dinerToken: v.optional(v.string()),
  targetDinerId: v.optional(v.string()),
  tableNumber: v.string(),
  guestName: v.string(),
  idempotencyKey: v.optional(v.string()),
  allergyAlert: v.optional(v.string()),
  tipPercent: tipPercentValidator,
  tipPiasters: v.optional(v.number()),
  paymentMethod: paymentMethodValidator,
  splitDinerIds: v.optional(v.array(v.string())),
  paymentChannel: paymentChannelValidator,
  paidSharePiasters: v.optional(v.number()),
  items: v.array(orderItemInputValidator),
};

const placeOrderArgsObject = v.object(placeOrderArgs);

export async function handlePlaceOrder(
  ctx: MutationCtx,
  args: Infer<typeof placeOrderArgsObject>,
) {
  if (args.items.length === 0 || args.items.length > 50) {
    return { ok: false as const, reason: "empty_order" as const };
  }

  // Online payments MUST flow through verified Stripe settlement — never forge paid online via placeOrder
  if (args.paymentChannel !== "cashier") {
    return {
      ok: false as const,
      reason: "payment_verification_required" as const,
    };
  }

  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);

  // Dine-in only: a live seat is required, or anyone could post holds to any table.
  if (!args.sessionId) {
    return { ok: false as const, reason: "not_seated" as const };
  }
  // Verify table seat proof & lock down dinerId/targetDinerId so a diner cannot wipe a tablemate's cart
  let verifiedSessionId: typeof args.sessionId;
  let verifiedTableNumber: string;
  let verifiedDiners: Doc<"tableSessions">["diners"];
  let effectiveDinerId: string;
  let effectiveTargetDinerId: string | undefined;
  {
    const session = await ctx.db.get("tableSessions", args.sessionId);
    const seatedIdx =
      session && (await isSessionLive(ctx, session, Date.now()))
        ? findAuthorizedDinerIndex(session, {
            dinerToken: args.dinerToken,
            memberId: member?.memberId,
          })
        : -1;
    // The table number is the session's, not the phone's: staff may have just moved the party.
    if (!session || seatedIdx < 0) {
      return { ok: false as const, reason: "not_seated" as const };
    }
    const verifiedDinerId = session.diners[seatedIdx]!.id;
    const isCashierOrAdmin =
      member?.role === "cashier" || member?.role === "admin";
    if (args.dinerId && args.dinerId !== verifiedDinerId) {
      return { ok: false as const, reason: "not_seated" as const };
    }
    if (
      args.targetDinerId &&
      args.targetDinerId !== verifiedDinerId &&
      !isCashierOrAdmin
    ) {
      return { ok: false as const, reason: "not_seated" as const };
    }
    verifiedSessionId = session._id;
    verifiedDiners = session.diners;
    verifiedTableNumber = session.tableNumber;
    effectiveDinerId = verifiedDinerId;
    effectiveTargetDinerId =
      args.paymentMethod === "mine"
        ? (args.targetDinerId ?? verifiedDinerId)
        : undefined;
  }

  if (args.paymentMethod === "split") {
    const picked = pickSplitPeople(verifiedDiners, args.splitDinerIds, effectiveDinerId);
    if (!picked.ok) {
      return { ok: false as const, reason: "split_people_changed" as const };
    }
  }

  const rawIdempotencyKey = args.idempotencyKey?.trim().slice(0, 128);
  const cleanedIdempotencyKey =
    rawIdempotencyKey && rawIdempotencyKey.length >= 16
      ? rawIdempotencyKey
      : undefined;
  if (cleanedIdempotencyKey) {
    const existingByKey = await ctx.db
      .query("orders")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", cleanedIdempotencyKey),
      )
      .first();
    if (
      existingByKey &&
      existingByKey.sessionId === verifiedSessionId &&
      existingByKey.dinerId === effectiveDinerId
    ) {
      return {
        ok: true as const,
        orderId: existingByKey._id,
        ticketCode: existingByKey.ticketCode,
        trackingToken: existingByKey.trackingToken,
        isPaidOnline: existingByKey.paymentStatus === "paid",
      };
    }
  }

  // A tablemate already ordered or is actively paying for these bag lines: never twice.
  const preferOwner = args.paymentMethod === "mine" ? (effectiveTargetDinerId ?? effectiveDinerId) : undefined;
  const bag = verifiedSessionId
    ? await checkBagForCheckout(ctx, verifiedSessionId, args.items, effectiveDinerId, Date.now(), preferOwner)
    : "ok";
  if (bag === "cart_changed" || bag === "lines_claimed") {
    return { ok: false as const, reason: "already_ordered" as const };
  }
  if (bag === "removal_pending") {
    return { ok: false as const, reason: "removal_pending" as const };
  }
  if (verifiedSessionId && (await countUnpaidCounterOrders(ctx, verifiedSessionId)) >= MAX_UNPAID_COUNTER_ORDERS) {
    // Orders nobody pays still hold the table and the kitchen's attention: pay one first.
    return { ok: false as const, reason: "too_many_unpaid" as const };
  }

  const pricing = await priceOrderItemsFromDb(ctx, args.items);
  if (!pricing.ok) {
    return {
      ok: false as const,
      reason:
        pricing.reason === "sold_out"
          ? ("sold_out" as const)
          : pricing.reason === "invalid_item"
            ? ("dish_changed" as const)
            : ("empty_order" as const),
      unavailableDishIds: pricing.unavailableDishIds,
    };
  }

  const breakdown = computeServerCheckBreakdown(
    pricing.menuTotalPiasters,
    args.tipPercent,
    args.tipPiasters,
  );

  const now = Date.now();
  // Switching to Pay at Cashier cancels any earlier unsubmitted card checkout by this diner.
  await releaseDinerActiveClaims(ctx, {
    sessionId: verifiedSessionId,
    dinerId: effectiveDinerId,
    nowMs: now,
  });
  const ticketCode = await allocateUniqueTicketCode(ctx);
  const trackingToken = mintOrderTrackingToken();
  const resolvedGuestName =
    (args.guestName.trim() || member?.name || "Guest").slice(0, 60);

  const splitShares =
    args.paymentMethod === "split"
      ? await buildSplitSharesForSession(ctx, {
          sessionId: verifiedSessionId,
          totalPiasters: breakdown.totalPiasters,
          initiatorDinerId: effectiveDinerId,
          initiatorName: resolvedGuestName,
          initiatorPaidOnline: false,
          paidChannel: "cashier",
          splitDinerIds: args.splitDinerIds,
          now,
        })
      : undefined;

  const orderId = await ctx.db.insert("orders", {
    ticketCode,
    idempotencyKey: cleanedIdempotencyKey,
    trackingToken,
    sessionId: verifiedSessionId,
    memberId: member?.memberId,
    dinerId: effectiveDinerId,
    targetDinerId: effectiveTargetDinerId,
    tableNumber: verifiedTableNumber,
    guestName: resolvedGuestName,
    status: "new",
    allergyAlert: args.allergyAlert?.trim().slice(0, 600) || undefined,
    subtotalPiasters: breakdown.subtotalPiasters,
    servicePiasters: breakdown.servicePiasters,
    vatPiasters: breakdown.vatPiasters,
    tipPercent: breakdown.tipPercent,
    tipPiasters: breakdown.tipPiasters,
    totalPiasters: breakdown.totalPiasters,
    paymentMethod: args.paymentMethod,
    paymentStatus: "unpaid",
    paidChannel: "cashier",
    paidSharePiasters: undefined,
    paidAtMs: undefined,
    splitShares,
    // The free table perk is added when the order is paid (grantTablePerkIfPaid).
    items: (
      await attachLineOwners(
        ctx,
        verifiedSessionId,
        pricing.pricedItems,
        args.paymentMethod === "mine" ? (effectiveTargetDinerId ?? effectiveDinerId) : undefined,
      )
    ).map((item) => ({ ...item, checkedOff: false })),
    payByMs: now + UNPAID_HOLD_TIMEOUT_MS,
    createdAtMs: now,
  });

  await clearOrderedCartLines(ctx, {
    sessionId: verifiedSessionId,
    paymentMethod: args.paymentMethod,
    ownerDinerId: effectiveTargetDinerId ?? effectiveDinerId,
    items: pricing.pricedItems,
    now,
  });
  await scheduleUnpaidOrderExpiry(ctx, orderId, now + UNPAID_HOLD_TIMEOUT_MS);

  return {
    ok: true as const,
    orderId,
    ticketCode,
    trackingToken,
    isPaidOnline: false,
  };
}

/** At most this many pay-at-counter orders may wait for payment at one table. */
export const MAX_UNPAID_COUNTER_ORDERS = 3;

async function countUnpaidCounterOrders(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<number> {
  let count = 0;
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    // Any unpaid counter order still open counts, even once the kitchen has started it.
    if (order.status !== "served" && order.status !== "cancelled" && order.paymentStatus === "unpaid" && order.payByMs !== undefined) {
      count += 1;
    }
  }
  return count;
}
