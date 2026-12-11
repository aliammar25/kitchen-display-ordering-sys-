/**
 * Reading and removing a left guest's dishes on a pay-at-counter order, for the
 * cashier feed. "Keep" needs no server state: the cashier just confirms payment
 * as today, and the line keeps who chose it.
 *
 * The same list carries dishes that sold out after the order was sent. Those
 * must come off before payment — the cashier must not take cash for a dish the
 * kitchen cannot make.
 */
import { internal } from "../../_generated/api";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { requireRole, writeAuditLog } from "../auth/rbac";
import { cancelOrderAndReconcile } from "../orders/orderLifecycle";
import { scheduleUnpaidOrderExpiry } from "../orders/unpaidOrderExpiry";
import { normalizeTicketCode } from "../security/validation";
import {
  findLeftGuestItems,
  hasInFlightCardPayment,
  isPendingIntentAuthorizedInEvents,
  isUnpaidCounterOrder,
  planRemoveLeftGuestItem,
  type LeftGuestItem,
} from "./leftGuestItems";


const PAY_AFTER_REMOVAL_MS = 10 * 60 * 1000;
/**
 * Which of these lines' dishes the kitchen can no longer make, read from the
 * menu rows for just these dish ids — never the whole menu. A free perk dish
 * is never asked about, so its row is not read. Pass a cache to share one
 * dish's answer across orders on the cashier board.
 */
export async function soldOutDishIdsForItems(
  ctx: QueryCtx | MutationCtx,
  items: ReadonlyArray<{ readonly dishId: string; readonly complimentary?: boolean }>,
  dishCache?: Map<string, boolean>,
): Promise<ReadonlySet<string>> {
  const dishIds = [
    ...new Set(
      items.flatMap((item) => (item.complimentary ? [] : [item.dishId])),
    ),
  ];
  const soldOut = new Set<string>();
  await Promise.all(
    dishIds.map(async (dishId) => {
      let isSoldOut = dishCache?.get(dishId);
      if (isSoldOut === undefined) {
        const row = await ctx.db
          .query("menuItems")
          .withIndex("by_dish_id", (q) => q.eq("dishId", dishId))
          .first();
        isSoldOut = Boolean(row && (row.soldOut || row.isArchived));
        dishCache?.set(dishId, isSoldOut);
      }
      if (isSoldOut) {
        soldOut.add(dishId);
      }
    }),
  );
  return soldOut;
}

/**
 * The sold-out dish that must come off an order before it is confirmed paid,
 * or null when every dish can still be made. The cashier must not take cash
 * for a dish the kitchen cannot make.
 */
export async function soldOutBlockForOrder(
  ctx: MutationCtx,
  order: Doc<"orders">,
) {
  // Only a waiting counter order has the Remove step; split orders that hit a
  // sold-out dish are cancelled as a whole elsewhere.
  if (!isUnpaidCounterOrder(order)) {
    return null;
  }
  const soldOutDishIds = await soldOutDishIdsForItems(ctx, order.items);
  const blocked = order.items.find(
    (item) => !item.complimentary && soldOutDishIds.has(item.dishId),
  );
  if (!blocked) {
    return null;
  }
  return {
    ok: false as const,
    errorCode: "sold_out_dish" as const,
    errorEn: `${blocked.nameEn} just ran out. Remove it from the bill, then confirm.`,
    errorAr: `${blocked.nameAr} خلص. شيله من الحساب وبعدين أكد.`,
  };
}

/**
 * The dishes to ask about on one counter order: a left guest's, and any that
 * sold out since the order was sent. None when the order is not a waiting
 * counter order. A sold-out dish needs no live session to be told apart; a
 * left guest's does, so without one only sold-out dishes are listed. One
 * session read per order; pass caches to share them across the board.
 */
export async function leftGuestItemsForOrder(
  ctx: QueryCtx | MutationCtx,
  order: Doc<"orders">,
  sessionCache?: Map<Id<"tableSessions">, Doc<"tableSessions"> | null>,
  dishCache?: Map<string, boolean>,
): Promise<Array<LeftGuestItem>> {
  if (!isUnpaidCounterOrder(order)) {
    return [];
  }
  const soldOutDishIds = await soldOutDishIdsForItems(
    ctx,
    order.items,
    dishCache,
  );
  if (!order.sessionId) {
    return findLeftGuestItems(order.items, [], soldOutDishIds).filter(
      (item) => item.reason === "sold_out",
    );
  }
  let session = sessionCache?.get(order.sessionId);
  if (session === undefined) {
    session = await ctx.db.get("tableSessions", order.sessionId);
    sessionCache?.set(order.sessionId, session);
  }
  if (!session || session.status !== "active") {
    return findLeftGuestItems(order.items, [], soldOutDishIds).filter(
      (item) => item.reason === "sold_out",
    );
  }
  return findLeftGuestItems(
    order.items,
    session.diners.map((diner) => diner.id),
    soldOutDishIds,
  );
}

export type RemoveLeftGuestItemResult =
  | {
      readonly ok: true;
      readonly outcome: "removed" | "cancelled";
      readonly totalPiasters: number;
    }
  | {
      readonly ok: false;
      readonly errorCode:
        | "invalid_state"
        | "payment_in_flight"
        | "item_changed"
        | "not_left_guest";
      readonly errorEn: string;
      readonly errorAr: string;
    };

/**
 * Takes one asked-about dish — a left guest's, or one that sold out — off a
 * waiting counter order at the cashier's ask. Refused when the order moved on
 * (paid, split, cooking), when a card payment is in flight, or when the dish
 * no longer qualifies (its owner is seated after all, or it is back on the
 * menu). Removing the last dish cancels the order as a staff void — nothing
 * was charged, so no refund.
 */
export async function handleRemoveLeftGuestItem(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly ticketCode: string;
    readonly itemIndex: number;
    readonly expectedDishId: string;
    readonly expectedOwnerDinerId: string;
    readonly expectedQuantity?: number;
    readonly expectedLineTotalPiasters?: number;
    readonly expectedItemCount?: number;
  },
): Promise<RemoveLeftGuestItemResult> {
  const actor = await requireRole(ctx, args.sessionToken, ["cashier", "admin"]);

  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) =>
      q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
    )
    .first();

  if (!order || !isUnpaidCounterOrder(order)) {
    return {
      ok: false,
      errorCode: "invalid_state",
      errorEn: "This order is no longer waiting to be paid at the counter.",
      errorAr: "الطلب ده مبقاش مستني يتدفع عند الكاشير.",
    };
  }
  const pendingPiId = order.pendingStripePaymentIntentId;
  const pendingHoldAuthorized = pendingPiId
    ? isPendingIntentAuthorizedInEvents(
        await ctx.db
          .query("stripeEvents")
          .withIndex("by_payment_intent", (q) =>
            q.eq("paymentIntentId", pendingPiId),
          )
          .collect(),
      )
    : false;
  if (hasInFlightCardPayment(order) || pendingHoldAuthorized) {
    return {
      ok: false,
      errorCode: "payment_in_flight",
      errorEn: "A card payment on this order is in progress. Wait for it, then try again.",
      errorAr: "في دفع بالكارت شغال على الطلب ده. استنى يخلص وجرب تاني.",
    };
  }
  // A sold-out dish can come off without a live session. Without one nobody
  // can be told apart from a seated guest, so only sold out qualifies below.
  let seatedDinerIds: Array<string> = order.items.map(
    (item) => item.ownerDinerId ?? "",
  );
  if (order.sessionId) {
    const session = await ctx.db.get("tableSessions", order.sessionId);
    if (session?.status === "active") {
      seatedDinerIds = session.diners.map((diner) => diner.id);
    }
  }
  const soldOutDishIds = await soldOutDishIdsForItems(ctx, order.items);

  const plan = planRemoveLeftGuestItem({
    items: order.items,
    itemIndex: args.itemIndex,
    expectedDishId: args.expectedDishId,
    expectedOwnerDinerId: args.expectedOwnerDinerId,
    expectedQuantity: args.expectedQuantity,
    expectedLineTotalPiasters: args.expectedLineTotalPiasters,
    expectedItemCount: args.expectedItemCount,
    seatedDinerIds,
    soldOutDishIds,
    tipPercent: order.tipPercent,
    tipPiasters: order.tipPiasters,
  });
  if (!plan.ok) {
    return plan.reason === "not_left_guest"
      ? args.expectedOwnerDinerId === ""
        ? {
            ok: false,
            errorCode: "not_left_guest" as const,
            errorEn: "That dish is available again, so it stays on the bill.",
            errorAr: "الطبق ده بقى متاح تاني، فهيبقى على الحساب.",
          }
        : {
            ok: false,
            errorCode: "not_left_guest" as const,
            errorEn: "That guest is back at the table, so their dish stays on the bill.",
            errorAr: "الضيف ده رجع للترابيزة، فطبقه هيبقى على الحساب.",
          }
      : {
          ok: false,
          errorCode: "item_changed" as const,
          errorEn: "This bill changed since it was shown. Read the new bill, then ask again.",
          errorAr: "الحساب اتغير من ساعة ما ظهر. اقرا الحساب الجديد واسأل تاني.",
        };
  }

  const removedText = plan.removedItem.ownerName.trim()
    ? `${plan.removedItem.ownerName}'s ${plan.removedItem.nameEn} ×${plan.removedItem.quantity}`
    : `${plan.removedItem.nameEn} ×${plan.removedItem.quantity}`;

  if (plan.cancelOrder) {
    await cancelOrderAndReconcile(ctx, order, {
      cancellationCode: "staff_void",
      reason: `Removed ${removedText}, the only dish left on the order`,
      actor,
      auditAction: "order.remove_left_guest_item",
    });
    return { ok: true, outcome: "cancelled", totalPiasters: 0 };
  }

  // The guest is at the counter with a new total: give them time to pay it.
  // Any stale unconfirmed PI from an abandoned card sheet is cleared and cancelled for free.
  const payByMs = Math.max(order.payByMs ?? 0, Date.now() + PAY_AFTER_REMOVAL_MS);
  await ctx.db.patch("orders", order._id, {
    items: plan.remainingItems,
    subtotalPiasters: plan.breakdown.subtotalPiasters,
    servicePiasters: plan.breakdown.servicePiasters,
    vatPiasters: plan.breakdown.vatPiasters,
    tipPercent: plan.breakdown.tipPercent,
    tipPiasters: plan.breakdown.tipPiasters,
    totalPiasters: plan.breakdown.totalPiasters,
    pendingStripePaymentIntentId: undefined,
    payByMs,
  });
  if (pendingPiId) {
    await ctx.scheduler.runAfter(
      0,
      internal.stripe.cancelPaymentIntentInternal,
      {
        paymentIntentId: pendingPiId,
        ticketCode: order.ticketCode,
      },
    );
  }
  if (payByMs !== order.payByMs) {
    await scheduleUnpaidOrderExpiry(ctx, order._id, payByMs);
  }
  await writeAuditLog(ctx, {
    actor,
    action: "order.remove_left_guest_item",
    targetType: "order",
    targetId: order.ticketCode,
    summary: `Removed ${removedText} from #${order.ticketCode} (Table ${order.tableNumber}); new total ${(plan.breakdown.totalPiasters / 100).toFixed(2)} EGP.`,
  });

  return {
    ok: true,
    outcome: "removed",
    totalPiasters: plan.breakdown.totalPiasters,
  };
}
