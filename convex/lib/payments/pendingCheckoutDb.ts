/**
 * Pending Checkout ledger — bridges Stripe PaymentIntent creation and final order creation.
 *
 * Why this exists:
 * When a customer clicks "Pay by Card", we don't fire the order to the kitchen until Stripe
 * actually captures the money. Instead, we snapshot the verified cart, tip, and split shares
 * into `pendingCheckouts` keyed by `stripePaymentIntentId`.
 * Once Stripe confirms payment (via `/checkout/return` OR the `/stripe/webhook` backup),
 * we consume this record idempotently and create the real kitchen order exactly once.
 */
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import type { SplitShareSnapshotEntry } from "../orders/orderDb";
import { pickSplitPeople } from "../orders/orderState";
import { settleNewStripeOrder } from "./orderStripeDb";
import { completeCartCaptureRecord } from "./cartHoldDb";
import { classifyPendingSettlementStatus, refundUnfulfilledCartCapture } from "./doubleCollectionDb";
import type { ClientOrderItemInput } from "../orders/pricing";
import { writeSystemAuditLog } from "../auth/rbac";
import { findAuthorizedDinerIndex } from "../tables/tableSessionMutations";
import { isSessionLive } from "../tables/tableHelpers";
import { normalizeTicketCode } from "../security/validation";
import { findPendingCheckoutByIntent, insertStripeEventLog, recordStripeRefundOutcome, type StripeEventLogInput } from "./stripeLogDb";
import { releaseCheckoutLineClaims, releaseDinerActiveClaims, resolveCartLinesForCheckout, stampCartLineClaims } from "./cartClaimsDb";

export { queryCheckoutReturnStatus } from "./checkoutReturnDb";
export { insertStripeEventLog, recordStripeRefundOutcome, type StripeEventLogInput };

export async function createPendingCheckoutRecord(
  ctx: MutationCtx,
  args: {
    readonly stripePaymentIntentId: string;
    readonly clientSecretHash?: string;
    readonly tableNumber: string;
    readonly sessionId?: Id<"tableSessions">;
    readonly sessionToken?: string;
    readonly dinerId?: string;
    readonly dinerToken?: string;
    readonly targetDinerId?: string;
    readonly guestName: string;
    readonly allergyAlert?: string;
    readonly paymentMethod: "split" | "full" | "mine";
    readonly tipPercent: 0 | 5 | 10;
    readonly subtotalPiasters?: number;
    readonly servicePiasters?: number;
    readonly vatPiasters?: number;
    readonly tipPiasters: number;
    readonly expectedChargePiasters: number;
    readonly totalPiasters: number;
    readonly splitDinerIds?: ReadonlyArray<string>;
    readonly splitSharesSnapshot?: ReadonlyArray<SplitShareSnapshotEntry>;
    readonly items: ReadonlyArray<ClientOrderItemInput>;
  },
) {
  const existing = await findPendingCheckoutByIntent(
    ctx,
    args.stripePaymentIntentId,
  );
  if (existing) {
    return { ok: true as const, pendingCheckoutId: existing._id };
  }

  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  const isCashierOrAdmin =
    member?.role === "cashier" || member?.role === "admin";
  let effectiveDinerId = args.dinerId;
  let effectiveTargetDinerId = args.targetDinerId;
  let splitDinerIds: Array<string> | undefined =
    args.splitDinerIds && args.splitDinerIds.length >= 2
      ? [...args.splitDinerIds]
      : args.splitSharesSnapshot && args.splitSharesSnapshot.length >= 2
        ? args.splitSharesSnapshot.map((s) => s.dinerId)
        : args.splitDinerIds
          ? [...args.splitDinerIds]
          : undefined;

  if (args.sessionId) {
    const session = await ctx.db.get("tableSessions", args.sessionId);
    const seatedIdx =
      session && session.status === "active"
        ? findAuthorizedDinerIndex(session, {
            dinerToken: args.dinerToken,
            memberId: member?.memberId,
          })
        : -1;
    if (
      !session ||
      session.status !== "active" ||
      session.tableNumber !== args.tableNumber.trim() ||
      seatedIdx < 0 ||
      // Same rule as placing an order: a visit past its release time is over.
      !(await isSessionLive(ctx, session, Date.now()))
    ) {
      return { ok: false as const, reason: "not_seated" as const };
    }
    const verifiedDinerId = session.diners[seatedIdx]!.id;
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
    // The split was priced a moment ago; if who's in it changed since, the
    // shares no longer match the table, so the guest has to start again.
    if (args.paymentMethod === "split" && splitDinerIds) {
      const picked = pickSplitPeople(session.diners, splitDinerIds, verifiedDinerId);
      if (!picked.ok) {
        return { ok: false as const, reason: "split_people_changed" as const };
      }
      splitDinerIds = picked.people.map((d) => d.id);
    } else {
      const seatedIds = new Set(session.diners.map((d) => d.id));
      if (splitDinerIds?.some((id) => !seatedIds.has(id))) {
        return { ok: false as const, reason: "table_changed" as const };
      }
    }
    effectiveDinerId = verifiedDinerId;
    effectiveTargetDinerId =
      args.paymentMethod === "mine"
        ? (args.targetDinerId ?? verifiedDinerId)
        : undefined;
    if (
      args.paymentMethod === "split" &&
      !splitDinerIds &&
      session.diners.length >= 2
    ) {
      const pickedAll = pickSplitPeople(session.diners, undefined, verifiedDinerId);
      splitDinerIds = pickedAll.ok ? pickedAll.people.map((d) => d.id) : undefined;
    }
  }

  const now = Date.now();
  let claimedCartItemIds: Array<Id<"cartItems">> | undefined;
  if (args.sessionId && effectiveDinerId) {
    const resolved = await resolveCartLinesForCheckout(ctx, {
      sessionId: args.sessionId,
      items: args.items,
      dinerId: effectiveDinerId,
      preferOwnerDinerId:
        args.paymentMethod === "mine"
          ? (effectiveTargetDinerId ?? effectiveDinerId)
          : undefined,
      nowMs: now,
    });
    if (!resolved.ok) {
      return { ok: false as const, reason: resolved.reason };
    }
    claimedCartItemIds = resolved.lines.map((line) => line._id);
    // One active claim per diner: replace any earlier abandoned checkout by this diner.
    await releaseDinerActiveClaims(ctx, {
      sessionId: args.sessionId,
      dinerId: effectiveDinerId,
      nowMs: now,
    });
  }

  const pendingCheckoutId = await ctx.db.insert("pendingCheckouts", {
    stripePaymentIntentId: args.stripePaymentIntentId,
    clientSecretHash: args.clientSecretHash,
    status: "pending",
    tableNumber: args.tableNumber.trim().slice(0, 12),
    sessionId: args.sessionId,
    memberId: member?.memberId,
    dinerId: effectiveDinerId,
    targetDinerId: effectiveTargetDinerId,
    guestName: (args.guestName.trim() || member?.name || "Guest").slice(0, 60),
    allergyAlert: args.allergyAlert?.trim().slice(0, 600) || undefined,
    paymentMethod: args.paymentMethod,
    tipPercent: args.tipPercent,
    subtotalPiasters:
      args.subtotalPiasters !== undefined
        ? Math.max(0, Math.round(args.subtotalPiasters))
        : undefined,
    servicePiasters:
      args.servicePiasters !== undefined
        ? Math.max(0, Math.round(args.servicePiasters))
        : undefined,
    vatPiasters:
      args.vatPiasters !== undefined
        ? Math.max(0, Math.round(args.vatPiasters))
        : undefined,
    tipPiasters: Math.max(0, Math.round(args.tipPiasters)),
    expectedChargePiasters: Math.max(0, Math.round(args.expectedChargePiasters)),
    totalPiasters: Math.max(0, Math.round(args.totalPiasters)),
    splitDinerIds,
    splitSharesSnapshot: args.splitSharesSnapshot
      ? args.splitSharesSnapshot.map((s) => ({ ...s }))
      : undefined,
    claimedCartItemIds,
    items: args.items.map((item) => ({
      ...item,
      extras: item.extras ? [...item.extras] : undefined,
    })),
    createdAtMs: now,
    updatedAtMs: now,
  });

  if (claimedCartItemIds && claimedCartItemIds.length > 0 && effectiveDinerId) {
    await stampCartLineClaims(ctx, {
      cartItemIds: claimedCartItemIds,
      pendingCheckoutId,
      dinerId: effectiveDinerId,
      nowMs: now,
    });
  }

  return { ok: true as const, pendingCheckoutId };
}

export async function settlePendingCheckoutRecord(
  ctx: MutationCtx,
  args: {
    readonly stripePaymentIntentId: string;
    readonly paidSharePiasters: number;
    readonly stripeReceiptUrl?: string;
    readonly stripeEventId?: string;
    readonly eventType?: string;
  },
) {
  const now = Date.now();
  const pending = await findPendingCheckoutByIntent(
    ctx,
    args.stripePaymentIntentId,
  );

  if (!pending) {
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
      await insertStripeEventLog(ctx, {
        stripeEventId: args.stripeEventId,
        eventType: args.eventType ?? "payment_intent.succeeded",
        paymentIntentId: args.stripePaymentIntentId,
        flow: "table_checkout",
        ticketCode: existingConsumed.ticketCode,
        outcome: "idempotent_replay",
      });
      return {
        ok: true as const,
        alreadyProcessed: true as const,
        ticketCode: existingConsumed.ticketCode,
        trackingToken: existingOrder?.trackingToken,
        orderId: existingOrder?._id,
      };
    }

    await insertStripeEventLog(ctx, {
      stripeEventId: args.stripeEventId,
      eventType: args.eventType ?? "payment_intent.succeeded",
      paymentIntentId: args.stripePaymentIntentId,
      flow: "table_checkout",
      outcome: "missing_pending_checkout_refund_scheduled",
      errorDetail: "No pendingCheckouts record found for captured PaymentIntent",
    });
    await writeSystemAuditLog(ctx, {
      action: "payment.captured_unfulfilled_alert",
      targetType: "payment_intent",
      targetId: args.stripePaymentIntentId,
      summary: `Captured table_checkout PI ${args.stripePaymentIntentId} had no pending draft — automatic refund scheduled.`,
    });
    await ctx.scheduler.runAfter(
      0,
      internal.stripe.refundStripePaymentIntentInternal,
      {
        paymentIntentId: args.stripePaymentIntentId,
        reason: "requested_by_customer",
        kind: "unfulfilled_checkout",
        failureReason: "missing_pending_checkout",
      },
    );
    return {
      ok: false as const,
      errorCode: "missing_pending_checkout" as const,
      refundScheduled: true as const,
    };
  }

  const gate = classifyPendingSettlementStatus(pending.status, Boolean(pending.ticketCode));
  if (gate === "already_fulfilled") {
    await insertStripeEventLog(ctx, {
      stripeEventId: args.stripeEventId,
      eventType: args.eventType ?? "payment_intent.succeeded",
      paymentIntentId: args.stripePaymentIntentId,
      flow: "table_checkout",
      ticketCode: pending.ticketCode,
      outcome: "idempotent_replay",
    });
    return { ok: true as const, alreadyProcessed: true as const, ticketCode: pending.ticketCode!, trackingToken: pending.trackingToken, orderId: pending.orderId };
  }
  if (gate === "complete_capture") {
    return completeCartCaptureRecord(ctx, {
      stripePaymentIntentId: args.stripePaymentIntentId,
      capturedPiasters: args.paidSharePiasters,
      stripeReceiptUrl: args.stripeReceiptUrl,
      stripeEventId: args.stripeEventId,
      eventType: args.eventType,
    });
  }
  if (gate === "already_refunding") {
    return {
      ok: false as const,
      errorCode: (pending.failureReason ?? "sold_out") as "sold_out" | "session_closed" | "table_changed" | "cart_changed" | "amount_mismatch" | "empty_order" | "invalid_item" | "payment_intent_already_used",
      refundScheduled: true as const,
    };
  }
  if (gate === "reject_and_refund") {
    await refundUnfulfilledCartCapture(ctx, {
      stripePaymentIntentId: args.stripePaymentIntentId,
      pending,
      failureReason: `capture_rejected_${pending.status}`,
      stripeEventId: args.stripeEventId,
      eventType: args.eventType,
      now,
    });
    return { ok: false as const, errorCode: "invalid_status" as const, refundScheduled: true as const };
  }

  const settled = await settleNewStripeOrder(ctx, {
    stripePaymentIntentId: args.stripePaymentIntentId,
    stripeReceiptUrl: args.stripeReceiptUrl,
    sessionId: pending.sessionId,
    memberId: pending.memberId,
    dinerId: pending.dinerId,
    targetDinerId: pending.targetDinerId,
    tableNumber: pending.tableNumber,
    guestName: pending.guestName,
    allergyAlert: pending.allergyAlert,
    tipPercent: pending.tipPercent,
    tipPiasters: pending.tipPiasters,
    paymentMethod: pending.paymentMethod,
    splitDinerIds: pending.splitDinerIds,
    paidSharePiasters: args.paidSharePiasters,
    items: pending.items,
    priceSnapshot: {
      subtotalPiasters: pending.subtotalPiasters,
      servicePiasters: pending.servicePiasters,
      vatPiasters: pending.vatPiasters,
      tipPiasters: pending.tipPiasters,
      totalPiasters: pending.totalPiasters,
      expectedChargePiasters: pending.expectedChargePiasters,
      splitSharesSnapshot: pending.splitSharesSnapshot,
      splitDinerIds: pending.splitDinerIds,
    },
  });

  if (!settled.ok) {
    await ctx.db.patch("pendingCheckouts", pending._id, {
      status: "needs_refund",
      failureReason: settled.errorCode,
      updatedAtMs: now,
    });
    await insertStripeEventLog(ctx, {
      stripeEventId: args.stripeEventId,
      eventType: args.eventType ?? "payment_intent.succeeded",
      paymentIntentId: args.stripePaymentIntentId,
      flow: "table_checkout",
      outcome: "needs_refund",
      errorDetail: settled.errorCode,
    });
    await writeSystemAuditLog(ctx, {
      action: "payment.captured_unfulfilled_alert",
      targetType: "payment_intent",
      targetId: args.stripePaymentIntentId,
      summary: `Captured checkout PI ${args.stripePaymentIntentId} (Table ${pending.tableNumber}) failed post-capture settlement (${settled.errorCode}) — automatic refund scheduled.`,
    });
    await ctx.scheduler.runAfter(
      0,
      internal.stripe.refundStripePaymentIntentInternal,
      {
        paymentIntentId: args.stripePaymentIntentId,
        reason: "requested_by_customer",
        pendingCheckoutId: pending._id,
        kind: "unfulfilled_checkout",
        failureReason: settled.errorCode,
      },
    );
    return {
      ok: false as const,
      errorCode: settled.errorCode,
      refundScheduled: true as const,
    };
  }

  await ctx.db.patch("pendingCheckouts", pending._id, {
    status: "fulfilled",
    ticketCode: settled.ticketCode,
    trackingToken: settled.trackingToken,
    orderId: settled.orderId,
    stripeReceiptUrl: args.stripeReceiptUrl ?? pending.stripeReceiptUrl,
    updatedAtMs: now,
  });

  await insertStripeEventLog(ctx, {
    stripeEventId: args.stripeEventId,
    eventType: args.eventType ?? "payment_intent.succeeded",
    paymentIntentId: args.stripePaymentIntentId,
    flow: "table_checkout",
    ticketCode: settled.ticketCode,
    outcome: settled.alreadyProcessed ? "idempotent_replay" : "settled",
  });

  return {
    ok: true as const,
    alreadyProcessed: settled.alreadyProcessed,
    ticketCode: settled.ticketCode,
    trackingToken: settled.trackingToken,
    orderId: settled.orderId,
  };
}

export async function transitionPendingCheckoutTerminalState(
  ctx: MutationCtx,
  args: {
    readonly stripePaymentIntentId: string;
    readonly nextStatus: "failed" | "canceled";
    readonly failureReason?: string;
    readonly ticketCode?: string;
    readonly stripeEventId?: string;
    readonly eventType: string;
    readonly flow?: string;
  },
) {
  const now = Date.now();
  const pending = await findPendingCheckoutByIntent(ctx, args.stripePaymentIntentId);
  const reason = args.failureReason?.slice(0, 200);

  if (pending) {
    if (args.eventType === "payment_intent.payment_failed") {
      // Declined card leaves the PI open for another card, and late webhooks can arrive
      // after retry: keep "pending" and leave claims to TTL; never clobber authorized/capturing.
      if (pending.status === "pending") {
        await ctx.db.patch("pendingCheckouts", pending._id, { failureReason: reason, updatedAtMs: now });
      }
    } else if (
      (args.nextStatus === "canceled" &&
        (pending.status === "pending" || pending.status === "authorized" || pending.status === "capturing")) ||
      pending.status === "pending"
    ) {
      await releaseCheckoutLineClaims(ctx, pending._id, pending.claimedCartItemIds);
      await ctx.db.patch("pendingCheckouts", pending._id, { status: args.nextStatus, failureReason: reason, updatedAtMs: now });
    }
  }

  if (args.ticketCode?.trim()) {
    const normalizedTicket = normalizeTicketCode(args.ticketCode);
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) => q.eq("ticketCode", normalizedTicket))
      .first();
    if (order && order.pendingStripePaymentIntentId === args.stripePaymentIntentId) {
      await ctx.db.patch("orders", order._id, { pendingStripePaymentIntentId: undefined });
    }
  }

  await insertStripeEventLog(ctx, {
    stripeEventId: args.stripeEventId,
    eventType: args.eventType,
    paymentIntentId: args.stripePaymentIntentId,
    flow: args.flow,
    ticketCode: args.ticketCode,
    outcome: args.nextStatus === "failed" ? "payment_failed" : "payment_canceled",
    errorDetail: args.failureReason,
  });

  return { ok: true as const };
}
