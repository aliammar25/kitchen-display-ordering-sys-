/** Idempotent Stripe webhook event ledger and refund outcome recording. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { computeOrderRefundOutcomePatch } from "../orders/orderLifecycle";
import { writeSystemAuditLog } from "../auth/rbac";
import { normalizeTicketCode } from "../security/validation";

export interface StripeEventLogInput {
  readonly stripeEventId?: string;
  readonly eventType: string;
  readonly paymentIntentId?: string;
  readonly flow?: string;
  readonly ticketCode?: string;
  readonly outcome: string;
  readonly errorDetail?: string;
}

export async function insertStripeEventLog(
  ctx: MutationCtx,
  entry: StripeEventLogInput,
): Promise<void> {
  await ctx.db.insert("stripeEvents", {
    stripeEventId: entry.stripeEventId?.slice(0, 120),
    eventType: entry.eventType.slice(0, 80),
    paymentIntentId: entry.paymentIntentId?.slice(0, 120),
    flow: entry.flow?.slice(0, 60),
    ticketCode: entry.ticketCode?.slice(0, 40),
    outcome: entry.outcome.slice(0, 80),
    errorDetail: entry.errorDetail?.slice(0, 240),
    createdAtMs: Date.now(),
  });
  if (entry.outcome === "cancel_failed_needs_staff") {
    await writeSystemAuditLog(ctx, {
      action: "payment.hold_cancel_failed",
      targetType: "payment_intent",
      targetId: entry.paymentIntentId ?? entry.ticketCode ?? "unknown",
      summary: `Could not release card hold ${entry.paymentIntentId ?? ""}${entry.ticketCode ? ` on #${entry.ticketCode}` : ""} after retries — cancel it in Stripe Dashboard. ${entry.errorDetail ?? ""}`.trim(),
    });
  }
}

export async function findPendingCheckoutByIntent(
  ctx: QueryCtx | MutationCtx,
  stripePaymentIntentId: string,
): Promise<Doc<"pendingCheckouts"> | null> {
  return ctx.db
    .query("pendingCheckouts")
    .withIndex("by_payment_intent", (q) =>
      q.eq("stripePaymentIntentId", stripePaymentIntentId),
    )
    .unique();
}

export async function recordStripeRefundOutcome(
  ctx: MutationCtx,
  args: {
    readonly paymentIntentId: string;
    readonly pendingCheckoutId?: Id<"pendingCheckouts">;
    readonly ticketCode?: string;
    readonly ok: boolean;
    readonly refundId?: string;
    readonly refundStatus?: string;
    readonly errorDetail?: string;
    readonly kind:
      | "unfulfilled_checkout"
      | "double_collection"
      | "order_cancelled";
  },
) {
  const now = Date.now();
  if (args.pendingCheckoutId) {
    const pending = await ctx.db.get("pendingCheckouts", args.pendingCheckoutId);
    if (pending) {
      await ctx.db.patch("pendingCheckouts", pending._id, {
        status: args.ok ? "refunded" : "needs_refund",
        refundId: args.refundId ?? pending.refundId,
        refundStatus: args.refundStatus ?? (args.ok ? "succeeded" : "failed"),
        updatedAtMs: now,
      });
    }
  }

  if (args.ticketCode?.trim()) {
    const normalizedTicket = normalizeTicketCode(args.ticketCode);
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) => q.eq("ticketCode", normalizedTicket))
      .first();
    if (order) {
      if (args.kind === "order_cancelled") {
        await ctx.db.patch(
          "orders",
          order._id,
          computeOrderRefundOutcomePatch(order, {
            paymentIntentId: args.paymentIntentId,
            ok: args.ok,
            refundId: args.refundId,
            refundStatus: args.refundStatus,
            errorDetail: args.errorDetail,
            now,
          }),
        );
      } else if (args.refundId) {
        await ctx.db.patch("orders", order._id, {
          doubleCollectionRefundId: args.refundId,
        });
      }
    }
  }

  await insertStripeEventLog(ctx, {
    eventType: "refund.auto",
    paymentIntentId: args.paymentIntentId,
    flow: args.kind,
    ticketCode: args.ticketCode,
    outcome: args.ok ? "refund_succeeded" : "refund_failed",
    errorDetail: args.errorDetail,
  });

  return { ok: true as const };
}
