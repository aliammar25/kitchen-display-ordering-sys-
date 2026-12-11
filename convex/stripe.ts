"use node";
/** Node.js Convex actions for server-priced Stripe PaymentIntents, webhook settlement, and invoices. */

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { sha256Hex } from "./lib/security/crypto";
import { computeServerCheckBreakdown } from "./lib/orders/orderState";
import {
  cancelPaymentIntentWithRetry,
  refundIntentPortion,
  refundWholeIntent,
} from "./lib/payments/stripeRefunds";
import {
  issuePaidStripeInvoice,
  type StripeInvoiceResult,
} from "./lib/payments/stripeInvoiceHelper";
import {
  finalizeAuthorizedStripeHold,
  finalizeConfirmedStripeIntent,
  handleNonSucceededStripeIntent,
  type FinalizeStripeResult,
} from "./lib/payments/stripeHelpers";
import {
  executeOrderHoldsCaptureAction,
  reconcileOrderHoldsAction,
  reconcilePaymentHoldAction,
} from "./lib/payments/holdActions";
import {
  cancelOrphanedIntent,
  getStripeClient,
  MIN_STRIPE_EGP_PIASTERS,
  type PaymentIntentResult,
} from "./lib/payments/stripeClient";
import { getVenueConfig } from "./lib/core/venueConfig";
import {
  orderItemInputValidator,
  paymentMethodValidator,
  tipPercentValidator,
} from "./validators";
import { pendingCheckoutRejection } from "./lib/payments/checkoutRejection";

/**
 * Creates a Stripe PaymentIntent for a table cart checkout and pre-persists a
 * `pendingCheckouts` draft BEFORE returning `clientSecret` so webhooks and
 * `/checkout/return` can always reconcile 3DS/closed-tab captures server-side.
 */
export const createCartPaymentIntent = action({
  args: {
    tableNumber: v.string(),
    guestName: v.string(),
    guestEmail: v.optional(v.string()),
    splitMode: paymentMethodValidator,
    splitDinerIds: v.optional(v.array(v.string())),
    tipPercent: tipPercentValidator,
    tipPiasters: v.optional(v.number()),
    sessionId: v.optional(v.id("tableSessions")),
    sessionToken: v.optional(v.string()),
    dinerId: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    targetDinerId: v.optional(v.string()),
    allergyAlert: v.optional(v.string()),
    amountPiasters: v.optional(v.number()),
    dishIds: v.array(v.string()),
    items: v.array(orderItemInputValidator),
  },
  handler: async (ctx, args): Promise<PaymentIntentResult> => {
    if (args.items.length === 0 || args.dishIds.length === 0) {
      return { ok: false, errorEn: "Your bag is empty. Add a dish before paying.", errorAr: "السلة فاضية. أضف طبق الأول قبل الدفع." };
    }

    const soldOutIds: ReadonlyArray<string> = await ctx.runQuery(internal.orders.getSoldOutDishIdsInternal, {});
    const soldOutSet = new Set(soldOutIds);
    const checkDishIds = [...new Set([...args.dishIds, ...args.items.map((item) => item.dishId)])];
    const unavailable = checkDishIds.filter((id) => soldOutSet.has(id));
    if (unavailable.length > 0) {
      return {
        ok: false,
        unavailableDishIds: unavailable,
        errorEn: "One or more dishes in your bag just sold out. Remove them from your bag to continue.",
        errorAr: "في طبق أو أكتر في السلة خلص حالا من المطبخ. احذفه من السلة عشان تكمل الدفع.",
      };
    }

    const priced = await ctx.runQuery(internal.orders.priceCartItemsInternal, {
      items: args.items,
      tipPercent: args.tipPercent,
      tipPiasters: args.tipPiasters,
      paymentMethod: args.splitMode,
      splitDinerIds: args.splitDinerIds,
      sessionId: args.sessionId,
      tableNumber: args.tableNumber,
      sessionToken: args.sessionToken,
      dinerId: args.dinerId,
      dinerToken: args.dinerToken,
      targetDinerId: args.targetDinerId,
    });
    if (!priced.ok || !Number.isFinite(priced.expectedChargePiasters)) {
      if (
        !priced.ok &&
        (priced.reason === "lines_claimed" ||
          priced.reason === "removal_pending" ||
          priced.reason === "split_people_changed" ||
          priced.reason === "cart_changed" ||
          priced.reason === "not_seated")
      ) {
        return { ok: false, ...pendingCheckoutRejection(priced.reason) };
      }
      return {
        ok: false,
        unavailableDishIds: priced.ok ? undefined : priced.unavailableDishIds,
        errorEn:
          "One or more items in your bag are unavailable or outdated. Please refresh your menu.",
        errorAr:
          "في صنف أو أكتر في السلة غير متاح حاليا. حدّث المنيو وجرب تاني.",
      };
    }

    const safeAmount = Math.round(priced.expectedChargePiasters);
    if (
      !Number.isFinite(safeAmount) ||
      safeAmount < MIN_STRIPE_EGP_PIASTERS ||
      safeAmount > 10_000_000
    ) {
      return {
        ok: false,
        errorEn:
          safeAmount > 10_000_000
            ? "Amount exceeds online single-check limit. Please settle at the cashier."
            : "Minimum online card payment is 30 EGP. Add another item or pay at the cashier.",
        errorAr:
          safeAmount > 10_000_000
            ? "المبلغ يتجاوز حد الدفع الأونلاين للطلب الواحد. برجاء الدفع عند الكاشير."
            : "الحد الأدنى للدفع أونلاين بالكارت هو 30 ج.م. أضف صنف تاني أو اختار الدفع عند الكاشير.",
      };
    }

    try {
      const venue = getVenueConfig();
      const stripe = getStripeClient();
      const paymentIntent = await stripe.paymentIntents.create({
        amount: safeAmount,
        currency: venue.currency,
        capture_method: "manual",
        automatic_payment_methods: { enabled: true },
        receipt_email: args.guestEmail?.trim() || undefined,
        description: `${venue.brandNameEn} · Table ${args.tableNumber} (${args.splitMode})`,
        metadata: {
          venue: venue.venueId,
          tableNumber: args.tableNumber,
          guestName: args.guestName.trim() || "Guest",
          splitMode: args.splitMode,
          tipPercent: String(args.tipPercent),
          tipPiasters: String(priced.tipPiasters),
          flow: "table_checkout",
        },
      });

      if (!paymentIntent.client_secret) {
        return {
          ok: false,
          errorEn: "Could not initialize Stripe checkout session.",
          errorAr: "حصلت مشكلة في تهيئة بوابة الدفع. جرب تاني.",
        };
      }

      // Persist authoritative server-priced pending draft BEFORE returning clientSecret
      const clientSecretHash = await sha256Hex(paymentIntent.client_secret);
      try {
        const created = await ctx.runMutation(
          internal.orders.createPendingCheckoutInternal,
          {
            stripePaymentIntentId: paymentIntent.id,
            clientSecretHash,
            tableNumber: args.tableNumber,
            sessionId: args.sessionId,
            sessionToken: args.sessionToken,
            dinerId: args.dinerId,
            dinerToken: args.dinerToken,
            targetDinerId: args.targetDinerId,
            guestName: args.guestName,
            allergyAlert: args.allergyAlert,
            paymentMethod: args.splitMode,
            tipPercent: args.tipPercent,
            subtotalPiasters: priced.subtotalPiasters,
            servicePiasters: priced.servicePiasters,
            vatPiasters: priced.vatPiasters,
            tipPiasters: priced.tipPiasters,
            expectedChargePiasters: safeAmount,
            totalPiasters: priced.totalPiasters,
            splitSharesSnapshot: priced.splitSharesSnapshot,
            splitDinerIds: priced.splitDinerIds ?? args.splitDinerIds,
            items: priced.pricedItems,
          },
        );
        if (!created.ok) {
          await cancelOrphanedIntent(stripe, paymentIntent.id, "seat check");
          return { ok: false, ...pendingCheckoutRejection(created.reason) };
        }
      } catch (persistError) {
        await cancelOrphanedIntent(stripe, paymentIntent.id, "pendingCheckout");
        throw persistError;
      }

      return {
        ok: true,
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
        amountPiasters: safeAmount,
      };
    } catch (error) {
      console.error(error);
      return {
        ok: false,
        errorEn:
          "Could not reach the payment gateway right now. Try again or pay at the cashier.",
        errorAr: "تعذر الاتصال ببوابة الدفع حاليا. جرب تاني أو ادفع عند الكاشير.",
      };
    }
  },
});

/**
 * Creates a Stripe PaymentIntent to settle an existing unpaid Cashier Hold online,
 * storing `pendingStripePaymentIntentId` on the order so counter confirmation
 * cancels any in-flight online PI (C-4).
 */
export const createOrderPaymentIntent = action({
  args: {
    ticketCode: v.string(),
    tipPercent: tipPercentValidator,
    tipPiasters: v.optional(v.number()),
    amountPiasters: v.number(),
    guestEmail: v.optional(v.string()),
    splitShareDinerIds: v.optional(v.array(v.string())),
    payerName: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    trackingToken: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<PaymentIntentResult> => {
    // A ticket code alone is not proof of access: require the same
    // owner/seated-diner/staff authorization as invoice generation.
    const authz = await ctx.runQuery(
      internal.orders.authorizeInvoiceAccessInternal,
      {
        ticketCode: args.ticketCode,
        sessionToken: args.sessionToken,
        dinerToken: args.dinerToken,
        trackingToken: args.trackingToken,
      },
    );

    if (authz.status === "not_found") {
      return {
        ok: false,
        errorEn: "Order not found.",
        errorAr: "الأوردر غير موجود.",
      };
    }

    if (authz.status === "forbidden") {
      return {
        ok: false,
        errorEn:
          "Only the order owner, a seated diner, or staff can pay for this order online.",
        errorAr:
          "صاحب الطلب أو حد قاعد على الترابيزة أو الطاقم بس يقدر يدفع الأوردر ده أونلاين.",
      };
    }

    const order = authz.order;

    if (order.status === "cancelled") {
      return {
        ok: false,
        errorEn: "This order was cancelled and cannot be paid.",
        errorAr: "تم إلغاء هذا الأوردر ولا يمكن دفعه.",
      };
    }

    if (order.paymentStatus === "paid") {
      return {
        ok: false,
        errorEn: "This order has already been paid.",
        errorAr: "الأوردر ده مدفوع بالفعل.",
      };
    }

    const soldOutIds: ReadonlyArray<string> = await ctx.runQuery(
      internal.orders.getSoldOutDishIdsInternal,
      {},
    );
    const soldOutSet = new Set(soldOutIds);
    const unavailable = order.items
      .map((item) => item.dishId)
      .filter((id) => soldOutSet.has(id));
    if (unavailable.length > 0) {
      return {
        ok: false,
        unavailableDishIds: unavailable,
        errorEn:
          "A dish on this held order just sold out. Please speak with the cashier.",
        errorAr:
          "في طبق في الأوردر المعلق خلص من المطبخ. راجع الكاشير لتعديل الطلب.",
      };
    }

    let authoritativeAmount: number;
    let resolvedTipPiasters = 0;
    let effectiveSplitIds: Array<string> | undefined;
    if (order.splitShares && order.splitShares.length > 0) {
      const unpaidShares = order.splitShares.filter((s) => !s.paid);
      const requestedSet =
        args.splitShareDinerIds && args.splitShareDinerIds.length > 0
          ? new Set(args.splitShareDinerIds)
          : null;
      const targetShares = requestedSet
        ? unpaidShares.filter((s) => requestedSet.has(s.dinerId))
        : unpaidShares;
      if (targetShares.length === 0) {
        return {
          ok: false,
          errorEn: "Selected share has already been settled.",
          errorAr: "الحصة المختارة تم دفعها بالفعل.",
        };
      }
      effectiveSplitIds = targetShares.map((s) => s.dinerId);
      authoritativeAmount = targetShares.reduce(
        (sum, s) => sum + s.amountPiasters,
        0,
      );
    } else {
      const menuTotal = order.items.reduce(
        (sum, item) => sum + item.lineTotalPiasters,
        0,
      );
      const breakdown = computeServerCheckBreakdown(
        menuTotal,
        args.tipPercent,
        args.tipPiasters,
      );
      resolvedTipPiasters = breakdown.tipPiasters;
      authoritativeAmount = breakdown.totalPiasters;
    }

    const safeAmount = Math.round(authoritativeAmount);
    if (
      !Number.isFinite(safeAmount) ||
      safeAmount < MIN_STRIPE_EGP_PIASTERS ||
      safeAmount > 10_000_000
    ) {
      return {
        ok: false,
        errorEn:
          safeAmount > 10_000_000
            ? "Amount exceeds online limit. Please settle at the cashier."
            : "Minimum online payment is 30 EGP.",
        errorAr:
          safeAmount > 10_000_000
            ? "المبلغ يتجاوز حد الدفع الأونلاين. برجاء الدفع عند الكاشير."
            : "الحد الأدنى للدفع أونلاين هو 30 ج.م.",
      };
    }

    try {
      const venue = getVenueConfig();
      const stripe = getStripeClient();
      const paymentIntent = await stripe.paymentIntents.create({
        amount: safeAmount,
        currency: venue.currency,
        capture_method: "manual",
        automatic_payment_methods: { enabled: true },
        receipt_email: args.guestEmail?.trim() || undefined,
        description: `${venue.brandNameEn} · Order #${order.ticketCode} (Table ${order.tableNumber})`,
        metadata: {
          venue: venue.venueId,
          ticketCode: order.ticketCode,
          tableNumber: order.tableNumber,
          tipPercent: String(args.tipPercent),
          tipPiasters: String(resolvedTipPiasters),
          flow: "cashier_hold_upgrade",
          splitShareDinerIds:
            effectiveSplitIds && effectiveSplitIds.length > 0
              ? effectiveSplitIds.join(",")
              : null,
          payerName: args.payerName?.trim()
            ? args.payerName.trim().slice(0, 60)
            : null,
        },
      });
      if (!paymentIntent.client_secret) {
        return {
          ok: false,
          errorEn: "Could not initialize Stripe checkout.",
          errorAr: "حصلت مشكلة في تهيئة بوابة الدفع.",
        };
      }

      const attached = await ctx.runMutation(
        internal.orders.attachPendingPaymentIntentInternal,
        {
          ticketCode: order.ticketCode,
          paymentIntentId: paymentIntent.id,
          expectedOrderTotalPiasters: order.totalPiasters,
        },
      );
      if (!attached.ok) {
        await cancelOrphanedIntent(stripe, paymentIntent.id, "attach failed");
        // A tablemate's card is being charged right now: nothing changed, a retry in a moment works.
        return attached.busy
          ? {
              ok: false,
              errorEn: "A tablemate's payment is going through right now. Try again in a few seconds.",
              errorAr: "في دفع لحد على الترابيزة بيتم دلوقتي. جرب تاني كمان شوية.",
            }
          : {
              ok: false,
              errorEn: "This order just changed, was settled, or was cancelled. Please refresh your tracker.",
              errorAr: "الطلب ده اتغير أو اتدفع أو اتلغى للتو. حدّث صفحة المتابعة من فضلك.",
            };
      }

      return {
        ok: true,
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
        amountPiasters: safeAmount,
      };
    } catch (error) {
      console.error(error);
      return {
        ok: false,
        errorEn: "Could not reach the payment gateway right now.",
        errorAr: "تعذر الاتصال ببوابة الدفع حاليا.",
      };
    }
  },
});

/**
 * Verifies the PaymentIntent directly with Stripe's API, then settles
 * idempotently via `pendingCheckouts` or `cashier_hold_upgrade`.
 */
export const finalizeStripePayment = action({
  args: {
    paymentIntentId: v.string(),
    clientSecret: v.optional(v.string()),
    redirectStatus: v.optional(v.string()),
    existingTicketCode: v.optional(v.string()),
    newTicketCode: v.optional(v.string()),
    sessionId: v.optional(v.id("tableSessions")),
    sessionToken: v.optional(v.string()),
    dinerId: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    targetDinerId: v.optional(v.string()),
    splitShareDinerIds: v.optional(v.array(v.string())),
    payerName: v.optional(v.string()),
    tableNumber: v.optional(v.string()),
    guestName: v.optional(v.string()),
    allergyAlert: v.optional(v.string()),
    tipPercent: v.optional(tipPercentValidator),
    tipPiasters: v.optional(v.number()),
    paymentMethod: v.optional(paymentMethodValidator),
    items: v.optional(v.array(orderItemInputValidator)),
  },
  handler: async (ctx, args): Promise<FinalizeStripeResult> => {
    try {
      const stripe = getStripeClient();
      const pi = await stripe.paymentIntents.retrieve(args.paymentIntentId, {
        expand: ["latest_charge"],
      });

      if (pi.status === "requires_capture") {
        return await finalizeAuthorizedStripeHold(ctx, stripe, pi, args);
      }

      if (pi.status !== "succeeded") {
        return await handleNonSucceededStripeIntent(
          ctx,
          pi,
          args.redirectStatus,
        );
      }

      return await finalizeConfirmedStripeIntent(ctx, pi, args);
    } catch (error) {
      console.error(error);
      return {
        ok: false,
        errorEn:
          "Could not verify your payment. If you were charged, check your order tracker.",
        errorAr: "تعذر التحقق من الدفع. لو تم خصم المبلغ راجع شاشة متابعة الطلب.",
      };
    }
  },
});

/**
 * Cancels an uncaptured PaymentIntent hold (with backoff retries on transient
 * errors). Never retries already-canceled or already-succeeded intents.
 */
export const cancelPaymentIntentInternal = internalAction({
  args: {
    paymentIntentId: v.string(),
    ticketCode: v.optional(v.string()),
    attempt: v.optional(v.number()),
  },
  handler: (ctx, args) => cancelPaymentIntentWithRetry(ctx, args),
});

/**
 * Automatically refunds a captured PaymentIntent when post-capture settlement fails
 * (e.g. dish sold out mid-checkout — C-6) or when a late duplicate card charge lands
 * on an already-paid order (C-4). Uses an idempotency key per PaymentIntent.
 */
export const refundStripePaymentIntentInternal = internalAction({
  args: {
    paymentIntentId: v.string(),
    reason: v.union(v.literal("duplicate"), v.literal("requested_by_customer")),
    pendingCheckoutId: v.optional(v.id("pendingCheckouts")),
    ticketCode: v.optional(v.string()),
    kind: v.union(
      v.literal("unfulfilled_checkout"),
      v.literal("double_collection"),
      v.literal("order_cancelled"),
    ),
    failureReason: v.optional(v.string()),
    attempt: v.optional(v.number()),
  },
  handler: (ctx, args) => refundWholeIntent(ctx, args),
});

/** Gives back part of a split share after dishes came out of the order. */
export const refundSharePortionInternal = internalAction({
  args: {
    paymentIntentId: v.string(),
    amountPiasters: v.number(),
    ticketCode: v.string(),
    refundKey: v.string(),
    attempt: v.optional(v.number()),
  },
  handler: (ctx, args) => refundIntentPortion(ctx, args),
});

/** Settles an authorized hold triggered by Stripe's webhook (2s after auth). */
export const settleAuthorizedHoldInternal = internalAction({
  args: { paymentIntentId: v.string(), flow: v.optional(v.string()) },
  handler: (ctx, args) =>
    reconcilePaymentHoldAction(ctx, { paymentIntentId: args.paymentIntentId, allowStaleCaptureTakeover: false }),
});

/** 15-second safety reconcile for an authorized or stuck-capturing PaymentIntent. */
export const reconcilePaymentHoldInternal = internalAction({
  args: { paymentIntentId: v.string() },
  handler: (ctx, args) =>
    reconcilePaymentHoldAction(ctx, { paymentIntentId: args.paymentIntentId, allowStaleCaptureTakeover: true }),
});

/** Captures all held PaymentIntents on a split order once 100% is covered. */
export const captureOrderHoldsInternal = internalAction({
  args: {
    orderId: v.id("orders"),
    ticketCode: v.string(),
    captures: v.array(v.object({
      paymentIntentId: v.string(),
      amountToCapturePiasters: v.number(),
      authorizedPiasters: v.number(),
      isPartial: v.boolean(),
    })),
    cancels: v.array(v.string()),
  },
  handler: (ctx, args) => executeOrderHoldsCaptureAction(ctx, getStripeClient(), args),
});

/** 15-second safety reconcile for an order stuck in `captureState: "capturing"`. */
export const reconcileOrderHoldsInternal = internalAction({
  args: { orderId: v.id("orders") },
  handler: (ctx, args) => reconcileOrderHoldsAction(ctx, args.orderId),
});

export const generateStripeInvoice = action({
  args: {
    ticketCode: v.string(),
    customerEmail: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    dinerId: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    trackingToken: v.optional(v.string()),
    sessionId: v.optional(v.id("tableSessions")),
  },
  handler: async (ctx, args): Promise<StripeInvoiceResult> => {
    const authz = await ctx.runQuery(
      internal.orders.authorizeInvoiceAccessInternal,
      {
        ticketCode: args.ticketCode,
        sessionToken: args.sessionToken,
        dinerId: args.dinerId,
        dinerToken: args.dinerToken,
        trackingToken: args.trackingToken,
        sessionId: args.sessionId,
      },
    );

    if (authz.status === "not_found") {
      return {
        ok: false,
        errorEn: "Order not found.",
        errorAr: "الأوردر غير موجود.",
      };
    }

    if (authz.status === "forbidden" || !authz.isPlacer) {
      return {
        ok: false,
        errorEn:
          "Only the person who placed this order, or staff, can get its invoice.",
        errorAr:
          "اللي طلب الأوردر ده أو الطاقم بس يقدروا يطلعوا الفاتورة بتاعته.",
      };
    }

    if (authz.order.paymentStatus !== "paid") {
      return {
        ok: false,
        errorEn: "Invoices are generated once payment is confirmed.",
        errorAr: "الفاتورة الضريبية بتصدر فور تأكيد الدفع.",
      };
    }
    try {
      return await issuePaidStripeInvoice(ctx, getStripeClient(), authz.order, args.customerEmail);
    } catch (error) {
      console.error(error);
      return {
        ok: false,
        errorEn:
          "Could not issue your Stripe invoice right now. Please try again in a moment.",
        errorAr: "تعذر إصدار فاتورة Stripe حاليا. جرب تاني بعد لحظة.",
      };
    }
  },
});
