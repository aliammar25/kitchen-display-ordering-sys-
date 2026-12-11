/** Atomically creates paid orders from pending Stripe checkouts with idempotency guards. */
import type { Doc, Id } from "../../_generated/dataModel";
import { UNPAID_HOLD_TIMEOUT_MS } from "../orders/orderLifecycleRules";
import { scheduleUnpaidOrderExpiry } from "../orders/unpaidOrderExpiry";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { isSessionLive } from "../tables/tableHelpers";
import {
  allocateUniqueTicketCode,
  buildSplitSharesFromSnapshot,
  attachLineOwners,
  bagStillHas,
  clearOrderedCartLines,
  evaluateOrderAccess,
  mintOrderTrackingToken,
  type SplitShareSnapshotEntry,
} from "../orders/orderDb";
import {
  computeServerCheckBreakdown,
  pickSplitPeople,
  splitAmountsForPeople,
} from "../orders/orderState";
import {
  findUnavailableDishIdsFromDb,
  priceOrderItemsFromDb,
  type ClientOrderItemInput,
  type PricedOrderItem,
} from "../orders/pricing";
import { grantTablePerkIfPaid } from "../menu/tablePerk";
import { normalizeTicketCode } from "../security/validation";

export { settleExistingOrderFromStripe } from "./existingOrderStripeDb";

export async function authorizeInvoiceAccess(
  ctx: QueryCtx,
  args: {
    readonly ticketCode: string;
    readonly sessionToken?: string;
    readonly dinerId?: string;
    readonly dinerToken?: string;
    readonly trackingToken?: string;
    readonly sessionId?: Id<"tableSessions">;
  },
): Promise<
  | { readonly status: "not_found" }
  | { readonly status: "forbidden" }
  | {
      readonly status: "ok";
      readonly order: Doc<"orders">;
      /** The placer (or staff): may see the receipt, tracking link and invoice. */
      readonly isPlacer: boolean;
    }
> {
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) =>
      q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
    )
    .first();
  if (!order) {
    return { status: "not_found" };
  }

  const access = await evaluateOrderAccess(ctx, order, {
    sessionToken: args.sessionToken,
    dinerToken: args.dinerToken,
    trackingToken: args.trackingToken,
  });

  if (!access.isCashierOrAdmin && !access.isOwner) {
    return { status: "forbidden" };
  }

  // Tablemates may pay toward a shared order, but its receipt and invoice are the placer's.
  const isPlacer =
    access.canReadPrivatePaymentDetails ||
    (access.seatPlacedIt && access.seatedDinerId === order.dinerId);
  return { status: "ok", order, isPlacer };
}

export interface PendingCheckoutPriceSnapshot {
  readonly subtotalPiasters?: number;
  readonly servicePiasters?: number;
  readonly vatPiasters?: number;
  readonly tipPiasters: number;
  readonly totalPiasters: number;
  readonly expectedChargePiasters: number;
  readonly splitSharesSnapshot?: ReadonlyArray<SplitShareSnapshotEntry>;
  readonly splitDinerIds?: ReadonlyArray<string>;
}

export async function settleNewStripeOrder(
  ctx: MutationCtx,
  args: {
    readonly ticketCode?: string;
    readonly stripePaymentIntentId: string;
    readonly stripeReceiptUrl?: string;
    readonly sessionId?: Id<"tableSessions">;
    readonly sessionToken?: string;
    readonly memberId?: Id<"members">;
    readonly dinerId?: string;
    readonly targetDinerId?: string;
    readonly tableNumber: string;
    readonly guestName: string;
    readonly allergyAlert?: string;
    readonly tipPercent: 0 | 5 | 10;
    readonly tipPiasters?: number;
    readonly paymentMethod: "split" | "full" | "mine";
    readonly splitDinerIds?: ReadonlyArray<string>;
    readonly paidSharePiasters: number;
    readonly items: ReadonlyArray<ClientOrderItemInput>;
    readonly priceSnapshot?: PendingCheckoutPriceSnapshot;
  },
) {
  const existingConsumed = await ctx.db
    .query("consumedStripeIntents")
    .withIndex("by_payment_intent", (q) =>
      q.eq("paymentIntentId", args.stripePaymentIntentId),
    )
    .unique();
  if (existingConsumed) {
    const existingOrder = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) =>
        q.eq("ticketCode", existingConsumed.ticketCode),
      )
      .first();
    if (existingConsumed.flow === "table_checkout") {
      return {
        ok: true as const,
        orderId: existingOrder?._id,
        ticketCode: existingConsumed.ticketCode,
        trackingToken: existingOrder?.trackingToken,
        alreadyProcessed: true as const,
      };
    }
    return {
      ok: false as const,
      errorCode: "payment_intent_already_used" as const,
    };
  }

  const existingByPi = await ctx.db
    .query("orders")
    .withIndex("by_stripe_payment_intent", (q) =>
      q.eq("stripePaymentIntentId", args.stripePaymentIntentId),
    )
    .first();
  if (existingByPi) {
    return {
      ok: true as const,
      orderId: existingByPi._id,
      ticketCode: existingByPi.ticketCode,
      trackingToken: existingByPi.trackingToken,
      alreadyProcessed: true as const,
    };
  }

  if (args.items.length === 0 || args.items.length > 50) {
    return { ok: false as const, errorCode: "empty_order" as const };
  }

  // Never settle a table checkout into a table session that was already closed/freed.
  if (args.sessionId) {
    const tableSession = await ctx.db.get("tableSessions", args.sessionId);
    // A visit that ended while the card was confirming (released, or the service day
    // rolled over before the sweeper ran) takes no new order: the payment is refunded.
    if (!tableSession || !(await isSessionLive(ctx, tableSession, Date.now()))) {
      return { ok: false as const, errorCode: "session_closed" as const };
    }
    // Only require the payer to still be seated; a dish owner leaving mid-payment
    // does not abort a payment the payer already authorized.
    const seatedIds = new Set(tableSession.diners.map((diner) => diner.id));
    if (args.dinerId !== undefined && !seatedIds.has(args.dinerId)) {
      return { ok: false as const, errorCode: "table_changed" as const };
    }
    if (!(await bagStillHas(ctx, tableSession._id, args.items))) {
      return { ok: false as const, errorCode: "cart_changed" as const };
    }
  }

  let settledItems: ReadonlyArray<PricedOrderItem>;
  let breakdown: ReturnType<typeof computeServerCheckBreakdown>;
  let expectedChargePiasters: number;

  if (args.priceSnapshot) {
    const unavailableDishIds = await findUnavailableDishIdsFromDb(
      ctx,
      args.items,
    );
    if (unavailableDishIds.length > 0) {
      return {
        ok: false as const,
        errorCode: "sold_out" as const,
        unavailableDishIds,
      };
    }
    settledItems = args.items.map((item) => ({
      ...item,
      extras: item.extras ? [...item.extras] : undefined,
    }));
    const snapshotMenuTotal = settledItems.reduce(
      (sum, item) => sum + item.lineTotalPiasters,
      0,
    );
    const derived = computeServerCheckBreakdown(
      snapshotMenuTotal,
      args.tipPercent,
      args.priceSnapshot.tipPiasters,
    );
    breakdown = {
      subtotalPiasters:
        args.priceSnapshot.subtotalPiasters ?? derived.subtotalPiasters,
      servicePiasters:
        args.priceSnapshot.servicePiasters ?? derived.servicePiasters,
      vatPiasters: args.priceSnapshot.vatPiasters ?? derived.vatPiasters,
      tipPercent: derived.tipPercent,
      tipPiasters: args.priceSnapshot.tipPiasters,
      totalPiasters: args.priceSnapshot.totalPiasters,
    };
    expectedChargePiasters = args.priceSnapshot.expectedChargePiasters;
  } else {
    const pricing = await priceOrderItemsFromDb(ctx, args.items);
    if (!pricing.ok) {
      return {
        ok: false as const,
        errorCode: pricing.reason,
        unavailableDishIds: pricing.unavailableDishIds,
      };
    }
    settledItems = pricing.pricedItems;
    breakdown = computeServerCheckBreakdown(
      pricing.menuTotalPiasters,
      args.tipPercent,
      args.tipPiasters,
    );
    expectedChargePiasters = breakdown.totalPiasters;
    if (args.paymentMethod === "split" && args.sessionId) {
      const session = await ctx.db.get("tableSessions", args.sessionId);
      if (session) {
        const chosen = args.splitDinerIds;
        const picked = pickSplitPeople(session.diners, chosen, args.dinerId);
        if (!picked.ok) {
          return {
            ok: false as const,
            errorCode: "split_people_changed" as const,
          };
        }
        if (picked.people.length >= 2) {
          const amounts = splitAmountsForPeople(
            breakdown.totalPiasters,
            picked.people,
            args.dinerId,
          );
          const payerIdx = picked.people.findIndex((d) => d.id === args.dinerId);
          expectedChargePiasters =
            (payerIdx >= 0 ? amounts[payerIdx] : amounts[0]) ??
            breakdown.totalPiasters;
        }
      }
    }
  }

  const resolvedMember = args.memberId
    ? await ctx.db.get("members", args.memberId)
    : null;
  const sessionMember = resolvedMember
    ? null
    : await resolveMemberBySessionToken(ctx, args.sessionToken);
  const effectiveMemberId = resolvedMember?._id ?? sessionMember?.memberId;
  const effectiveMemberName = resolvedMember?.name ?? sessionMember?.name;

  if (
    !Number.isFinite(expectedChargePiasters) ||
    expectedChargePiasters <= 0 ||
    !Number.isFinite(args.paidSharePiasters) ||
    Math.round(args.paidSharePiasters) !== Math.round(expectedChargePiasters)
  ) {
    return { ok: false as const, errorCode: "amount_mismatch" as const };
  }

  const now = Date.now();
  const ticketCode = await allocateUniqueTicketCode(ctx);
  const trackingToken = mintOrderTrackingToken();
  const resolvedGuestName =
    (args.guestName.trim() || effectiveMemberName || "Guest").slice(0, 60);

  const snapshotShares = args.priceSnapshot?.splitSharesSnapshot;
  // Shares come only from the split priced at checkout. A "split" priced for one guest
  // charged the whole bill, so it stays fully paid even if someone sat down since.
  const splitShares =
    args.paymentMethod === "split" && snapshotShares && snapshotShares.length >= 2
      ? buildSplitSharesFromSnapshot({
          snapshot: snapshotShares,
          initiatorDinerId: args.dinerId,
          initiatorName: resolvedGuestName,
          initiatorPaidOnline: true,
          paidChannel: "card",
          stripePaymentIntentId: args.stripePaymentIntentId,
          now,
        })
      : undefined;

  const allSharesPaid =
    splitShares !== undefined
      ? splitShares.every((share) => share.paid)
      : true;
  const collectedPiasters =
    splitShares !== undefined
      ? splitShares
          .filter((share) => share.paid)
          .reduce((sum, share) => sum + share.amountPiasters, 0)
      : Math.max(0, Math.round(args.paidSharePiasters));

  const orderLines = await attachLineOwners(
    ctx,
    args.sessionId,
    settledItems,
    args.paymentMethod === "mine" ? (args.targetDinerId ?? args.dinerId) : undefined,
  );

  const payByMs = allSharesPaid ? undefined : now + UNPAID_HOLD_TIMEOUT_MS;
  // Staff may have moved the party while the card confirmed: the kitchen needs the table they sit at now.
  const seatedTableNumber = args.sessionId
    ? (await ctx.db.get("tableSessions", args.sessionId))?.tableNumber
    : undefined;
  const orderId = await ctx.db.insert("orders", {
    ticketCode,
    trackingToken,
    sessionId: args.sessionId,
    memberId: effectiveMemberId,
    dinerId: args.dinerId,
    targetDinerId: args.targetDinerId,
    tableNumber: seatedTableNumber ?? args.tableNumber.trim().slice(0, 12),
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
    paymentStatus: allSharesPaid ? "paid" : "unpaid",
    paidChannel: "card",
    paidSharePiasters: collectedPiasters,
    paidAtMs: allSharesPaid ? now : undefined,
    payByMs,
    splitShares,
    stripePaymentIntentId: args.stripePaymentIntentId,
    processedStripePaymentIntentIds: [args.stripePaymentIntentId],
    stripeReceiptUrl: args.stripeReceiptUrl,
    items: orderLines.map((item) => ({
      ...item,
      checkedOff: false,
    })),
    createdAtMs: now,
  });
  await grantTablePerkIfPaid(ctx, orderId);

  await ctx.db.insert("consumedStripeIntents", {
    paymentIntentId: args.stripePaymentIntentId,
    ticketCode,
    flow: "table_checkout",
    amountPiasters: Math.max(0, Math.round(args.paidSharePiasters)),
    consumedAtMs: now,
  });

  await clearOrderedCartLines(ctx, {
    sessionId: args.sessionId,
    paymentMethod: args.paymentMethod,
    ownerDinerId: args.targetDinerId ?? args.dinerId,
    items: settledItems,
    now,
  });
  if (payByMs !== undefined) {
    await scheduleUnpaidOrderExpiry(ctx, orderId, payByMs);
  }

  return {
    ok: true as const,
    orderId,
    ticketCode,
    trackingToken,
    alreadyProcessed: false as const,
  };
}
