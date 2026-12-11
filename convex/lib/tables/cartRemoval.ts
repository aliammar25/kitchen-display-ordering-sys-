/**
 * A tablemate asking to take someone else's dish out of the shared bag (for example
 * when that guest's phone died). The owner has KEEP_WINDOW_MS to keep it; a guest who
 * is no longer at the table cannot answer, so their line goes at once.
 */
import { internal } from "../../_generated/api";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { evaluateRemovalAsk, KEEP_WINDOW_MS } from "../orders/splitAdjust";
import { isClaimBlockedByOther } from "../payments/holdDecision";

export type CartRemovalRequestResult =
  | { readonly ok: true; readonly deadlineMs: number | null }
  | {
      readonly ok: false;
      readonly reason:
        | "not_found"
        | "own_line"
        | "already_asked"
        | "just_kept"
        | "payment_in_progress";
    };

/** Pure check: a kept dish from a guest who left stays protected unless unavailable on a seeded menu. */
export function isKeptOrphanLineUnavailable(params: {
  readonly dish: { readonly soldOut: boolean; readonly isArchived: boolean } | null;
  readonly hasSeededMenu: boolean;
}): boolean {
  return params.hasSeededMenu && (params.dish === null || params.dish.soldOut || params.dish.isArchived);
}

export async function requestCartLineRemoval(
  ctx: MutationCtx,
  params: {
    readonly session: Doc<"tableSessions">;
    readonly itemId: Id<"cartItems">;
    readonly requester: { readonly id: string; readonly name: string };
    readonly now: number;
  },
): Promise<CartRemovalRequestResult> {
  const line = await ctx.db.get("cartItems", params.itemId);
  if (!line || line.sessionId !== params.session._id) {
    return { ok: false, reason: "not_found" };
  }
  if (line.ownerDinerId === params.requester.id) {
    return { ok: false, reason: "own_line" };
  }
  if (isClaimBlockedByOther(line.checkoutClaim, params.requester.id, params.now)) {
    return { ok: false, reason: "payment_in_progress" };
  }
  if (!params.session.diners.some((d) => d.id === line.ownerDinerId)) {
    // The owner left and someone already chose to keep it: that answer stands,
    // unless the dish was sold out or archived afterwards (otherwise checkout deadlocks).
    if (line.removalRequest?.keptAtMs !== undefined) {
      const dish = await ctx.db
        .query("menuItems")
        .withIndex("by_dish_id", (q) => q.eq("dishId", line.dishId))
        .first();
      const anyMenuRow = dish ?? (await ctx.db.query("menuItems").first());
      if (!isKeptOrphanLineUnavailable({ dish, hasSeededMenu: anyMenuRow !== null })) {
        return { ok: false, reason: "just_kept" };
      }
    }
    await ctx.db.delete("cartItems", line._id);
    return { ok: true, deadlineMs: null };
  }
  const ask = evaluateRemovalAsk(line.removalRequest, params.now);
  if (ask === "already_asked" || ask === "just_kept") {
    return { ok: false, reason: ask };
  }
  if (ask === "expired") {
    // The owner let the last ask run out and its job has not run yet: no second wait.
    await ctx.db.delete("cartItems", line._id);
    return { ok: true, deadlineMs: null };
  }
  const deadlineMs = params.now + KEEP_WINDOW_MS;
  await ctx.db.patch("cartItems", line._id, {
    removalRequest: {
      requestedByDinerId: params.requester.id,
      requestedByName: params.requester.name,
      requestedAtMs: params.now,
      deadlineMs,
    },
  });
  await ctx.scheduler.runAt(deadlineMs, internal.tableSeats.applyCartLineRemovalInternal, {
    itemId: line._id,
    requestedAtMs: params.now,
  });
  return { ok: true, deadlineMs };
}

/** Runs at the deadline: removes the line unless the owner kept it (or it changed). */
export async function applyCartLineRemoval(
  ctx: MutationCtx,
  itemId: Id<"cartItems">,
  requestedAtMs: number,
): Promise<void> {
  const line = await ctx.db.get("cartItems", itemId);
  const request = line?.removalRequest;
  if (request?.requestedAtMs === requestedAtMs && request.keptAtMs === undefined) {
    await ctx.db.delete("cartItems", itemId);
  }
}
