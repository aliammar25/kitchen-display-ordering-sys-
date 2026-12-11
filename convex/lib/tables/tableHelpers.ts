/** Table PIN generation, diner token helpers, and active-session seat calculations. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { getCairoServiceDayKey } from "../core/venueTime";
import {
  computeVisitRelease,
  LEAVING_GRACE_MS,
  loadVisitIdleFacts,
  sessionExtensions,
  type VisitRelease,
} from "./visitIdle";

// Cairo service-day constants/functions are defined once in
// convex/lib/core/venueTime.ts and re-exported below (locked by tests).
export const MAX_PIN_ATTEMPTS = 4;
// OWASP / NIST progressive exponential backoff: 30s -> 2m -> 5m -> 15m
export const PIN_LOCKOUT_TIERS_MS: ReadonlyArray<number> = [
  30 * 1000,
  2 * 60 * 1000,
  5 * 60 * 1000,
  15 * 60 * 1000,
];
// Table-wide surge protection against device/cookie rotation brute-forcing
export const GLOBAL_PIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
export const GLOBAL_PIN_FAIL_LIMIT = 16;
export const GLOBAL_PIN_LOCKOUT_MS = 5 * 60 * 1000;

/**
 * Moves everything a seated diner owns to their new id when they come back on
 * another device: bag lines, their orders and bill shares, and checkouts still
 * in flight. Without it their orders stop reading as theirs and paying their
 * share fails.
 */
export async function migrateDinerIdentity(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
  oldDinerId: string,
  newDinerId: string,
  newOwnerName: string,
): Promise<void> {
  if (oldDinerId === newDinerId) {
    return;
  }
  for await (const line of ctx.db
    .query("cartItems")
    .withIndex("by_session_and_owner", (q) =>
      q.eq("sessionId", sessionId).eq("ownerDinerId", oldDinerId),
    )) {
    // Back at the table: an open ask on their dish ends, as with orders below.
    await ctx.db.patch("cartItems", line._id, {
      ownerDinerId: newDinerId,
      ownerName: newOwnerName,
      removalRequest: line.removalRequest?.keptAtMs === undefined ? undefined : line.removalRequest,
    });
  }
  const swap = (id: string | undefined) => (id === oldDinerId ? newDinerId : id);
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    const ownsShare = order.splitShares?.some((share) => share.dinerId === oldDinerId) ?? false;
    const ownsItem = order.items.some((item) => item.ownerDinerId === oldDinerId);
    const removal = order.dishRemoval;
    const inRemoval =
      removal?.targetDinerId === oldDinerId || removal?.requestedByDinerId === oldDinerId;
    if (
      order.dinerId !== oldDinerId &&
      order.targetDinerId !== oldDinerId &&
      !ownsShare &&
      !ownsItem &&
      !inRemoval
    ) {
      continue;
    }
    // Back at the table: an open ask to take their dishes out ends (the tablemate can
    // ask again and the 3 minutes start over), so it never runs out on the old clock.
    const askOnThem = removal?.targetDinerId === oldDinerId && removal.keptAtMs === undefined;
    const migratedShares = order.splitShares
      ? mergeMigratedSplitShares(order.splitShares, oldDinerId, newDinerId)
      : undefined;
    await ctx.db.patch("orders", order._id, {
      dinerId: swap(order.dinerId),
      targetDinerId: swap(order.targetDinerId),
      splitShares: migratedShares,
      items: order.items.map((item) =>
        item.ownerDinerId === oldDinerId ? { ...item, ownerDinerId: newDinerId } : item,
      ),
      dishRemoval:
        askOnThem || !removal
          ? undefined
          : {
              ...removal,
              targetDinerId: swap(removal.targetDinerId)!,
              requestedByDinerId: swap(removal.requestedByDinerId)!,
            },
    });
  }
  for await (const checkout of ctx.db
    .query("pendingCheckouts")
    .withIndex("by_session_and_status", (q) => q.eq("sessionId", sessionId).eq("status", "pending"))) {
    const inSplit = checkout.splitDinerIds?.includes(oldDinerId) ?? false;
    if (checkout.dinerId !== oldDinerId && checkout.targetDinerId !== oldDinerId && !inSplit) {
      continue;
    }
    await ctx.db.patch("pendingCheckouts", checkout._id, {
      dinerId: swap(checkout.dinerId),
      targetDinerId: swap(checkout.targetDinerId),
      splitDinerIds: checkout.splitDinerIds
        ? Array.from(new Set(checkout.splitDinerIds.map((id) => (id === oldDinerId ? newDinerId : id))))
        : undefined,
      splitSharesSnapshot: checkout.splitSharesSnapshot
        ? mergeMigratedSplitShares(checkout.splitSharesSnapshot, oldDinerId, newDinerId)
        : undefined,
    });
  }
}

export function mergeMigratedSplitShares<
  T extends {
    readonly dinerId: string;
    readonly amountPiasters: number;
    readonly paid?: boolean;
    readonly stripePaymentIntentId?: string;
    readonly holdStatus?: string;
  },
>(shares: ReadonlyArray<T>, oldDinerId: string, newDinerId: string): Array<T> {
  const hasNew = shares.some((share) => share.dinerId === newDinerId);
  const oldShare = shares.find((share) => share.dinerId === oldDinerId);
  if (!oldShare) {
    return [...shares];
  }
  if (!hasNew) {
    return shares.map((share) =>
      share.dinerId === oldDinerId ? { ...share, dinerId: newDinerId } : share,
    );
  }
  const newShare = shares.find((share) => share.dinerId === newDinerId)!;
  // Coalesce only when both shares are clean unpaid shares; never drop a paid/held share.
  const canCoalesce =
    !oldShare.paid &&
    !newShare.paid &&
    oldShare.stripePaymentIntentId === undefined &&
    newShare.stripePaymentIntentId === undefined &&
    oldShare.holdStatus === undefined &&
    newShare.holdStatus === undefined;
  if (!canCoalesce) {
    return [...shares];
  }
  return shares.flatMap((share) => {
    if (share.dinerId === oldDinerId) {
      return [];
    }
    if (share.dinerId === newDinerId) {
      return [{ ...share, amountPiasters: share.amountPiasters + oldShare.amountPiasters }];
    }
    return [share];
  });
}

// Cairo service-day logic lives in convex/lib/core/venueTime.ts (single
// definition shared with orderDb); re-exported here for existing callers.
export {
  CAIRO_GRACE_END_MINUTES,
  CAIRO_OPEN_HOUR,
  CAIRO_SERVICE_TIME_ZONE,
  getCairoServiceDayKey,
  isCairoVenueClosed,
} from "../core/venueTime";

export interface VisitReleaseInfo extends VisitRelease {
  readonly lastServedAtMs: number | null;
}

/**
 * The visit's release clock: no-order (openedAtMs + 30 min, or as long as staff kept it)
 * or after-meal (last served + 40 min, +15 up to twice). A later booking never shortens it.
 * Null while a paid order is new, firing or ready. Taps never extend it.
 */
export async function getVisitReleaseInfo(
  ctx: QueryCtx | MutationCtx,
  session: Doc<"tableSessions">,
): Promise<VisitReleaseInfo | null> {
  const facts = await loadVisitIdleFacts(ctx, session._id);
  const release = computeVisitRelease({
    openedAtMs: session.openedAtMs,
    staffHoldUntilMs: session.staffHoldUntilMs,
    extensionsUsedAtMs: sessionExtensions(session),
    hasBlockingOpenOrder: facts.hasBlockingOpenOrder,
    lastServedAtMs: facts.lastServedAtMs,
    holdUntilMs: facts.holdUntilMs,
  });
  return release === null ? null : { ...release, lastServedAtMs: facts.lastServedAtMs };
}

export async function isSessionStale(
  ctx: QueryCtx | MutationCtx,
  session: Doc<"tableSessions">,
  now: number,
): Promise<boolean> {
  if (session.status !== "active") {
    return true;
  }
  if (getCairoServiceDayKey(session.openedAtMs) !== getCairoServiceDayKey(now)) {
    return true;
  }
  // "We've all left" promises the others 5 minutes; the visit clock must not cut that short.
  if (session.leavingRequestedAtMs !== undefined && now < session.leavingRequestedAtMs + LEAVING_GRACE_MS) {
    return false;
  }
  const release = await getVisitReleaseInfo(ctx, session);
  return release !== null && now >= release.releaseAtMs;
}

/**
 * True only for an active session that is not stale. Cart and order writes must use
 * this rather than `status === "active"`: a stale session still reads "active" until the
 * sweeper closes it, and touching it would bring a finished visit back onto the floor.
 */
export async function isSessionLive(
  ctx: QueryCtx | MutationCtx,
  session: Doc<"tableSessions"> | null,
  now: number,
): Promise<boolean> {
  return session !== null && !(await isSessionStale(ctx, session, now));
}

/** Patch fields that cancel a pending "We've all left": someone is clearly at the table. */
export const CANCEL_LEAVING = {
  leavingRequestedAtMs: undefined,
  leavingRequestedByName: undefined,
  leavingRequestedByDinerId: undefined,
} as const;

/** Any tap at the table means someone is there, which cancels a "We've all left". */
export async function clearLeavingRequest(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<void> {
  await ctx.db.patch("tableSessions", sessionId, CANCEL_LEAVING);
}

export async function lookupAvailableMenuRow(
  ctx: QueryCtx | MutationCtx,
  dishId: string,
): Promise<{
  readonly available: boolean;
  readonly menuRow: Doc<"menuItems"> | null;
}> {
  const menuRow = await ctx.db
    .query("menuItems")
    .withIndex("by_dish_id", (q) => q.eq("dishId", dishId))
    .first();
  if (menuRow) {
    return {
      available: !menuRow.soldOut && !menuRow.isArchived,
      menuRow,
    };
  }
  const hasSeededCatalog = (await ctx.db.query("menuItems").first()) !== null;
  return { available: !hasSeededCatalog, menuRow: null };
}
