/**
 * Whether a guest's seat is in use: dishes in the bag, orders placed by them or
 * for them, a bill share, or an online payment in progress. A signed-in guest
 * who moved to another device keeps the seat under a new diner id, so their
 * earlier orders and payments also match by account.
 */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";

/** Chairs staff may add to a table beyond its own seats. */
export const MAX_EXTRA_SEATS = 4;

interface SeatShare {
  readonly dinerId?: string;
}

export interface SeatUsageData {
  readonly cartOwnerIds: ReadonlySet<string>;
  readonly orders: ReadonlyArray<{
    readonly status: string;
    readonly dinerId?: string;
    readonly targetDinerId?: string;
    readonly memberId?: string;
    readonly splitShares?: ReadonlyArray<SeatShare>;
  }>;
  readonly pending: ReadonlyArray<{
    readonly dinerId?: string;
    readonly targetDinerId?: string;
    readonly memberId?: string;
    readonly splitDinerIds?: ReadonlyArray<string>;
    readonly splitSharesSnapshot?: ReadonlyArray<SeatShare>;
  }>;
}

export function isSeatInUse(
  diner: { readonly id: string; readonly memberId?: string },
  data: SeatUsageData,
): boolean {
  const { id, memberId } = diner;
  const sameAccount = (other?: string): boolean =>
    memberId !== undefined && other === memberId;
  if (data.cartOwnerIds.has(id)) {
    return true;
  }
  const hasOrder = data.orders.some(
    (order) =>
      order.status !== "cancelled" &&
      (order.dinerId === id ||
        order.targetDinerId === id ||
        sameAccount(order.memberId) ||
        (order.splitShares?.some((share) => share.dinerId === id) ?? false)),
  );
  if (hasOrder) {
    return true;
  }
  return data.pending.some(
    (checkout) =>
      checkout.dinerId === id ||
      checkout.targetDinerId === id ||
      sameAccount(checkout.memberId) ||
      (checkout.splitDinerIds?.includes(id) ?? false) ||
      (checkout.splitSharesSnapshot?.some((share) => share.dinerId === id) ??
        false),
  );
}

/**
 * How long an unfinished online payment keeps a seat. Stripe never cancels a
 * payment the guest walked away from, so without a limit a closed tab would
 * hold the seat for the rest of the visit.
 */
export const PENDING_SEAT_HOLD_MS = 30 * 60 * 1000;

/** Keeps only the online payments started within `PENDING_SEAT_HOLD_MS`. */
export function recentPendingCheckouts<T extends { readonly createdAtMs: number }>(
  rows: ReadonlyArray<T>,
  nowMs: number,
): Array<T> {
  return rows.filter((row) => nowMs - row.createdAtMs < PENDING_SEAT_HOLD_MS);
}

/** Reads everything `isSeatInUse` needs for one table visit. */
export async function loadSeatUsage(
  ctx: QueryCtx | MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<SeatUsageData> {
  const cartLines = await ctx.db
    .query("cartItems")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .collect();
  const orders = await ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .collect();
  const pending = await ctx.db
    .query("pendingCheckouts")
    .withIndex("by_session_and_status", (q) =>
      q.eq("sessionId", sessionId).eq("status", "pending"),
    )
    .collect();
  return {
    cartOwnerIds: new Set(cartLines.map((line) => line.ownerDinerId)),
    orders,
    pending: recentPendingCheckouts(pending, Date.now()),
  };
}

/**
 * How long a tablemate's card payment that includes a guest's share keeps that
 * guest from leaving: long enough to type a card and pass 3-D Secure, short
 * enough that a payment form left open does not hold anyone at the table.
 */
export const PAYMENT_CONFIRM_HOLD_MS = 3 * 60 * 1000;

/** This card payment is a tablemate's, started moments ago, for a split this guest is in. */
export function isTablematePaymentFor(
  checkout: {
    readonly dinerId?: string;
    readonly createdAtMs: number;
    readonly splitDinerIds?: ReadonlyArray<string>;
  },
  dinerId: string,
  nowMs: number,
): boolean {
  return (
    checkout.dinerId !== dinerId &&
    nowMs - checkout.createdAtMs < PAYMENT_CONFIRM_HOLD_MS &&
    (checkout.splitDinerIds?.includes(dinerId) ?? false)
  );
}

/** A tablemate's card payment for a split with this guest in it is going through. */
export async function tablemateIsPayingFor(
  ctx: QueryCtx | MutationCtx,
  sessionId: Id<"tableSessions">,
  dinerId: string,
  nowMs: number,
): Promise<boolean> {
  for (const checkout of await paymentAttempts(ctx, sessionId)) {
    if (isTablematePaymentFor(checkout, dinerId, nowMs)) {
      return true;
    }
  }
  return false;
}

/**
 * Card payments still open at the table. A declined card is marked "failed", yet the
 * guest can try another card on the same payment, so those count too (the time
 * windows above keep an abandoned one from holding anything for long).
 */
export async function paymentAttempts(
  ctx: QueryCtx | MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<Array<Doc<"pendingCheckouts">>> {
  const byStatus = (status: "pending" | "failed") =>
    ctx.db
      .query("pendingCheckouts")
      .withIndex("by_session_and_status", (q) => q.eq("sessionId", sessionId).eq("status", status))
      .order("desc")
      .take(50);
  return [...(await byStatus("pending")), ...(await byStatus("failed"))];
}
