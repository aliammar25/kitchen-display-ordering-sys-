/** Cancels an order that is still unpaid when its pay-by time comes. */
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";

export async function scheduleUnpaidOrderExpiry(
  ctx: MutationCtx,
  orderId: Id<"orders">,
  payByMs: number,
): Promise<void> {
  await ctx.scheduler.runAt(payByMs, internal.tableSeats.expireUnpaidOrderInternal, {
    orderId,
  });
}
