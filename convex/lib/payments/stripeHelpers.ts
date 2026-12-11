/** Stripe API client helpers, webhook HMAC verification, and metadata builders. */
import type Stripe from "stripe";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import type { ActionCtx } from "../../_generated/server";
import type { orderItemInputValidator } from "../../validators";
import { constantTimeEqual } from "../security/crypto";
import { computeServerCheckBreakdown } from "../orders/orderState";
import { getVenueConfig } from "../core/venueConfig";
import { settleCartHoldAction, settleOrderHoldAction } from "./holdActions";

export interface FinalizeStripeResult {
  readonly ok: boolean;
  readonly ticketCode?: string;
  readonly trackingToken?: string;
  readonly stripeReceiptUrl?: string;
  readonly refunded?: boolean;
  readonly holdReleased?: boolean;
  readonly splitHeld?: boolean;
  readonly capturing?: boolean;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export interface FinalizeConfirmedArgs {
  readonly clientSecret?: string;
  readonly existingTicketCode?: string;
  readonly newTicketCode?: string;
  readonly sessionId?: Id<"tableSessions">;
  readonly sessionToken?: string;
  readonly dinerId?: string;
  readonly dinerToken?: string;
  readonly targetDinerId?: string;
  readonly splitShareDinerIds?: Array<string>;
  readonly payerName?: string;
  readonly tableNumber?: string;
  readonly guestName?: string;
  readonly allergyAlert?: string;
  readonly tipPercent?: 0 | 5 | 10;
  readonly tipPiasters?: number;
  readonly paymentMethod?: "split" | "full" | "mine";
  readonly items?: Array<typeof orderItemInputValidator.type>;
}

async function canRevealFinalizedTrackingToken(
  ctx: ActionCtx,
  pi: Stripe.PaymentIntent,
  ticketCode: string,
  args: FinalizeConfirmedArgs,
): Promise<boolean> {
  const cleanedSecret = args.clientSecret?.trim();
  // A tablemate paying their share of someone else's order proves only that payment.
  const paidTowardExistingOrder = Boolean(pi.metadata?.ticketCode);
  if (
    !paidTowardExistingOrder &&
    pi.client_secret &&
    cleanedSecret &&
    constantTimeEqual(pi.client_secret, cleanedSecret)
  ) {
    return true;
  }
  if (args.sessionToken?.trim() || args.dinerToken?.trim()) {
    const authz = await ctx.runQuery(
      internal.orders.authorizeInvoiceAccessInternal,
      {
        ticketCode,
        sessionToken: args.sessionToken,
        dinerId: args.dinerId,
        dinerToken: args.dinerToken,
        sessionId: args.sessionId,
      },
    );
    return authz.status === "ok" && authz.isPlacer;
  }
  return false;
}

export async function handleNonSucceededStripeIntent(
  ctx: ActionCtx,
  pi: Stripe.PaymentIntent,
  redirectStatus?: string,
): Promise<FinalizeStripeResult> {
  const venue = getVenueConfig();
  const matchesVenue =
    pi.currency.toLowerCase() === venue.currency &&
    pi.metadata?.venue?.toLowerCase() === venue.venueId;
  const isTerminalRedirect =
    redirectStatus === "failed" || redirectStatus === "canceled";

  if (
    matchesVenue &&
    (pi.status === "canceled" ||
      (pi.status === "requires_payment_method" &&
        (Boolean(pi.last_payment_error) || isTerminalRedirect)))
  ) {
    const nextStatus =
      pi.status === "canceled" || redirectStatus === "canceled"
        ? "canceled"
        : "failed";
    const failureReason =
      pi.last_payment_error?.message ??
      pi.cancellation_reason ??
      (nextStatus === "canceled" ? "payment_canceled" : "payment_failed");
    await ctx.runMutation(internal.orders.transitionPendingCheckoutInternal, {
      stripePaymentIntentId: pi.id,
      nextStatus,
      failureReason,
      ticketCode: pi.metadata?.ticketCode,
      eventType: "client.return_status_check",
      flow: pi.metadata?.flow,
    });
    return {
      ok: false,
      errorEn:
        nextStatus === "canceled"
          ? "Payment was cancelled. No charge was completed."
          : "Payment authorization failed or was declined by your bank.",
      errorAr:
        nextStatus === "canceled"
          ? "تم إلغاء عملية الدفع ولم يتم خصم أي مبلغ."
          : "لم يكتمل التفويض من البنك أو تم رفض العملية.",
    };
  }

  return {
    ok: false,
    errorEn: `Payment is not completed yet (status: ${pi.status}).`,
    errorAr: "عملية الدفع لم تكتمل بعد. جرب تاني أو راجع بيانات الكارت.",
  };
}

/**
 * Handles a manual-capture PaymentIntent in `requires_capture`: runs the
 * single atomic capture-or-cancel decision mutation, then captures or releases
 * the hold on Stripe before gating any private tracking token reveal.
 */
export async function finalizeAuthorizedStripeHold(
  ctx: ActionCtx,
  stripe: Stripe,
  pi: Stripe.PaymentIntent,
  args: FinalizeConfirmedArgs,
): Promise<FinalizeStripeResult> {
  const venue = getVenueConfig();
  if (
    pi.currency.toLowerCase() !== venue.currency ||
    pi.metadata?.venue?.toLowerCase() !== venue.venueId
  ) {
    return {
      ok: false,
      errorEn: "Payment currency or venue metadata mismatch.",
      errorAr: "بيانات العملة أو الفرع في عملية الدفع غير متطابقة.",
    };
  }

  const flow = pi.metadata?.flow;
  const metaTicket = pi.metadata?.ticketCode?.trim().toUpperCase();
  const effectiveExistingTicket =
    args.existingTicketCode?.trim().toUpperCase() ||
    (flow === "cashier_hold_upgrade" ? metaTicket : undefined);

  const settled = effectiveExistingTicket
    ? await settleOrderHoldAction(ctx, stripe, pi, {
        existingTicketCode: effectiveExistingTicket,
        tipPercent: args.tipPercent,
        tipPiasters: args.tipPiasters,
        splitShareDinerIds: args.splitShareDinerIds,
        payerName: args.payerName,
        guestName: args.guestName,
        eventType: "client.finalize_hold",
      })
    : flow === "table_checkout" && !metaTicket
      ? await settleCartHoldAction(ctx, stripe, pi, { eventType: "client.finalize_hold" })
      : { ok: false, errorEn: "Invalid checkout payment intent.", errorAr: "بيانات عملية الدفع غير صالحة." };

  if (settled.ok && settled.ticketCode && settled.trackingToken) {
    const allow = await canRevealFinalizedTrackingToken(ctx, pi, settled.ticketCode, args);
    return { ...settled, trackingToken: allow ? settled.trackingToken : undefined };
  }
  return settled;
}

export async function finalizeConfirmedStripeIntent(
  ctx: ActionCtx,
  pi: Stripe.PaymentIntent,
  args: FinalizeConfirmedArgs,
): Promise<FinalizeStripeResult> {
  const venue = getVenueConfig();
  if (
    pi.currency.toLowerCase() !== venue.currency ||
    pi.metadata?.venue?.toLowerCase() !== venue.venueId
  ) {
    return {
      ok: false,
      errorEn: "Payment currency or venue metadata mismatch.",
      errorAr: "بيانات العملة أو الفرع في عملية الدفع غير متطابقة.",
    };
  }

  const latestCharge =
    pi.latest_charge && typeof pi.latest_charge !== "string"
      ? pi.latest_charge
      : null;
  const receiptUrl = latestCharge?.receipt_url ?? undefined;
  const paidSharePiasters = pi.amount_received || pi.amount;
  if (!Number.isFinite(paidSharePiasters) || paidSharePiasters <= 0) {
    return {
      ok: false,
      errorEn: "Verified Stripe payment amount is invalid.",
      errorAr: "المبلغ المؤكد من بوابة الدفع غير صالح.",
    };
  }

  const flow = pi.metadata?.flow;
  const metaTicket = pi.metadata?.ticketCode?.trim().toUpperCase();
  const effectiveExistingTicket =
    args.existingTicketCode?.trim().toUpperCase() ||
    (flow === "cashier_hold_upgrade" ? metaTicket : undefined);

  if (effectiveExistingTicket) {
    if (
      flow !== "cashier_hold_upgrade" ||
      !metaTicket ||
      metaTicket !== effectiveExistingTicket
    ) {
      return {
        ok: false,
        errorEn: "Payment intent does not match this order ticket.",
        errorAr: "عملية الدفع لا تطابق رقم هذا الأوردر.",
      };
    }

    const existingOrder = await ctx.runQuery(
      internal.orders.getOrderByTicketCodeInternal,
      { ticketCode: effectiveExistingTicket },
    );
    if (!existingOrder) {
      // Deleted mid-payment: the Stripe webhook settles it into an automatic refund.
      return {
        ok: false,
        refunded: pi.status === "succeeded",
        errorEn: "This order was removed before your card finished. Any charge is being refunded to your card automatically.",
        errorAr: "الأوردر ده اتشال قبل ما الكارت يخلص. أي مبلغ اتخصم هيرجع لكارتك تلقائي.",
      };
    }

    const rawMetaSplitIds = pi.metadata?.splitShareDinerIds?.trim();
    const metaSplitShareDinerIds = rawMetaSplitIds
      ? rawMetaSplitIds
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean)
      : undefined;
    const effectiveSplitShareDinerIds =
      metaSplitShareDinerIds && metaSplitShareDinerIds.length > 0
        ? metaSplitShareDinerIds
        : args.splitShareDinerIds;

    const rawMetaTipPercent = Number(pi.metadata?.tipPercent ?? args.tipPercent ?? 0);
    const effectiveTipPercent: 0 | 5 | 10 =
      rawMetaTipPercent === 10 ? 10 : rawMetaTipPercent === 5 ? 5 : 0;

    const rawMetaTipPiasters = pi.metadata?.tipPiasters?.trim();
    const parsedMetaTipPiasters =
      rawMetaTipPiasters !== undefined && rawMetaTipPiasters !== ""
        ? Number(rawMetaTipPiasters)
        : undefined;
    const effectiveTipPiasters =
      parsedMetaTipPiasters !== undefined &&
      Number.isFinite(parsedMetaTipPiasters) &&
      parsedMetaTipPiasters >= 0
        ? Math.round(parsedMetaTipPiasters)
        : args.tipPiasters;

    let serverExpectedPiasters: number;
    let hasUnpaidTargetSplitShares = true;
    if (existingOrder.splitShares && existingOrder.splitShares.length > 0) {
      const unpaidShares = existingOrder.splitShares.filter((s) => !s.paid);
      const reqIds =
        effectiveSplitShareDinerIds && effectiveSplitShareDinerIds.length > 0
          ? new Set(effectiveSplitShareDinerIds)
          : null;
      const targetShares = reqIds
        ? unpaidShares.filter((s) => reqIds.has(s.dinerId))
        : unpaidShares;
      hasUnpaidTargetSplitShares = targetShares.length > 0;
      serverExpectedPiasters = targetShares.reduce(
        (sum, s) => sum + s.amountPiasters,
        0,
      );
    } else {
      const menuTotal = existingOrder.items.reduce(
        (sum, item) => sum + item.lineTotalPiasters,
        0,
      );
      serverExpectedPiasters = computeServerCheckBreakdown(
        menuTotal,
        effectiveTipPercent,
        effectiveTipPiasters,
      ).totalPiasters;
    }

    // A short payment on split shares is not rejected here: the settle mutation records it
    // and refunds it (the shares changed while the guest was paying), so the money is
    // never left captured and unrecorded until a webhook arrives.
    if (
      existingOrder.paymentStatus !== "paid" &&
      existingOrder.status !== "cancelled" &&
      hasUnpaidTargetSplitShares &&
      !Number.isFinite(serverExpectedPiasters)
    ) {
      return {
        ok: false,
        errorEn: "Paid amount is lower than the verified order total.",
        errorAr: "المبلغ المدفوع أقل من إجمالي الأوردر المطلوب.",
      };
    }

    const result = await ctx.runMutation(
      internal.orders.markOrderPaidFromStripeInternal,
      {
        ticketCode: effectiveExistingTicket,
        stripePaymentIntentId: pi.id,
        stripeReceiptUrl: receiptUrl,
        tipPercent: effectiveTipPercent,
        tipPiasters: effectiveTipPiasters,
        paidSharePiasters,
        splitShareDinerIds: effectiveSplitShareDinerIds,
        payerName:
          args.payerName ??
          args.guestName ??
          pi.metadata?.payerName?.trim() ??
          undefined,
      },
    );
    if (!result.ok) {
      if (result.errorCode === "double_collection_refunded") {
        return {
          ok: false,
          ticketCode: result.ticketCode,
          refunded: true,
          errorEn:
            "This order was already paid at the counter. Your duplicate card charge is being automatically refunded.",
          errorAr:
            "تم دفع هذا الأوردر بالفعل عند الكاشير. جاري رد مبلغ الكارت المكرر تلقائيا.",
        };
      }
      if (result.errorCode === "share_changed_refunded") {
        return {
          ok: false,
          ticketCode: result.ticketCode,
          refunded: true,
          errorEn:
            "The bill changed while your card was processing (dishes came out or the split was redone). This payment is being refunded; check what you owe now and pay again.",
          errorAr:
            "الحساب اتغير والكارت بيتأكد (أطباق اتشالت أو القسمة اتعملت تاني). الدفع ده هيرجع تلقائي؛ شوف عليك كام دلوقتي وادفع تاني.",
        };
      }
      if (result.errorCode === "cancelled_order_refunded") {
        return {
          ok: false,
          ticketCode: result.ticketCode,
          refunded: true,
          errorEn:
            "This order was cancelled before your card finished processing. An automatic refund has been initiated.",
          errorAr:
            "تم إلغاء هذا الأوردر قبل اكتمال خصم الكارت. تم بدء رد المبلغ تلقائيا إلى بطاقتك.",
        };
      }
      if (result.errorCode === "payment_intent_already_used") {
        return {
          ok: false,
          errorEn: "This payment has already been used for another order.",
          errorAr: "عملية الدفع دي تم استخدامها بالفعل لطلب آخر.",
        };
      }
      return {
        ok: false,
        errorEn: "Order could not be updated.",
        errorAr: "تعذر تحديث حالة الأوردر.",
      };
    }
    const allowTrackingToken = result.trackingToken
      ? await canRevealFinalizedTrackingToken(ctx, pi, result.ticketCode, args)
      : false;
    return {
      ok: true,
      ticketCode: result.ticketCode,
      trackingToken: allowTrackingToken ? result.trackingToken : undefined,
      stripeReceiptUrl: receiptUrl,
    };
  }

  if (flow !== "table_checkout" || Boolean(metaTicket)) {
    return {
      ok: false,
      errorEn: "Invalid checkout payment intent.",
      errorAr: "بيانات عملية الدفع غير صالحة.",
    };
  }

  // Primary path (C-3 & C-6): settle idempotently from pre-persisted pendingCheckouts
  // so 3DS redirects, closed tabs, and client finalize share one authoritative path.
  const settledPending = await ctx.runMutation(
    internal.orders.settlePendingCheckoutInternal,
    {
      stripePaymentIntentId: pi.id,
      paidSharePiasters,
      stripeReceiptUrl: receiptUrl,
      eventType: "client.finalize",
    },
  );

  if (settledPending.ok && settledPending.ticketCode) {
    const allowTrackingToken = settledPending.trackingToken
      ? await canRevealFinalizedTrackingToken(
          ctx,
          pi,
          settledPending.ticketCode,
          args,
        )
      : false;
    return {
      ok: true,
      ticketCode: settledPending.ticketCode,
      trackingToken: allowTrackingToken ? settledPending.trackingToken : undefined,
      stripeReceiptUrl: receiptUrl,
    };
  }

  if (!settledPending.ok && settledPending.errorCode === "sold_out") {
    return {
      ok: false,
      refunded: true,
      errorEn:
        "A dish in your bag sold out while your card was processing. Your payment is being automatically refunded.",
      errorAr:
        "أحد الأطباق في السلة خلص من المطبخ أثناء تأكيد الدفع. تم بدء رد المبلغ تلقائيا إلى بطاقتك.",
    };
  }

  if (!settledPending.ok && settledPending.errorCode === "session_closed") {
    return {
      ok: false,
      refunded: true,
      errorEn:
        "Your table session closed before your payment finished processing. Your card charge is being automatically refunded.",
      errorAr:
        "تم إغلاق جلسة الترابيزة قبل اكتمال الدفع. تم بدء رد المبلغ تلقائيا إلى بطاقتك.",
    };
  }

  if (!settledPending.ok && settledPending.errorCode === "cart_changed") {
    return {
      ok: false,
      refunded: true,
      errorEn:
        "These dishes changed in the table's bag while your card was processing (a tablemate already ordered or edited them). Your payment is being refunded; check the bag and order again.",
      errorAr:
        "الأطباق دي اتغيرت في سلة الترابيزة والكارت بيتأكد (حد من الترابيزة طلبها أو عدلها). فلوسك هترجع تلقائي؛ راجع السلة واطلب تاني.",
    };
  }

  if (!settledPending.ok && settledPending.errorCode === "table_changed") {
    return {
      ok: false,
      refunded: true,
      errorEn:
        "Someone in this payment left the table while the card was processing, so the order was not placed. The payment is being refunded to the card; order again with who's still here.",
      errorAr:
        "حد من اللي في الدفع ده ساب الترابيزة والكارت بيتأكد، فالأوردر ماتبعتش. الفلوس هترجع للكارت تلقائي؛ اطلبوا تاني باللي قاعدين.",
    };
  }

  if (!settledPending.ok && settledPending.refundScheduled) {
    return {
      ok: false,
      refunded: true,
      errorEn:
        "We could not fulfill your order after payment, so an automatic refund has been initiated.",
      errorAr:
        "تعذر إتمام الطلب بعد الخصم، وتم بدء رد المبلغ تلقائيا إلى بطاقتك.",
    };
  }

  return {
    ok: false,
    errorEn: "Could not finalize order after payment verification.",
    errorAr: "تعذر تأكيد الأوردر بعد التحقق من الدفع.",
  };
}
