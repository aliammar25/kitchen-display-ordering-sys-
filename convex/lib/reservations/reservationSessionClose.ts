/** Closes the table sessions opened from a reservation, settling their orders first. */
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import type { AuthenticatedMember } from "../auth/rbac";
import { reconcileOrdersForClosingSession } from "../orders/orderLifecycle";
import { isSessionStale } from "../tables/tableHelpers";
import { closeTableSession } from "../tables/tableSessionMutations";

async function hasPaidOrderInKitchen(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<boolean> {
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    const paid =
      order.paymentStatus === "paid" || Boolean(order.splitShares?.some((s) => s.paid));
    if (order.status === "new" && paid) {
      return true;
    }
  }
  return false;
}

/**
 * Closes the table sessions opened from a reservation. Unpaid unfired orders are
 * cancelled and cooking ones marked served, the same as every other close path; a table
 * with a paid order the kitchen hasn't started stays open. The sweeper passes
 * `keepLiveSessions` so guests still eating are never closed out; the stale-session
 * sweep closes their table once it goes idle.
 */
export async function closeLinkedSessionsForReservation(
  ctx: MutationCtx,
  reservationId: Id<"reservations">,
  now: number,
  opts: { readonly actor?: AuthenticatedMember; readonly keepLiveSessions?: boolean } = {},
): Promise<void> {
  const linked = await ctx.db
    .query("tableSessions")
    .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
    .take(10);
  for (const session of linked) {
    if (session.status !== "active") {
      continue;
    }
    if (opts.keepLiveSessions && !(await isSessionStale(ctx, session, now))) {
      continue;
    }
    // Never cancel food a guest already paid for: leave that table open until the
    // kitchen finishes it (staff can still force-close the table on purpose).
    if (await hasPaidOrderInKitchen(ctx, session._id)) {
      continue;
    }
    const reconciled = await reconcileOrdersForClosingSession(ctx, session._id, {
      mode: "table_closed",
      actor: opts.actor,
      actorName: "Reservation Lifecycle",
      now,
    });
    if (reconciled.hasCapturingOrder) {
      continue;
    }
    await closeTableSession(ctx, session, {
      completeLinkedReservation: false,
      now,
    });
  }
}
