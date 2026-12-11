/** Order ticket code generation, allergy extraction, and database mapping helpers. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import {
  constantTimeEqual,
  generateOrderTicketCode,
  generateRandomHex,
} from "../security/crypto";
import { pickSplitPeople, splitAmountsForPeople } from "./orderState";
import { findAuthorizedDinerIndex } from "../tables/tableSessionMutations";
import { CANCEL_LEAVING } from "../tables/tableHelpers";
import {
  isClaimActive,
  isClaimBlockedByOther,
  isClaimBlockingDiner,
} from "../payments/holdDecision";

// Single Cairo service-day definition (01:30 rollover) lives in
// convex/lib/core/venueTime.ts, shared with table sessions/sweeper.
export { getCairoServiceDayStartUtcMs } from "../core/venueTime";

export function mintOrderTrackingToken(): string {
  return generateRandomHex(24);
}

/**
 * Strips server-only tracking secrets from order docs returned by queries.
 * Tracking tokens are issued once upon order creation / payment finalization.
 */
export function sanitizeOrderForClient<T extends Doc<"orders">>(
  order: T,
): Omit<T, "trackingToken"> {
  const { trackingToken: _omitted, ...safe } = order;
  return safe;
}

/** Removes provider references and private identifiers from shared table orders. */
export function sanitizeOrderForSharedSession(order: Doc<"orders">) {
  const {
    trackingToken: _trackingToken,
    memberId: _memberId,
    dinerId: _dinerId,
    cancelledReason: _cancelledReason,
    stripePaymentIntentId: _stripePaymentIntentId,
    pendingStripePaymentIntentId: _pendingStripePaymentIntentId,
    processedStripePaymentIntentIds: _processedStripePaymentIntentIds,
    doubleCollectionAlert: _doubleCollectionAlert,
    doubleCollectionPaymentIntentId: _doubleCollectionPaymentIntentId,
    doubleCollectionRefundId: _doubleCollectionRefundId,
    stripeReceiptUrl: _stripeReceiptUrl,
    stripeInvoiceId: _stripeInvoiceId,
    stripeInvoiceUrl: _stripeInvoiceUrl,
    stripeInvoicePdfUrl: _stripeInvoicePdfUrl,
    refundId: _refundId,
    refundIds: _refundIds,
    refundError: _refundError,
    expectedRefundCount: _expectedRefundCount,
    cancellationEmailSentAtMs: _cancellationEmailSentAtMs,
    cashierConfirmedByMemberId: _cashierConfirmedByMemberId,
    cashierConfirmedByName: _cashierConfirmedByName,
    cancelledByMemberId: _cancelledByMemberId,
    splitShares,
    ...publicOrder
  } = order;

  return {
    ...publicOrder,
    splitShares: splitShares?.map(
      ({ stripePaymentIntentId: _stripePaymentIntentId, ...share }) => share,
    ),
  };
}

export function sanitizeCancelledOrderForSharedSession(
  order: Doc<"orders">,
  refundStatus: NonNullable<Doc<"orders">["refundStatus"]>,
  refundAmountPiasters: number,
) {
  if (order.status !== "cancelled") {
    throw new Error("Only cancelled orders can use the shared-session view.");
  }

  return {
    ...sanitizeOrderForSharedSession(order),
    refundStatus,
    refundAmountPiasters,
  };
}

export interface OrderAccessAuth {
  readonly sessionToken?: string;
  readonly dinerToken?: string;
  readonly trackingToken?: string;
}

export interface OrderAccessResult {
  readonly member: Awaited<ReturnType<typeof resolveMemberBySessionToken>>;
  readonly isStaff: boolean;
  readonly isCashierOrAdmin: boolean;
  readonly isOwner: boolean;
  /** The caller's seat at the order's table, when they proved one. */
  readonly seatedDinerId?: string;
  readonly canRead: boolean;
  readonly canReadPrivatePaymentDetails: boolean;
  /** The caller's seat placed this order (or it was placed for them) while they sat there. */
  readonly seatPlacedIt: boolean;
}

/**
 * Evaluates order read & mutation authorization (strictly default-deny):
 * - Tracking token match (24-byte random hex minted on order creation)
 * - Seated table diner proof (`dinerToken` or `memberId` seated on `order.sessionId`)
 * - Owning `memberId`
 * - Staff role (`kitchen` / `cashier` / `admin`)
 *
 * Legacy orders without `trackingToken` are NEVER world-readable; they remain
 * accessible only to their owning `memberId`, seated `dinerToken`, or staff
 * until `seed:backfillOrderTrackingTokens` mints their tokens.
 */
export async function evaluateOrderAccess(
  ctx: QueryCtx | MutationCtx,
  order: Doc<"orders">,
  auth: OrderAccessAuth,
): Promise<OrderAccessResult> {
  const member = await resolveMemberBySessionToken(ctx, auth.sessionToken);
  const isCashierOrAdmin =
    member?.role === "cashier" || member?.role === "admin";
  const isStaff = isCashierOrAdmin || member?.role === "kitchen";

  const matchesMember = Boolean(
    member && order.memberId && order.memberId === member.memberId,
  );

  const cleanedTracking = auth.trackingToken?.trim();
  const matchesTrackingToken = Boolean(
    order.trackingToken &&
      cleanedTracking &&
      constantTimeEqual(order.trackingToken, cleanedTracking),
  );

  let seatedDinerId: string | undefined;
  let seatPlacedIt = false;
  if (order.sessionId && (auth.dinerToken?.trim() || member?.memberId)) {
    const session = await ctx.db.get("tableSessions", order.sessionId);
    if (session && session.status === "active") {
      const idx = findAuthorizedDinerIndex(session, {
        dinerToken: auth.dinerToken,
        memberId: member?.memberId,
      });
      const seat = idx >= 0 ? session.diners[idx] : undefined;
      seatedDinerId = seat?.id;
      // A seat that took this id after the order was placed (a guest who left, whose id
      // someone else now uses) did not place it.
      seatPlacedIt = Boolean(
        seat &&
          (seat.id === order.dinerId || seat.id === order.targetDinerId) &&
          (seat.joinedAtMs ?? 0) <= order._creationTime,
      );
    }
  }
  const matchesSeatedDiner = seatedDinerId !== undefined;

  const isOwner =
    matchesTrackingToken || matchesMember || matchesSeatedDiner;
  const canRead = isOwner || isStaff;
  const canReadPrivatePaymentDetails =
    matchesTrackingToken || matchesMember || isStaff;

  return {
    member,
    isStaff,
    isCashierOrAdmin,
    isOwner,
    seatedDinerId,
    seatPlacedIt,
    canRead,
    canReadPrivatePaymentDetails,
  };
}

export interface SplitShareSnapshotEntry {
  readonly dinerId: string;
  readonly dinerName: string;
  readonly amountPiasters: number;
}

export function buildSplitSharesFromSnapshot(params: {
  readonly snapshot: ReadonlyArray<SplitShareSnapshotEntry>;
  readonly initiatorDinerId?: string;
  readonly initiatorName: string;
  readonly initiatorPaidOnline: boolean;
  readonly paidChannel: "instapay" | "apple-pay" | "card" | "cashier";
  readonly stripePaymentIntentId?: string;
  readonly now: number;
}) {
  if (params.snapshot.length < 2) {
    return undefined;
  }
  const matchedIdx = params.initiatorDinerId
    ? params.snapshot.findIndex((entry) => entry.dinerId === params.initiatorDinerId)
    : -1;
  const initiatorIdx = matchedIdx >= 0 ? matchedIdx : 0;

  return params.snapshot.map((entry, idx) => {
    const paid = params.initiatorPaidOnline && idx === initiatorIdx;
    return {
      dinerId: entry.dinerId,
      dinerName: entry.dinerName,
      amountPiasters: entry.amountPiasters,
      paid,
      paidByName: paid ? params.initiatorName : undefined,
      paidChannel: paid ? params.paidChannel : undefined,
      paidAtMs: paid ? params.now : undefined,
      stripePaymentIntentId: paid ? params.stripePaymentIntentId : undefined,
    };
  });
}

export async function buildSplitSharesForSession(
  ctx: MutationCtx,
  params: {
    readonly sessionId?: Id<"tableSessions">;
    readonly totalPiasters: number;
    readonly initiatorDinerId?: string;
    readonly initiatorName: string;
    readonly initiatorPaidOnline: boolean;
    readonly paidChannel: "instapay" | "apple-pay" | "card" | "cashier";
    readonly stripePaymentIntentId?: string;
    readonly splitDinerIds?: ReadonlyArray<string>;
    readonly now: number;
  },
) {
  if (!params.sessionId) {
    return undefined;
  }
  const session = await ctx.db.get("tableSessions", params.sessionId);
  if (!session || session.diners.length < 2) {
    return undefined;
  }
  // The caller validates the pick first in the same transaction, so a bad
  // pick here should not happen. If it did, returning no shares would leave
  // a cashier split order with nobody owing a share (the payer owes the
  // whole bill), so this must stay unreachable.
  const picked = pickSplitPeople(
    session.diners,
    params.splitDinerIds,
    params.initiatorDinerId,
  );
  if (!picked.ok || picked.people.length < 2) {
    return undefined;
  }
  const people = picked.people;
  const amounts = splitAmountsForPeople(
    params.totalPiasters,
    people,
    params.initiatorDinerId,
  );
  const initiatorIdx = params.initiatorDinerId
    ? people.findIndex((d) => d.id === params.initiatorDinerId)
    : -1;

  return people.map((diner, idx) => {
    const isInitiator = initiatorIdx >= 0 && idx === initiatorIdx;
    const amountPiasters = amounts[idx] ?? 0;
    const paid = params.initiatorPaidOnline && isInitiator;
    return {
      dinerId: diner.id,
      dinerName: diner.name,
      amountPiasters,
      paid,
      paidByName: paid ? params.initiatorName : undefined,
      paidChannel: paid ? params.paidChannel : undefined,
      paidAtMs: paid ? params.now : undefined,
      stripePaymentIntentId: paid ? params.stripePaymentIntentId : undefined,
    };
  });
}

/**
 * Always server-generates a 6-character unambiguous alphanumeric ticket code
 * (`KR-XXXXXX`, 32^6 > 1B keyspace). Never trusts client-supplied preferred codes.
 */
export async function allocateUniqueTicketCode(
  ctx: MutationCtx,
): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = generateOrderTicketCode();
    const clash = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) => q.eq("ticketCode", candidate))
      .first();
    if (!clash) {
      return candidate;
    }
  }
  throw new Error("Could not allocate a unique order ticket code.");
}

export async function clearOrderedCartLines(
  ctx: MutationCtx,
  params: {
    readonly sessionId?: Id<"tableSessions">;
    readonly paymentMethod: "split" | "full" | "mine";
    readonly ownerDinerId?: string;
    /** The lines ordered ("Pay mine" removes exactly these from the bag). */
    readonly items?: ReadonlyArray<OwnableLine>;
    readonly now: number;
  },
): Promise<void> {
  if (!params.sessionId) {
    return;
  }
  await ctx.db.patch("tableSessions", params.sessionId, {
    ...CANCEL_LEAVING,
  });

  if (params.items) {
    // Remove exactly the lines that were ordered (for "Pay mine" the payer's own first,
    // the same pairing that tagged the order lines). Lines added meanwhile stay.
    const preferOwner = params.paymentMethod === "mine" ? params.ownerDinerId : undefined;
    for (const match of await pairWithBag(ctx, params.sessionId, params.items, preferOwner)) {
      if (match) {
        await ctx.db.delete("cartItems", match._id);
      }
    }
    return;
  }

  const sessionCart = await ctx.db
    .query("cartItems")
    .withIndex("by_session", (q) => q.eq("sessionId", params.sessionId!))
    .take(100);
  for (const line of sessionCart) {
    await ctx.db.delete("cartItems", line._id);
  }
}

interface OwnableLine {
  readonly dishId: string;
  readonly quantity: number;
  readonly note: string;
  readonly requiredOption?: { readonly id: string };
  readonly extras?: ReadonlyArray<{ readonly id: string }>;
  readonly complimentary?: boolean;
}

function lineKey(line: OwnableLine): string {
  const extras = (line.extras ?? []).map((e) => e.id).toSorted().join(",");
  return [line.dishId, line.quantity, line.requiredOption?.id ?? "", extras, line.note.trim()].join("|");
}

/**
 * Tags each order line with who put it in the bag, read from the table's bag on the
 * server (never from the phone). Must run before the ordered bag lines are cleared.
 * A line with no matching bag line stays untagged and counts as the table's.
 */
export async function attachLineOwners<T extends OwnableLine>(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions"> | undefined,
  items: ReadonlyArray<T>,
  /** "Pay mine": identical lines are matched to the payer's own bag lines first. */
  preferOwnerDinerId?: string,
): Promise<Array<T & { ownerDinerId?: string; sharedWithTable?: boolean }>> {
  if (!sessionId) {
    return [...items];
  }
  const matches = await pairWithBag(ctx, sessionId, items, preferOwnerDinerId);
  return items.map((item, i) => {
    const match = matches[i];
    return match
      ? { ...item, ownerDinerId: match.ownerDinerId, sharedWithTable: match.sharedWithTable }
      : { ...item };
  });
}

/**
 * Whether every paid-for line is still in the table's bag. False when a tablemate
 * already ordered those dishes, or someone changed or removed them, while a card
 * payment was confirming: settling it would order them twice or cook deleted dishes.
 */
export async function bagStillHas(
  ctx: QueryCtx,
  sessionId: Id<"tableSessions">,
  items: ReadonlyArray<OwnableLine>,
): Promise<boolean> {
  const matches = await pairWithBag(ctx, sessionId, items, undefined);
  return items.every((item, i) => item.complimentary === true || matches[i] !== undefined);
}

/**
 * Before checkout starts: every line must still be in the bag, and none may be waiting
 * on a "can I take this out?" ask (its owner has a few minutes to keep it). The screen
 * already waits; this keeps a direct call from ordering a dish someone is deciding on.
 */
export async function checkBagForCheckout(
  ctx: QueryCtx,
  sessionId: Id<"tableSessions">,
  items: ReadonlyArray<OwnableLine>,
  callerDinerId?: string,
  nowMs: number = Date.now(),
  preferOwnerDinerId?: string,
): Promise<"ok" | "cart_changed" | "removal_pending" | "lines_claimed"> {
  const matches = await pairWithBag(ctx, sessionId, items, preferOwnerDinerId);
  if (!items.every((item, i) => item.complimentary === true || matches[i] !== undefined)) {
    return "cart_changed";
  }
  // An unkept ask either still runs or its scheduled removal is about to take the line.
  const asked = matches.some(
    (line) => line?.removalRequest !== undefined && line.removalRequest.keptAtMs === undefined,
  );
  if (asked) {
    return "removal_pending";
  }
  for (const line of matches) {
    if (!line || !isClaimActive(line.checkoutClaim, nowMs)) {
      continue;
    }
    if (isClaimBlockedByOther(line.checkoutClaim, callerDinerId, nowMs)) {
      return "lines_claimed";
    }
    const owner = await ctx.db.get("pendingCheckouts", line.checkoutClaim!.pendingCheckoutId);
    if (isClaimBlockingDiner(line.checkoutClaim, callerDinerId, owner?.status, nowMs)) {
      return "lines_claimed";
    }
  }
  return "ok";
}

/** Each order line's bag line (identical lines go to `preferOwner` first), or undefined. */
async function pairWithBag(
  ctx: QueryCtx,
  sessionId: Id<"tableSessions">,
  items: ReadonlyArray<OwnableLine>,
  preferOwner: string | undefined,
): Promise<Array<Doc<"cartItems"> | undefined>> {
  const pool = new Map<string, Array<Doc<"cartItems">>>();
  for await (const line of ctx.db
    .query("cartItems")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    const key = lineKey(line);
    const bucket = pool.get(key) ?? [];
    pool.set(key, line.ownerDinerId === preferOwner ? [line, ...bucket] : [...bucket, line]);
  }
  return items.map((item) => (item.complimentary ? undefined : pool.get(lineKey(item))?.shift()));
}
