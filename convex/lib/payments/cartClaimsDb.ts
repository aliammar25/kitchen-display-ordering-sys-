/**
 * Cart line claims (`cartItems.checkoutClaim`) for manual-capture card checkouts.
 *
 * When a guest starts paying, the server stamps `checkoutClaim` (2-min TTL) on the
 * exact `cartItems` rows included in that payment, enforcing one active claim per
 * diner. This prevents two tablemates from paying for the same dishes at once and
 * replaces fuzzy bag matching (`pairWithBag` / `bagStillHas`) during capture.
 */
import { internal } from "../../_generated/api";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { CANCEL_LEAVING } from "../tables/tableHelpers";
import { findAuthorizedDinerIndex } from "../tables/tableSessionMutations";
import { findPendingCheckoutByIntent } from "./stripeLogDb";
import {
  cartLineContentKey,
  CHECKOUT_CLAIM_TTL_MS,
  evaluateClaimedLines,
  isClaimActive,
  isClaimBlockedByOther,
  isClaimReleasableBySameDiner,
  type ClaimableLineFingerprint,
  type ClaimVerificationResult,
} from "./holdDecision";

export interface CheckoutLineItem extends ClaimableLineFingerprint {
  readonly cartItemId?: string;
  readonly complimentary?: boolean;
}

export type ResolveCartLinesResult =
  | { readonly ok: true; readonly lines: Array<Doc<"cartItems">> }
  | {
      readonly ok: false;
      readonly reason: "cart_changed" | "removal_pending" | "lines_claimed";
    };

/**
 * Resolves the exact `cartItems` rows for a checkout (preferring explicit
 * `cartItemId`s, falling back to content matching when omitted) and checks
 * that none are awaiting removal or claimed by another diner.
 */
export async function resolveCartLinesForCheckout(
  ctx: QueryCtx,
  params: {
    readonly sessionId: Id<"tableSessions">;
    readonly items: ReadonlyArray<CheckoutLineItem>;
    readonly dinerId?: string;
    readonly preferOwnerDinerId?: string;
    readonly nowMs: number;
  },
): Promise<ResolveCartLinesResult> {
  const sessionLines = await ctx.db
    .query("cartItems")
    .withIndex("by_session", (q) => q.eq("sessionId", params.sessionId))
    .take(150);

  const byId = new Map<string, Doc<"cartItems">>();
  const pool = new Map<string, Array<Doc<"cartItems">>>();
  for (const line of sessionLines) {
    byId.set(line._id, line);
    const key = cartLineContentKey(line);
    const bucket = pool.get(key) ?? [];
    const prefer =
      params.preferOwnerDinerId !== undefined &&
      line.ownerDinerId === params.preferOwnerDinerId;
    pool.set(key, prefer ? [line, ...bucket] : [...bucket, line]);
  }

  const usedIds = new Set<string>();
  const matched: Array<Doc<"cartItems">> = [];

  for (const item of params.items) {
    if (item.complimentary) {
      continue;
    }
    let found: Doc<"cartItems"> | undefined;
    const explicitId = item.cartItemId?.trim();
    if (explicitId) {
      const candidate = byId.get(explicitId);
      if (
        candidate &&
        !usedIds.has(candidate._id) &&
        cartLineContentKey(candidate) === cartLineContentKey(item)
      ) {
        found = candidate;
      }
    }
    if (!found) {
      const bucket = pool.get(cartLineContentKey(item)) ?? [];
      // Prefer lines not claimed by someone else when identical lines exist.
      found =
        bucket.find(
          (line) =>
            !usedIds.has(line._id) &&
            !isClaimBlockedByOther(line.checkoutClaim, params.dinerId, params.nowMs),
        ) ?? bucket.find((line) => !usedIds.has(line._id));
    }
    if (!found) {
      return { ok: false, reason: "cart_changed" };
    }
    usedIds.add(found._id);
    matched.push(found);
  }

  for (const line of matched) {
    if (
      line.removalRequest !== undefined &&
      line.removalRequest.keptAtMs === undefined
    ) {
      return { ok: false, reason: "removal_pending" };
    }
    if (isClaimBlockedByOther(line.checkoutClaim, params.dinerId, params.nowMs)) {
      return { ok: false, reason: "lines_claimed" };
    }
    // Even for the same diner, do not allow a second checkout to claim lines
    // whose first checkout is already authorized or mid-capture.
    if (isClaimActive(line.checkoutClaim, params.nowMs)) {
      const claimOwner = await ctx.db.get(
        "pendingCheckouts",
        line.checkoutClaim!.pendingCheckoutId,
      );
      if (!isClaimReleasableBySameDiner(claimOwner?.status)) {
        return { ok: false, reason: "lines_claimed" };
      }
    }
  }

  return { ok: true, lines: matched };
}

/**
 * Enforces one active claim per diner in a session: cancels any superseded
 * `"pending"` checkouts for `dinerId` and releases ONLY claims owned by
 * releasable (non-authorized, non-capturing) checkouts.
 */
export async function releaseDinerActiveClaims(
  ctx: MutationCtx,
  params: {
    readonly sessionId: Id<"tableSessions">;
    readonly dinerId: string;
    readonly exceptPendingCheckoutId?: Id<"pendingCheckouts">;
    readonly nowMs: number;
  },
): Promise<void> {
  const releasedCheckoutIds = new Set<string>();
  for await (const pending of ctx.db
    .query("pendingCheckouts")
    .withIndex("by_session_and_status", (q) =>
      q.eq("sessionId", params.sessionId).eq("status", "pending"),
    )) {
    if (
      pending.dinerId === params.dinerId &&
      pending._id !== params.exceptPendingCheckoutId
    ) {
      releasedCheckoutIds.add(pending._id);
      await releaseCheckoutLineClaims(ctx, pending._id, pending.claimedCartItemIds);
      await ctx.db.patch("pendingCheckouts", pending._id, {
        status: "canceled",
        failureReason: "superseded_by_new_checkout",
        updatedAtMs: params.nowMs,
      });
      await ctx.scheduler.runAfter(
        0,
        internal.stripe.cancelPaymentIntentInternal,
        {
          paymentIntentId: pending.stripePaymentIntentId,
          ticketCode: pending.ticketCode,
        },
      );
    }
  }

  for await (const line of ctx.db
    .query("cartItems")
    .withIndex("by_session", (q) => q.eq("sessionId", params.sessionId))) {
    const claim = line.checkoutClaim;
    if (
      !claim ||
      claim.dinerId !== params.dinerId ||
      claim.pendingCheckoutId === params.exceptPendingCheckoutId
    ) {
      continue;
    }
    if (releasedCheckoutIds.has(claim.pendingCheckoutId)) {
      await ctx.db.patch("cartItems", line._id, { checkoutClaim: undefined });
      continue;
    }
    const ownerCheckout = await ctx.db.get("pendingCheckouts", claim.pendingCheckoutId);
    if (isClaimReleasableBySameDiner(ownerCheckout?.status)) {
      await ctx.db.patch("cartItems", line._id, { checkoutClaim: undefined });
    }
  }
}

export async function stampCartLineClaims(
  ctx: MutationCtx,
  params: {
    readonly cartItemIds: ReadonlyArray<Id<"cartItems">>;
    readonly pendingCheckoutId: Id<"pendingCheckouts">;
    readonly dinerId: string;
    readonly nowMs: number;
  },
): Promise<void> {
  const expiresAtMs = params.nowMs + CHECKOUT_CLAIM_TTL_MS;
  for (const itemId of params.cartItemIds) {
    await ctx.db.patch("cartItems", itemId, {
      checkoutClaim: {
        pendingCheckoutId: params.pendingCheckoutId,
        dinerId: params.dinerId,
        expiresAtMs,
      },
    });
  }
}

export async function renewCartLineClaims(
  ctx: MutationCtx,
  params: {
    readonly pendingCheckoutId: Id<"pendingCheckouts">;
    readonly cartItemIds: ReadonlyArray<Id<"cartItems">>;
    readonly dinerId: string;
    readonly nowMs: number;
  },
): Promise<void> {
  const expiresAtMs = params.nowMs + CHECKOUT_CLAIM_TTL_MS;
  for (const itemId of params.cartItemIds) {
    const line = await ctx.db.get("cartItems", itemId);
    if (line && line.checkoutClaim?.pendingCheckoutId === params.pendingCheckoutId) {
      await ctx.db.patch("cartItems", itemId, {
        checkoutClaim: {
          pendingCheckoutId: params.pendingCheckoutId,
          dinerId: params.dinerId,
          expiresAtMs,
        },
      });
    }
  }
}

export async function releaseCheckoutLineClaims(
  ctx: MutationCtx,
  pendingCheckoutId: Id<"pendingCheckouts">,
  cartItemIds: ReadonlyArray<Id<"cartItems">> | undefined,
): Promise<void> {
  if (!cartItemIds || cartItemIds.length === 0) {
    return;
  }
  for (const itemId of cartItemIds) {
    const line = await ctx.db.get("cartItems", itemId);
    if (line && line.checkoutClaim?.pendingCheckoutId === pendingCheckoutId) {
      await ctx.db.patch("cartItems", itemId, { checkoutClaim: undefined });
    }
  }
}

/**
 * Verifies the exact claimed cart lines for a `pendingCheckout` right before
 * capture (or falls back to content matching for legacy rows without IDs).
 */
export async function verifyClaimedCartLines(
  ctx: QueryCtx,
  pending: Doc<"pendingCheckouts">,
  nowMs: number,
): Promise<ClaimVerificationResult> {
  if (!pending.sessionId) {
    return "ok";
  }
  if (pending.claimedCartItemIds && pending.claimedCartItemIds.length > 0) {
    const currentLines: Array<Doc<"cartItems"> | null> = [];
    for (const id of pending.claimedCartItemIds) {
      currentLines.push(await ctx.db.get("cartItems", id));
    }
    return evaluateClaimedLines({
      sessionId: pending.sessionId,
      pendingCheckoutId: pending._id,
      expectedItems: pending.items,
      currentLines,
      nowMs,
    });
  }
  // Legacy rows created before line claims fall back to content resolution.
  const resolved = await resolveCartLinesForCheckout(ctx, {
    sessionId: pending.sessionId,
    items: pending.items,
    dinerId: pending.dinerId,
    nowMs,
  });
  return resolved.ok ? "ok" : resolved.reason;
}

/** Reads `ownerDinerId` and `sharedWithTable` directly from exact claimed cart IDs. */
export async function attachLineOwnersFromClaimedIds<T>(
  ctx: QueryCtx,
  claimedCartItemIds: ReadonlyArray<Id<"cartItems">>,
  items: ReadonlyArray<T>,
): Promise<Array<T & { ownerDinerId?: string; sharedWithTable?: boolean }>> {
  const result: Array<T & { ownerDinerId?: string; sharedWithTable?: boolean }> = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    const cartId = claimedCartItemIds[i];
    const line = cartId ? await ctx.db.get("cartItems", cartId) : null;
    if (line) {
      result.push({
        ...item,
        ownerDinerId: line.ownerDinerId,
        sharedWithTable: line.sharedWithTable,
      });
    } else {
      result.push({ ...item });
    }
  }
  return result;
}

/** Deletes the exact claimed cart lines once their order is created. */
export async function deleteClaimedCartLines(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions"> | undefined,
  claimedCartItemIds: ReadonlyArray<Id<"cartItems">>,
): Promise<void> {
  if (sessionId) {
    await ctx.db.patch("tableSessions", sessionId, { ...CANCEL_LEAVING });
  }
  for (const itemId of claimedCartItemIds) {
    const existing = await ctx.db.get("cartItems", itemId);
    if (existing) {
      await ctx.db.delete("cartItems", itemId);
    }
  }
}

/** Authenticates the payer and renews their active 2-minute claim on claimed cart lines. */
export async function handleRenewCheckoutClaim(
  ctx: MutationCtx,
  args: {
    readonly paymentIntentId: string;
    readonly sessionToken?: string;
    readonly dinerToken?: string;
  },
): Promise<{ readonly ok: boolean }> {
  const pending = await findPendingCheckoutByIntent(ctx, args.paymentIntentId);
  if (
    !pending ||
    !pending.sessionId ||
    !pending.dinerId ||
    !pending.claimedCartItemIds ||
    (pending.status !== "pending" &&
      pending.status !== "authorized" &&
      pending.status !== "capturing")
  ) {
    return { ok: false };
  }
  const session = await ctx.db.get("tableSessions", pending.sessionId);
  if (!session || session.status !== "active") {
    return { ok: false };
  }
  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  const idx = findAuthorizedDinerIndex(session, {
    dinerToken: args.dinerToken,
    memberId: member?.memberId,
  });
  if (idx < 0 || session.diners[idx]?.id !== pending.dinerId) {
    return { ok: false };
  }
  await renewCartLineClaims(ctx, {
    pendingCheckoutId: pending._id,
    cartItemIds: pending.claimedCartItemIds,
    dinerId: pending.dinerId,
    nowMs: Date.now(),
  });
  return { ok: true };
}

/** Releases a payer's pending cart claim when they step back or close checkout before paying. */
export async function handleReleaseCheckoutClaim(
  ctx: MutationCtx,
  args: {
    readonly paymentIntentId: string;
    readonly sessionToken?: string;
    readonly dinerToken?: string;
  },
): Promise<{ readonly ok: boolean }> {
  const pending = await findPendingCheckoutByIntent(ctx, args.paymentIntentId);
  if (!pending || pending.status !== "pending" || !pending.sessionId || !pending.dinerId) {
    return { ok: false };
  }
  const session = await ctx.db.get("tableSessions", pending.sessionId);
  if (!session) {
    return { ok: false };
  }
  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  const idx = findAuthorizedDinerIndex(session, {
    dinerToken: args.dinerToken,
    memberId: member?.memberId,
  });
  if (idx < 0 || session.diners[idx]?.id !== pending.dinerId) {
    return { ok: false };
  }
  await releaseCheckoutLineClaims(ctx, pending._id, pending.claimedCartItemIds);
  await ctx.db.patch("pendingCheckouts", pending._id, {
    status: "canceled",
    failureReason: "guest_closed_checkout",
    updatedAtMs: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.stripe.cancelPaymentIntentInternal, {
    paymentIntentId: pending.stripePaymentIntentId,
    ticketCode: pending.ticketCode,
  });
  return { ok: true };
}
