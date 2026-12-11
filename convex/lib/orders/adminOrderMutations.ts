/** Admin order status override, cancellation, and refund-note mutation handlers. */
import { internal } from "../../_generated/api";
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { requireRole, writeAuditLog } from "../auth/rbac";
import { normalizeTicketCode } from "../security/validation";
import { cancelOrderAndReconcile } from "./orderLifecycle";
import {
  adminDeleteBlockReason,
  collectRefundablePaymentIntents,
  type RefundableOrderSlice,
  withCashNote,
} from "./orderLifecycleRules";
import { canTransitionKdsStatus } from "./orderState";

export type AdminOrderStatus =
  | "new"
  | "firing"
  | "ready"
  | "served"
  | "cancelled";

export type AdminOrderActionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly errorEn: string; readonly errorAr: string };

export async function handleAdminSetOrderStatus(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly ticketCode: string;
    readonly nextStatus: AdminOrderStatus;
    readonly reason?: string;
  },
): Promise<AdminOrderActionResult> {
  const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
  const normalized = normalizeTicketCode(args.ticketCode);
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) => q.eq("ticketCode", normalized))
    .first();

  if (!order) {
    return {
      ok: false,
      errorEn: "Order not found.",
      errorAr: "الأوردر غير موجود.",
    };
  }

  if (order.status === args.nextStatus) {
    return { ok: true };
  }

  const now = Date.now();
  const prevStatus = order.status;

  if (args.nextStatus === "cancelled") {
    if (order.captureState === "capturing") {
      return { ok: false, errorEn: "Cards for this order are being charged right now. Try again in a minute.", errorAr: "الكروت بتاعة الطلب ده بتتخصم دلوقتي. جرب تاني بعد دقيقة." };
    }
    if (prevStatus === "served") {
      return {
        ok: false,
        errorEn:
          "Served orders cannot be cancelled or refunded from this screen.",
        errorAr: "لا يمكن إلغاء أو استرداد طلب تم تقديمه بالفعل من هذه الشاشة.",
      };
    }
    const reasonText =
      args.reason?.trim().slice(0, 160) ||
      `Voided by admin (${actor.name})`;
    await cancelOrderAndReconcile(ctx, order, {
      cancellationCode: "staff_void",
      reason: reasonText,
      actor,
      auditAction:
        order.paymentStatus === "paid"
          ? "order.admin_void_paid"
          : "order.admin_cancel_hold",
      now,
    });
    return { ok: true };
  }

  if (prevStatus === "cancelled") {
    return {
      ok: false,
      errorEn: "Cancelled orders cannot be reopened.",
      errorAr: "لا يمكن إعادة فتح طلب ملغي.",
    };
  }

  if (order.paymentStatus !== "paid") {
    return {
      ok: false,
      errorEn:
        "Confirm payment before moving an unpaid order into kitchen stages.",
      errorAr: "أكد الدفع أولاً قبل نقل طلب غير مدفوع لمراحل المطبخ.",
    };
  }

  // An admin may pull a wrongly-ready plate back onto the line. That is an
  // authenticated, audited admin action, so it is allowed here even though the
  // shared kitchen bump table deliberately does not contain the edge.
  const isAdminCorrection =
    prevStatus === "ready" && args.nextStatus === "firing";
  if (!isAdminCorrection && !canTransitionKdsStatus(prevStatus, args.nextStatus)) {
    return {
      ok: false,
      errorEn: `Cannot move order from "${prevStatus}" to "${args.nextStatus}".`,
      errorAr: "لا يمكن نقل الطلب إلى هذه المرحلة من حالته الحالية.",
    };
  }

  // Moving a plate back to the line reopens its lines so the kitchen remakes it.
  const recalled = prevStatus === "served" && args.nextStatus !== "served";
  await ctx.db.patch("orders", order._id, {
    status: args.nextStatus,
    bumpedAtMs:
      args.nextStatus === "served"
        ? (order.bumpedAtMs ?? now)
        : undefined,
    // Any move back onto the line restarts its clock, so the auto-serve sweep does not
    // count the hours before the remake.
    recalledAtMs: recalled || isAdminCorrection ? now : order.recalledAtMs,
    items:
      args.nextStatus === "served"
        ? order.items.map((item) => ({ ...item, checkedOff: true }))
        : args.nextStatus === "firing"
          ? order.items.map((item) => ({ ...item, checkedOff: false }))
          : order.items,
    cancelledAtMs: undefined,
    cancelledReason: undefined,
  });

  await writeAuditLog(ctx, {
    actor,
    action: "order.admin_status_override",
    targetType: "order",
    targetId: order.ticketCode,
    summary: `Changed #${order.ticketCode} (Table ${order.tableNumber}) status ${prevStatus} -> ${args.nextStatus}`,
  });

  return { ok: true };
}

export async function handleAdminDeleteOrder(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly ticketCode: string;
  },
): Promise<AdminOrderActionResult> {
  const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
  const normalized = normalizeTicketCode(args.ticketCode);
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) => q.eq("ticketCode", normalized))
    .first();

  if (!order) {
    return {
      ok: false,
      errorEn: "Order not found.",
      errorAr: "الأوردر غير موجود.",
    };
  }

  const deleteBlock = adminDeleteBlockReason(order);
  if (deleteBlock === "capturing") {
    return {
      ok: false,
      errorEn: "Cards for this order are being charged right now. Try again in a minute.",
      errorAr: "الكروت بتاعة الطلب ده بتتخصم دلوقتي. جرب تاني بعد دقيقة.",
    };
  }
  if (deleteBlock === "paid") {
    return {
      ok: false,
      errorEn:
        "Void/cancel a paid order first before permanently deleting its record.",
      errorAr: "ألغِ الطلب المدفوع أولاً قبل حذف سجله نهائياً.",
    };
  }
  // A card-paid or card-held share on an unpaid order must be refunded or released first.
  if (deleteBlock === "card_money_open") {
    return {
      ok: false,
      errorEn: "A guest already paid or held part of this bill by card. Cancel the order first so their card is refunded or released.",
      errorAr: "فيه ضيف دفع أو حجز جزء من الفاتورة بالكارت. ألغِ الطلب الأول عشان الكارت يترجع أو يتفك.",
    };
  }

  if (order.pendingStripePaymentIntentId) {
    await ctx.scheduler.runAfter(
      0,
      internal.stripe.cancelPaymentIntentInternal,
      {
        paymentIntentId: order.pendingStripePaymentIntentId,
        ticketCode: order.ticketCode,
      },
    );
  }

  await ctx.db.delete("orders", order._id);

  await writeAuditLog(ctx, {
    actor,
    action: "order.admin_delete",
    targetType: "order",
    targetId: order.ticketCode,
    summary: `Permanently deleted order #${order.ticketCode} (${order.guestName}, Table ${order.tableNumber}, ${(order.totalPiasters / 100).toFixed(0)} EGP, ${order.paymentStatus}/${order.status})`,
  });

  return { ok: true };
}

export type AdminRefundRetryPlan =
  | {
      readonly ok: false;
      readonly reason: "not_cancelled" | "not_failed" | "no_card_payment";
    }
  | {
      readonly ok: true;
      readonly piIdsToRetry: Array<string>;
      readonly expectedRefundCount: number;
    };

/**
 * Picks which Stripe PaymentIntents still need refunding when an admin retries
 * a failed cancellation refund. Already-succeeded shares are skipped first so
 * a partially-refunded split only re-runs the failed share(s).
 */
export function planAdminRefundRetry(
  order: Partial<RefundableOrderSlice> &
    Pick<Doc<"orders">, "status" | "refundStatus" | "expectedRefundCount">,
  confirmedRefundedPiIds: ReadonlySet<string> = new Set(),
): AdminRefundRetryPlan {
  if (order.status !== "cancelled") {
    return { ok: false, reason: "not_cancelled" };
  }
  if (order.refundStatus !== "failed") {
    return { ok: false, reason: "not_failed" };
  }
  const allPiIds = collectRefundablePaymentIntents(order);
  if (allPiIds.length === 0) {
    return { ok: false, reason: "no_card_payment" };
  }
  const unconfirmed = allPiIds.filter(
    (piId) => !confirmedRefundedPiIds.has(piId),
  );
  const piIdsToRetry = unconfirmed.length > 0 ? unconfirmed : allPiIds;
  return {
    ok: true,
    piIdsToRetry,
    expectedRefundCount: Math.max(
      order.expectedRefundCount ?? 0,
      allPiIds.length,
    ),
  };
}

/**
 * Admin-only, audited recovery for cancelled orders whose automatic Stripe
 * refund exhausted its retries and landed on `refundStatus: "failed"`.
 * Re-schedules `refundStripePaymentIntentInternal` with the exact same
 * idempotency key (`auto-refund-<piId>`) so it can never double-refund.
 */
export async function handleAdminRetryOrderRefund(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly ticketCode: string;
  },
): Promise<AdminOrderActionResult> {
  const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
  const normalized = normalizeTicketCode(args.ticketCode);
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) => q.eq("ticketCode", normalized))
    .first();

  if (!order) {
    return {
      ok: false,
      errorEn: "Order not found.",
      errorAr: "الأوردر غير موجود.",
    };
  }

  const allPiIds = collectRefundablePaymentIntents(order);
  const confirmedRefundedPiIds = new Set<string>();
  for (const paymentIntentId of allPiIds) {
    const events = await ctx.db
      .query("stripeEvents")
      .withIndex("by_payment_intent", (q) =>
        q.eq("paymentIntentId", paymentIntentId),
      )
      .collect();
    if (
      events.some(
        (ev) =>
          ev.eventType === "refund.auto" &&
          ev.flow === "order_cancelled" &&
          ev.outcome === "refund_succeeded",
      )
    ) {
      confirmedRefundedPiIds.add(paymentIntentId);
    }
  }

  const plan = planAdminRefundRetry(order, confirmedRefundedPiIds);
  if (!plan.ok) {
    switch (plan.reason) {
      case "not_cancelled":
        return {
          ok: false,
          errorEn: "Only cancelled orders can retry a refund.",
          errorAr: "إعادة محاولة الاسترجاع للطلبات الملغية بس.",
        };
      case "not_failed":
        return {
          ok: false,
          errorEn: "This order does not have a failed refund to retry.",
          errorAr: "الطلب ده مفيهوش استرجاع فاشل عشان نعيد المحاولة.",
        };
      case "no_card_payment":
        return {
          ok: false,
          errorEn: "No refundable card payment was found on this order.",
          errorAr: "مفيش دفع بالكارت قابل للاسترجاع على الطلب ده.",
        };
    }
  }

  // Flip to pending inside the transaction so double-clicks cannot schedule twice
  // and transient errors during this retry cycle show as pending while retrying.
  await ctx.db.patch("orders", order._id, {
    refundStatus: "pending",
    refundError: withCashNote(order.refundError, undefined),
    expectedRefundCount: plan.expectedRefundCount,
  });

  for (const paymentIntentId of plan.piIdsToRetry) {
    await ctx.scheduler.runAfter(
      0,
      internal.stripe.refundStripePaymentIntentInternal,
      {
        paymentIntentId,
        reason: "requested_by_customer",
        ticketCode: order.ticketCode,
        kind: "order_cancelled",
        failureReason: order.cancellationCode,
        attempt: 0,
      },
    );
  }

  await writeAuditLog(ctx, {
    actor,
    action: "order.admin_retry_refund",
    targetType: "order",
    targetId: order.ticketCode,
    summary: `Retried failed Stripe refund for #${order.ticketCode} (Table ${order.tableNumber}, ${plan.piIdsToRetry.length} payment intent${plan.piIdsToRetry.length === 1 ? "" : "s"}).`,
  });

  return { ok: true };
}
