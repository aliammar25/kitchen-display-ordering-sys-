/** Order placement, KDS ticket progression, cashier approval, and cancellation mutations/queries. */
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internal } from "./_generated/api";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { evaluateOrderAccess, sanitizeOrderForClient } from "./lib/orders/orderDb";
import {
  authorizeInvoiceAccess,
  settleExistingOrderFromStripe,
} from "./lib/payments/orderStripeDb";
import {
  handleAdminDeleteOrder,
  handleAdminSetOrderStatus,
} from "./lib/orders/adminOrderMutations";
import {
  handleAdvanceOrderStatus,
  handleRecallLastServedOrder,
  handleRevertServedOrder,
  handleToggleOrderLineChecked,
} from "./lib/orders/kdsOrderMutations";
import {
  cancelOrderAndReconcile,
  markOrderCancellationEmailSent,
  sweepStaleOrdersAndSessions,
} from "./lib/orders/orderLifecycle";
import { priceCartItemsForCheckout } from "./lib/payments/cartPricingDb";
import {
  queryAdminOrdersOverview,
  queryLegacyKdsTickets,
  queryKdsTicketStatus,
  queryCashierOrdersBoard,
  queryGuestOrdersFeed,
  queryOrderByTicketCode,
} from "./lib/orders/orderQueries";
import {
  createPendingCheckoutRecord,
  insertStripeEventLog,
  queryCheckoutReturnStatus,
  recordStripeRefundOutcome,
  settlePendingCheckoutRecord,
  transitionPendingCheckoutTerminalState,
} from "./lib/payments/pendingCheckoutDb";
import {
  handleReleaseCheckoutClaim,
  handleRenewCheckoutClaim,
} from "./lib/payments/cartClaimsDb";
import {
  completeCartCaptureRecord,
  decideCartHoldRecord,
  markCartHoldAuthorizedRecord,
  recordCartCaptureFailureRecord,
} from "./lib/payments/cartHoldDb";
import {
  completeOrderHoldsCaptureRecord,
  decideOrderHoldRecord,
  getOrderHoldsForReconcileRecord,
  recordOrderHoldsCaptureFailureRecord,
} from "./lib/payments/orderHoldDb";
import {
  buildOrderHoldCapturePlan,
  HOLD_RECONCILE_DELAY_MS,
} from "./lib/payments/holdDecision";
import { handlePlaceOrder, placeOrderArgs } from "./lib/orders/placeOrderDb";
import { heldPiasters } from "./lib/orders/splitAdjust";
import {
  hasAnotherCashierOrAdmin,
  requireRole,
  writeAuditLog,
} from "./lib/auth/rbac";
import { normalizeTicketCode } from "./lib/security/validation";
import {
  orderItemInputValidator,
  orderStatusValidator,
  paymentMethodValidator,
  splitShareSnapshotValidator,
  tipPercentValidator,
} from "./validators";
import { grantTablePerkIfPaid } from "./lib/menu/tablePerk";
import { handleRemoveLeftGuestItem, soldOutBlockForOrder } from "./lib/cashier/leftGuestItemsDb";

const kdsFeedStatusValidator = v.union(
  v.literal("new"),
  v.literal("firing"),
  v.literal("ready"),
  v.literal("served"),
);

const KDS_PAGE_MAX_ROWS = 50;
const KDS_PAGE_MAX_BYTES = 1_000_000;

/**
 * Compatibility feed for already-open v1.7.0 kitchen displays during rollout.
 * Keep this bounded endpoint until the old client bundle is no longer served.
 */
export const listActiveKdsTickets = query({
  args: {
    sessionToken: v.string(),
    includeServed: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return queryLegacyKdsTickets(
      ctx,
      args.sessionToken,
      args.includeServed,
    );
  },
});

/**
 * Returns one bounded, reactive page of paid kitchen tickets. The status
 * argument keeps the active rail and recent-served history independently
 * paginated, so neither query scans or returns an unbounded order history.
 */
export const listKdsTicketsPage = query({
  args: {
    sessionToken: v.string(),
    status: kdsFeedStatusValidator,
    hasServeTimestamp: v.optional(v.boolean()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["kitchen", "admin"]);
    const paginationOpts = {
      ...args.paginationOpts,
      numItems: Math.min(
        Math.max(1, Math.floor(args.paginationOpts.numItems)),
        KDS_PAGE_MAX_ROWS,
      ),
      maximumRowsRead: Math.min(
        Math.max(1, args.paginationOpts.maximumRowsRead ?? KDS_PAGE_MAX_ROWS),
        KDS_PAGE_MAX_ROWS,
      ),
      maximumBytesRead: Math.min(
        Math.max(1, args.paginationOpts.maximumBytesRead ?? KDS_PAGE_MAX_BYTES),
        KDS_PAGE_MAX_BYTES,
      ),
    };

    if (args.status === "served") {
      if (args.hasServeTimestamp === undefined) {
        throw new Error("A served-ticket timestamp range is required.");
      }
      const servedQuery = args.hasServeTimestamp
        ? ctx.db
            .query("orders")
            .withIndex("by_payment_status_bumped_at", (q) =>
              q
                .eq("paymentStatus", "paid")
                .eq("status", "served")
                .gt("bumpedAtMs", undefined),
            )
        : ctx.db
            .query("orders")
            .withIndex("by_payment_status_bumped_at", (q) =>
              q
                .eq("paymentStatus", "paid")
                .eq("status", "served")
                .eq("bumpedAtMs", undefined),
            );
      const page = await servedQuery
        .order("desc")
        .paginate(paginationOpts);
      return {
        ...page,
        page: page.page.map(sanitizeOrderForClient),
      };
    }

    if (args.hasServeTimestamp !== undefined) {
      throw new Error("Serve-timestamp filters only apply to served tickets.");
    }
    const page = await ctx.db
      .query("orders")
      .withIndex("by_payment_and_status", (q) =>
        q.eq("paymentStatus", "paid").eq("status", args.status),
      )
      .order("asc")
      .paginate(paginationOpts);
    return {
      ...page,
      page: page.page.map(sanitizeOrderForClient),
    };
  },
});

export const listPendingCashierHolds = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["cashier", "admin"]);
    const holds = await ctx.db
      .query("orders")
      .withIndex("by_payment_and_status", (q) =>
        q.eq("paymentStatus", "unpaid").eq("status", "new"),
      )
      .order("desc")
      .take(40);
    return holds.map(sanitizeOrderForClient);
  },
});

export const getKdsTicketStatus = query({
  args: {
    sessionToken: v.string(),
    ticketCode: v.string(),
  },
  handler: (ctx, args) => queryKdsTicketStatus(ctx, args),
});

export const listCashierOrders = query({
  args: { sessionToken: v.string() },
  handler: (ctx, args) => queryCashierOrdersBoard(ctx, args.sessionToken),
});

export const listAllOrdersAdmin = query({
  args: { sessionToken: v.string() },
  handler: (ctx, args) => queryAdminOrdersOverview(ctx, args.sessionToken),
});

export const listMyOrders = query({
  args: {
    sessionToken: v.optional(v.string()),
    sessionId: v.optional(v.id("tableSessions")),
    dinerToken: v.optional(v.string()),
    trackingTokens: v.optional(
      v.array(
        v.object({
          ticketCode: v.string(),
          trackingToken: v.string(),
        }),
      ),
    ),
    ticketCodes: v.optional(v.array(v.string())),
  },
  handler: (ctx, args) => queryGuestOrdersFeed(ctx, args),
});

export const getOrderByTicketCode = query({
  args: {
    ticketCode: v.string(),
    trackingToken: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
  },
  handler: (ctx, args) => queryOrderByTicketCode(ctx, args),
});

export const getCheckoutReturnStatus = query({
  args: {
    paymentIntentId: v.string(),
    clientSecret: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
  },
  handler: (ctx, args) => queryCheckoutReturnStatus(ctx, args),
});

export const placeOrder = mutation({
  args: placeOrderArgs,
  handler: (ctx, args) => handlePlaceOrder(ctx, args),
});

export const cancelOrder = mutation({
  args: {
    ticketCode: v.string(),
    reason: v.optional(v.string()),
    dinerId: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    trackingToken: v.optional(v.string()),
    sessionId: v.optional(v.id("tableSessions")),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) =>
        q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
      )
      .first();

    if (!order || order.status === "cancelled") {
      return {
        ok: false as const,
        errorEn: "Order not found or already cancelled.",
        errorAr: "الأوردر غير موجود أو اتلغى بالفعل.",
      };
    }

    const access = await evaluateOrderAccess(ctx, order, {
      sessionToken: args.sessionToken,
      dinerToken: args.dinerToken,
      trackingToken: args.trackingToken,
    });

    // Strictly default-deny: requires matching trackingToken, seated dinerToken, owning memberId, or cashier/admin role
    if (!access.isOwner && !access.isCashierOrAdmin) {
      return {
        ok: false as const,
        errorEn: "Only the table or guest who placed this order can cancel it.",
        errorAr: "صاحب الطلب أو الترابيزة فقط هم اللي يقدروا يلغوا الطلب ده.",
      };
    }

    // A tablemate cannot cancel someone else's order; they can take their own dishes out.
    // A signed-in guest's order needs that account (or its tracking link), not just the seat.
    if (
      !access.isCashierOrAdmin &&
      !access.canReadPrivatePaymentDetails &&
      (!access.seatPlacedIt || order.memberId !== undefined)
    ) {
      return {
        ok: false as const,
        errorEn: "Only the guest who placed this order can cancel it.",
        errorAr: "اللي طلب الأوردر ده بس هو اللي يقدر يلغيه.",
      };
    }

    if (order.paymentStatus === "paid") {
      return {
        ok: false as const,
        errorEn:
          "Paid orders already sent to the kitchen cannot be cancelled online. Please speak with our team.",
        errorAr:
          "الطلبات المدفوعة اللي دخلت المطبخ لا يمكن إلغاؤها أونلاين. كلم فريق الصالة.",
      };
    }

    if (order.captureState === "capturing") {
      return { ok: false as const, errorEn: "Cards for this order are being charged right now. Try again in a minute.", errorAr: "الكروت بتاعة الطلب ده بتتخصم دلوقتي. جرب تاني بعد دقيقة." };
    }
    const hasPaidSplitShare = Boolean(
      order.splitShares?.some((share) => share.paid),
    );
    // A guest cannot cancel food friends already paid for; staff can (paid shares are refunded).
    if (hasPaidSplitShare && !access.isCashierOrAdmin) {
      return {
        ok: false as const,
        errorEn:
          "A friend has already paid their share of this order. Pay the rest, or take your own dishes out.",
        errorAr:
          "في حد دفع حصته في الطلب ده. ادفعوا الباقي، أو شيل أطباقك انت بس.",
      };
    }

    const isStaffCancel = Boolean(
      access.isCashierOrAdmin && !access.isOwner && access.member,
    );
    const reasonText =
      args.reason?.trim().slice(0, 160) ||
      (isStaffCancel && access.member
        ? `Cancelled by ${access.member.name}`
        : "Cancelled by guest before payment");
    await cancelOrderAndReconcile(ctx, order, {
      cancellationCode: isStaffCancel ? "staff_void" : "guest_cancelled",
      reason: reasonText,
      actor:
        isStaffCancel && access.member
          ? {
              memberId: access.member.memberId,
              name: access.member.name,
              email: access.member.email,
              role: access.member.role,
            }
          : undefined,
      auditAction: "order.cancel_hold",
      skipEmail: !isStaffCancel,
    });

    return { ok: true as const };
  },
});

export const confirmCashierPayment = mutation({
  args: {
    sessionToken: v.string(),
    ticketCode: v.string(),
    /** What the cashier's screen showed as due (and so collected). */
    expectedDuePiasters: v.number(),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["cashier", "admin"]);
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) =>
        q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
      )
      .first();

    if (
      !order ||
      order.paymentStatus === "paid" ||
      order.status === "cancelled" ||
      order.captureState === "capturing"
    ) {
      return {
        ok: false as const,
        errorCode: "invalid_state" as const,
        errorEn:
          order?.captureState === "capturing"
            ? "A card payment on this order is finalizing right now. Try again in a moment."
            : "Order is already paid, cancelled, or not found.",
        errorAr:
          order?.captureState === "capturing"
            ? "في دفع بالكارت بيتأكد على الأوردر ده دلوقتي. جرب تاني بعد لحظة."
            : "الأوردر مدفوع بالفعل أو ملغي أو غير موجود.",
      };
    }
    const soldOutBlock = await soldOutBlockForOrder(ctx, order);
    if (soldOutBlock) { return soldOutBlock; }
    // A guest paid a share by card, or dishes came out, since the screen showed the amount.
    const duePiasters = Math.max(
      0,
      order.totalPiasters - (order.splitShares ?? []).reduce((sum, s) => sum + heldPiasters(s), 0),
    );
    if (Math.round(args.expectedDuePiasters) !== duePiasters) {
      const egp = (duePiasters / 100).toFixed(2);
      return {
        ok: false as const,
        errorCode: "amount_changed" as const,
        errorEn: `The amount due just changed: it is now ${egp} EGP. Collect that, then confirm again.`,
        errorAr: `المبلغ المطلوب اتغير دلوقتي: بقى ${egp} جنيه. حصّله وأكد تاني.`,
      };
    }

    // C-12: Forbid staff self-confirm whenever another active cashier/admin exists
    const selfConfirmed = Boolean(
      order.memberId && order.memberId === actor.memberId,
    );
    if (selfConfirmed) {
      const otherStaffExists = await hasAnotherCashierOrAdmin(
        ctx,
        actor.memberId,
      );
      if (otherStaffExists) {
        return {
          ok: false as const,
          errorCode: "self_confirm_forbidden" as const,
          errorEn:
            "You cannot confirm cash payment on your own order. Ask another cashier or manager to settle it.",
          errorAr:
            "لا يمكنك تأكيد الدفع النقدي لطلبك الشخصي. اطلب من كاشير آخر أو المدير تأكيده.",
        };
      }
    }

    const now = Date.now();
    const pendingPiId = order.pendingStripePaymentIntentId;
    const hasHeldCardShares = Boolean(
      order.splitShares?.some((s) => s.paid && s.holdStatus === "held"),
    );
    const settledShares = order.splitShares?.map((share) =>
      share.paid
        ? share.holdStatus === "held"
          ? {
              ...share,
              holdStatus: "capturing" as const,
              captureAmountPiasters: Math.min(
                share.authorizedPiasters ?? share.amountPiasters,
                heldPiasters(share),
              ),
            }
          : share
        : {
            ...share,
            paid: true,
            paidByName: actor.name,
            paidChannel: "cashier" as const,
            paidAtMs: now,
          },
    );

    if (hasHeldCardShares && settledShares) {
      const plan = buildOrderHoldCapturePlan(settledShares);
      await ctx.db.patch("orders", order._id, {
        paidChannel: "cashier",
        paidSharePiasters: order.totalPiasters,
        splitShares: settledShares,
        captureState: "capturing",
        captureStartedAtMs: now,
        pendingStripePaymentIntentId: undefined,
        dishRemoval: undefined,
        cashierConfirmedByMemberId: actor.memberId,
        cashierConfirmedByName: actor.name,
      });
      await ctx.scheduler.runAfter(0, internal.stripe.captureOrderHoldsInternal, {
        orderId: order._id,
        ticketCode: order.ticketCode,
        captures: plan.captures,
        cancels: plan.cancels,
      });
      await ctx.scheduler.runAfter(
        HOLD_RECONCILE_DELAY_MS,
        internal.stripe.reconcileOrderHoldsInternal,
        { orderId: order._id },
      );
    } else {
      await ctx.db.patch("orders", order._id, {
        paymentStatus: "paid",
        paidChannel: "cashier",
        paidSharePiasters: order.totalPiasters,
        paidAtMs: now,
        splitShares: settledShares,
        pendingStripePaymentIntentId: undefined,
        payByMs: undefined,
        dishRemoval: undefined,
        cashierConfirmedByMemberId: actor.memberId,
        cashierConfirmedByName: actor.name,
      });
      await grantTablePerkIfPaid(ctx, order._id);
    }

    // C-4: Cancel any open in-flight Stripe PaymentIntent to prevent double collection
    if (pendingPiId) {
      await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, { paymentIntentId: pendingPiId, ticketCode: order.ticketCode });
    }

    const matchingGuestName =
      !order.memberId &&
      order.guestName.trim().toLowerCase() === actor.name.trim().toLowerCase();

    await writeAuditLog(ctx, {
      actor,
      action: selfConfirmed
        ? "cashier.confirm_self_order"
        : "cashier.confirm_payment",
      targetType: "order",
      targetId: order.ticketCode,
      summary: `Confirmed cashier payment for #${order.ticketCode} (${(order.totalPiasters / 100).toFixed(0)} EGP, Table ${order.tableNumber})${selfConfirmed ? " [soloStaffSelfConfirmed]" : matchingGuestName ? " [matchingGuestName]" : ""}`,
    });

    return { ok: true as const };
  },
});

export const removeLeftGuestItem = mutation({
  args: {
    sessionToken: v.string(),
    ticketCode: v.string(),
    itemIndex: v.number(),
    expectedDishId: v.string(),
    expectedOwnerDinerId: v.string(),
    expectedQuantity: v.optional(v.number()),
    expectedLineTotalPiasters: v.optional(v.number()),
    expectedItemCount: v.optional(v.number()),
  },
  handler: (ctx, args) => handleRemoveLeftGuestItem(ctx, args),
});

// KDS ticket progression (advance / recall / line check-off) handlers live in
// `convex/lib/orders/kdsOrderMutations.ts`; the public mutations stay here so the
// API surface (`orders:advanceOrderStatus`, ...) is unchanged.
export const advanceOrderStatus = mutation({
  args: {
    sessionToken: v.string(),
    ticketCode: v.string(),
    nextStatus: orderStatusValidator,
  },
  handler: async (ctx, args) =>
    handleAdvanceOrderStatus(ctx, {
      sessionToken: args.sessionToken,
      ticketCode: args.ticketCode,
      nextStatus: args.nextStatus,
    }),
});

export const recallLastServedOrder = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) =>
    handleRecallLastServedOrder(ctx, { sessionToken: args.sessionToken }),
});

export const revertServedOrder = mutation({
  args: { sessionToken: v.string(), ticketCode: v.string() },
  handler: async (ctx, args) =>
    handleRevertServedOrder(ctx, {
      sessionToken: args.sessionToken,
      ticketCode: args.ticketCode,
    }),
});

export const toggleOrderLineChecked = mutation({
  args: {
    sessionToken: v.string(),
    ticketCode: v.string(),
    lineIndex: v.number(),
  },
  handler: async (ctx, args) =>
    handleToggleOrderLineChecked(ctx, {
      sessionToken: args.sessionToken,
      ticketCode: args.ticketCode,
      lineIndex: args.lineIndex,
    }),
});

export const adminSetOrderStatus = mutation({
  args: {
    sessionToken: v.string(),
    ticketCode: v.string(),
    nextStatus: orderStatusValidator,
    reason: v.optional(v.string()),
  },
  handler: (ctx, args) => handleAdminSetOrderStatus(ctx, args),
});

export const adminDeleteOrder = mutation({
  args: {
    sessionToken: v.string(),
    ticketCode: v.string(),
  },
  handler: (ctx, args) => handleAdminDeleteOrder(ctx, args),
});

// ============================================================================
// INTERNAL HELPERS FOR STRIPE PAYMENTS, RECONCILIATION, INVOICING & WEBHOOKS
// ============================================================================

export const getSoldOutDishIdsInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const menuRows = await ctx.db.query("menuItems").take(250);
    return menuRows
      .filter((item) => item.soldOut || item.isArchived)
      .map((item) => item.dishId);
  },
});

export const priceCartItemsInternal = internalQuery({
  args: {
    items: v.array(orderItemInputValidator),
    tipPercent: tipPercentValidator,
    tipPiasters: v.optional(v.number()),
    paymentMethod: paymentMethodValidator,
    splitDinerIds: v.optional(v.array(v.string())),
    sessionId: v.optional(v.id("tableSessions")),
    tableNumber: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    dinerId: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    targetDinerId: v.optional(v.string()),
  },
  handler: (ctx, args) => priceCartItemsForCheckout(ctx, args),
});

export const getOrderByTicketCodeInternal = internalQuery({
  args: { ticketCode: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) =>
        q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
      )
      .first();
  },
});

export const authorizeInvoiceAccessInternal = internalQuery({
  args: {
    ticketCode: v.string(),
    sessionToken: v.optional(v.string()),
    dinerId: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    trackingToken: v.optional(v.string()),
    sessionId: v.optional(v.id("tableSessions")),
  },
  handler: (ctx, args) => authorizeInvoiceAccess(ctx, args),
});

export const createPendingCheckoutInternal = internalMutation({
  args: {
    stripePaymentIntentId: v.string(),
    clientSecretHash: v.optional(v.string()),
    tableNumber: v.string(),
    sessionId: v.optional(v.id("tableSessions")),
    sessionToken: v.optional(v.string()),
    dinerId: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    targetDinerId: v.optional(v.string()),
    guestName: v.string(),
    allergyAlert: v.optional(v.string()),
    paymentMethod: paymentMethodValidator,
    tipPercent: tipPercentValidator,
    subtotalPiasters: v.optional(v.number()),
    servicePiasters: v.optional(v.number()),
    vatPiasters: v.optional(v.number()),
    tipPiasters: v.number(),
    expectedChargePiasters: v.number(),
    totalPiasters: v.number(),
    splitSharesSnapshot: v.optional(v.array(splitShareSnapshotValidator)),
    splitDinerIds: v.optional(v.array(v.string())),
    items: v.array(orderItemInputValidator),
  },
  handler: (ctx, args) => createPendingCheckoutRecord(ctx, args),
});

export const settlePendingCheckoutInternal = internalMutation({
  args: {
    stripePaymentIntentId: v.string(),
    paidSharePiasters: v.number(),
    stripeReceiptUrl: v.optional(v.string()),
    stripeEventId: v.optional(v.string()),
    eventType: v.optional(v.string()),
  },
  handler: (ctx, args) => settlePendingCheckoutRecord(ctx, args),
});

export const transitionPendingCheckoutInternal = internalMutation({
  args: {
    stripePaymentIntentId: v.string(),
    nextStatus: v.union(v.literal("failed"), v.literal("canceled")),
    failureReason: v.optional(v.string()),
    ticketCode: v.optional(v.string()),
    stripeEventId: v.optional(v.string()),
    eventType: v.string(),
    flow: v.optional(v.string()),
  },
  handler: (ctx, args) => transitionPendingCheckoutTerminalState(ctx, args),
});

export const recordStripeRefundResultInternal = internalMutation({
  args: {
    paymentIntentId: v.string(),
    pendingCheckoutId: v.optional(v.id("pendingCheckouts")),
    ticketCode: v.optional(v.string()),
    ok: v.boolean(),
    refundId: v.optional(v.string()),
    refundStatus: v.optional(v.string()),
    errorDetail: v.optional(v.string()),
    kind: v.union(
      v.literal("unfulfilled_checkout"),
      v.literal("double_collection"),
      v.literal("order_cancelled"),
    ),
  },
  handler: (ctx, args) => recordStripeRefundOutcome(ctx, args),
});

export const recordStripeEventInternal = internalMutation({
  args: {
    stripeEventId: v.optional(v.string()),
    eventType: v.string(),
    paymentIntentId: v.optional(v.string()),
    flow: v.optional(v.string()),
    ticketCode: v.optional(v.string()),
    outcome: v.string(),
    errorDetail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await insertStripeEventLog(ctx, args);
    return { ok: true as const };
  },
});

export const attachPendingPaymentIntentInternal = internalMutation({
  args: { ticketCode: v.string(), paymentIntentId: v.string(), expectedOrderTotalPiasters: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) => q.eq("ticketCode", normalizeTicketCode(args.ticketCode)))
      .first();
    if (
      !order ||
      order.paymentStatus === "paid" ||
      order.status === "cancelled" ||
      order.captureState === "capturing" ||
      (args.expectedOrderTotalPiasters !== undefined && Math.round(args.expectedOrderTotalPiasters) !== order.totalPiasters)
    ) {
      return { ok: false as const, busy: order?.captureState === "capturing" };
    }
    await ctx.db.patch("orders", order._id, { pendingStripePaymentIntentId: args.paymentIntentId });
    return { ok: true as const };
  },
});

export const markOrderPaidFromStripeInternal = internalMutation({
  args: {
    ticketCode: v.string(),
    stripePaymentIntentId: v.string(),
    stripeReceiptUrl: v.optional(v.string()),
    tipPercent: tipPercentValidator,
    tipPiasters: v.optional(v.number()),
    paidSharePiasters: v.number(),
    splitShareDinerIds: v.optional(v.array(v.string())),
    payerName: v.optional(v.string()),
    stripeEventId: v.optional(v.string()),
  },
  handler: (ctx, args) => settleExistingOrderFromStripe(ctx, args),
});

export const attachStripeInvoiceInternal = internalMutation({
  args: {
    ticketCode: v.string(),
    stripeInvoiceId: v.string(),
    stripeInvoiceUrl: v.string(),
    stripeInvoicePdfUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) =>
        q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
      )
      .first();
    if (!order) {
      return { ok: false as const };
    }
    await ctx.db.patch("orders", order._id, {
      stripeInvoiceId: args.stripeInvoiceId,
      stripeInvoiceUrl: args.stripeInvoiceUrl,
      stripeInvoicePdfUrl: args.stripeInvoicePdfUrl,
    });
    return { ok: true as const };
  },
});

export const sweepStaleOrdersAndSessionsInternal = internalMutation({
  args: {},
  handler: (ctx) => sweepStaleOrdersAndSessions(ctx, Date.now()),
});

export const markCancellationEmailSentInternal = internalMutation({
  args: { orderId: v.id("orders") },
  handler: (ctx, args) => markOrderCancellationEmailSent(ctx, args.orderId),
});

export const renewCheckoutClaim = mutation({
  args: {
    paymentIntentId: v.string(),
    sessionToken: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
  },
  handler: (ctx, args) => handleRenewCheckoutClaim(ctx, args),
});

export const releaseCheckoutClaim = mutation({
  args: {
    paymentIntentId: v.string(),
    sessionToken: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
  },
  handler: (ctx, args) => handleReleaseCheckoutClaim(ctx, args),
});

export const markCartHoldAuthorizedInternal = internalMutation({
  args: {
    stripePaymentIntentId: v.string(),
    authorizedAmountPiasters: v.number(),
    stripeEventId: v.optional(v.string()),
  },
  handler: (ctx, args) => markCartHoldAuthorizedRecord(ctx, args),
});

export const decideCartHoldInternal = internalMutation({
  args: {
    stripePaymentIntentId: v.string(),
    authorizedAmountPiasters: v.number(),
    allowStaleCaptureTakeover: v.optional(v.boolean()),
    eventType: v.optional(v.string()),
  },
  handler: (ctx, args) => decideCartHoldRecord(ctx, args),
});

export const completeCartCaptureInternal = internalMutation({
  args: {
    stripePaymentIntentId: v.string(),
    capturedPiasters: v.number(),
    stripeReceiptUrl: v.optional(v.string()),
    stripeEventId: v.optional(v.string()),
    eventType: v.optional(v.string()),
  },
  handler: (ctx, args) => completeCartCaptureRecord(ctx, args),
});

export const recordCartCaptureFailureInternal = internalMutation({
  args: {
    stripePaymentIntentId: v.string(),
    detail: v.string(),
  },
  handler: (ctx, args) => recordCartCaptureFailureRecord(ctx, args),
});

export const decideOrderHoldInternal = internalMutation({
  args: {
    ticketCode: v.string(),
    stripePaymentIntentId: v.string(),
    authorizedAmountPiasters: v.number(),
    tipPercent: tipPercentValidator,
    tipPiasters: v.optional(v.number()),
    splitShareDinerIds: v.optional(v.array(v.string())),
    payerName: v.optional(v.string()),
    eventType: v.optional(v.string()),
  },
  handler: (ctx, args) => decideOrderHoldRecord(ctx, args),
});

export const completeOrderHoldsCaptureInternal = internalMutation({
  args: {
    orderId: v.id("orders"),
    capturedIntents: v.array(
      v.object({
        paymentIntentId: v.string(),
        amountPiasters: v.number(),
        receiptUrl: v.optional(v.string()),
      }),
    ),
    canceledIntentIds: v.array(v.string()),
  },
  handler: (ctx, args) => completeOrderHoldsCaptureRecord(ctx, args),
});

export const recordOrderHoldsCaptureFailureInternal = internalMutation({
  args: {
    orderId: v.id("orders"),
    failedPaymentIntentId: v.string(),
    alreadyCapturedPiIds: v.array(v.string()),
    uncapturedPiIds: v.array(v.string()),
    detail: v.string(),
  },
  handler: (ctx, args) => recordOrderHoldsCaptureFailureRecord(ctx, args),
});

export const getOrderHoldsForReconcileInternal = internalMutation({
  args: { orderId: v.id("orders") },
  handler: (ctx, args) => getOrderHoldsForReconcileRecord(ctx, args),
});
