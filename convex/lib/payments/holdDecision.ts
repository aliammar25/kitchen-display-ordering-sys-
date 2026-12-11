/**
 * Pure decision functions for manual-capture card holds, cart line claims,
 * and split-bill batch capture planning.
 */
import { heldPiasters, type AdjustableShare } from "../orders/splitAdjust";

export const CHECKOUT_CLAIM_TTL_MS = 2 * 60 * 1000;
export const HOLD_RECONCILE_DELAY_MS = 15 * 1000;
export const WEBHOOK_HOLD_SETTLE_DELAY_MS = 2 * 1000;
export const STALE_CAPTURING_TAKEOVER_MS = 10 * 1000;
export const CANCEL_RETRY_DELAYS_MS: ReadonlyArray<number> = [30_000, 120_000, 600_000];

export function nextCancelRetryDelayMs(attempt: number): number | null {
  return CANCEL_RETRY_DELAYS_MS[attempt] ?? null;
}

/** Only superseded/abandoned checkouts may be released by the same diner; authorized/capturing keep their lock. */
export function isClaimReleasableBySameDiner(status: PendingCheckoutStatus | undefined): boolean {
  return (
    status === undefined ||
    status === "pending" ||
    status === "failed" ||
    status === "canceled" ||
    status === "hold_released"
  );
}

export type HoldReleaseReason =
  | "sold_out"
  | "cart_changed"
  | "removal_pending"
  | "lines_claimed"
  | "session_closed"
  | "payer_left"
  | "amount_mismatch"
  | "empty_order"
  | "missing_pending_checkout"
  | "order_not_found"
  | "order_cancelled"
  | "already_paid"
  | "share_already_paid"
  | "share_changed"
  | "capture_in_progress"
  | "capture_failed";

export interface CartClaimSlice {
  readonly pendingCheckoutId: string;
  readonly dinerId: string;
  readonly expiresAtMs: number;
}

export interface ClaimableLineFingerprint {
  readonly dishId: string;
  readonly quantity: number;
  readonly requiredOption?: { readonly id: string };
  readonly extras?: ReadonlyArray<{ readonly id: string }>;
  readonly note: string;
}

export interface ClaimedCartLineSlice extends ClaimableLineFingerprint {
  readonly _id: string;
  readonly sessionId: string;
  readonly checkoutClaim?: CartClaimSlice;
  readonly removalRequest?: { readonly keptAtMs?: number };
}

export type ClaimVerificationResult =
  | "ok"
  | "cart_changed"
  | "removal_pending"
  | "lines_claimed";

export function isClaimActive(
  claim: CartClaimSlice | undefined,
  nowMs: number,
): boolean {
  return claim !== undefined && claim.expiresAtMs > nowMs;
}

export function isClaimBlockedByOther(
  claim: CartClaimSlice | undefined,
  dinerId: string | undefined,
  nowMs: number,
): boolean {
  return isClaimActive(claim, nowMs) && (dinerId === undefined || claim!.dinerId !== dinerId);
}

/** True when an active claim blocks `dinerId` from editing a line or placing another order. */
export function isClaimBlockingDiner(
  claim: CartClaimSlice | undefined,
  dinerId: string | undefined,
  ownerStatus: PendingCheckoutStatus | undefined,
  nowMs: number,
): boolean {
  if (!isClaimActive(claim, nowMs)) {
    return false;
  }
  return dinerId === undefined || claim!.dinerId !== dinerId || !isClaimReleasableBySameDiner(ownerStatus);
}

export function cartLineContentKey(line: ClaimableLineFingerprint): string {
  const extras = (line.extras ?? []).map((e) => e.id).toSorted().join(",");
  return [
    line.dishId,
    line.quantity,
    line.requiredOption?.id ?? "",
    extras,
    line.note.trim(),
  ].join("|");
}

/**
 * Verifies every cart line claimed by `pendingCheckoutId` still exists in the same
 * session, is unclaimed by anyone else, has no open removal request, and still
 * matches the exact dish/qty/modifiers/note snapshotted at checkout start.
 */
export function evaluateClaimedLines(params: {
  readonly sessionId: string;
  readonly pendingCheckoutId: string;
  readonly expectedItems: ReadonlyArray<ClaimableLineFingerprint>;
  readonly currentLines: ReadonlyArray<ClaimedCartLineSlice | null>;
  readonly nowMs: number;
}): ClaimVerificationResult {
  if (
    params.expectedItems.length === 0 ||
    params.currentLines.length !== params.expectedItems.length
  ) {
    return "cart_changed";
  }

  for (let i = 0; i < params.expectedItems.length; i += 1) {
    const expected = params.expectedItems[i]!;
    const current = params.currentLines[i];
    if (!current || current.sessionId !== params.sessionId) {
      return "cart_changed";
    }
    if (
      current.removalRequest !== undefined &&
      current.removalRequest.keptAtMs === undefined
    ) {
      return "removal_pending";
    }
    if (
      isClaimActive(current.checkoutClaim, params.nowMs) &&
      current.checkoutClaim!.pendingCheckoutId !== params.pendingCheckoutId
    ) {
      return "lines_claimed";
    }
    if (cartLineContentKey(current) !== cartLineContentKey(expected)) {
      return "cart_changed";
    }
  }
  return "ok";
}

export type PendingCheckoutStatus =
  | "pending"
  | "authorized"
  | "capturing"
  | "fulfilled"
  | "hold_released"
  | "failed"
  | "canceled"
  | "needs_refund"
  | "refunded";

export interface CartHoldDecisionInput {
  readonly status: PendingCheckoutStatus;
  readonly captureStartedAtMs?: number;
  readonly allowStaleCaptureTakeover?: boolean;
  readonly expectedChargePiasters: number;
  readonly authorizedAmountPiasters: number;
  readonly itemCount: number;
  readonly hasSession: boolean;
  readonly sessionLive: boolean;
  readonly payerSeated: boolean;
  readonly claimedLinesResult: ClaimVerificationResult;
  readonly unavailableDishIds: ReadonlyArray<string>;
  readonly paymentMethod: "split" | "full" | "mine";
  readonly splitSharesCount: number;
  readonly failureReason?: string;
  readonly nowMs: number;
}

export type CartHoldDecision =
  | { readonly kind: "already_fulfilled" }
  | { readonly kind: "already_capturing" }
  | { readonly kind: "already_released"; readonly reason: string }
  | {
      readonly kind: "cancel";
      readonly reason: HoldReleaseReason;
      readonly unavailableDishIds?: ReadonlyArray<string>;
    }
  | { readonly kind: "split_held" }
  | { readonly kind: "capture"; readonly amountToCapturePiasters: number };

/**
 * Single authoritative decision for an authorized `table_checkout` hold.
 * Captures only when the table is live, the payer is seated, the exact claimed
 * bag lines are untouched, nothing sold out, and the amount matches.
 */
export function decideCartHold(input: CartHoldDecisionInput): CartHoldDecision {
  if (input.status === "fulfilled") {
    return { kind: "already_fulfilled" };
  }
  if (
    input.status === "hold_released" ||
    input.status === "canceled" ||
    input.status === "needs_refund" ||
    input.status === "refunded"
  ) {
    return {
      kind: "already_released",
      reason: input.failureReason ?? "cart_changed",
    };
  }
  // A previous card decline ("failed") on the same PaymentIntent is recoverable:
  // when the guest retries with a good card and Stripe reaches requires_capture,
  // treat it just like "pending" and re-verify every guard below.
  if (input.status === "capturing") {
    const stale =
      input.allowStaleCaptureTakeover === true &&
      input.captureStartedAtMs !== undefined &&
      input.nowMs - input.captureStartedAtMs >= STALE_CAPTURING_TAKEOVER_MS;
    if (!stale) {
      return { kind: "already_capturing" };
    }
  }

  if (input.itemCount === 0 || input.itemCount > 50) {
    return { kind: "cancel", reason: "empty_order" };
  }
  if (
    !Number.isFinite(input.expectedChargePiasters) ||
    input.expectedChargePiasters <= 0 ||
    !Number.isFinite(input.authorizedAmountPiasters) ||
    Math.round(input.authorizedAmountPiasters) !==
      Math.round(input.expectedChargePiasters)
  ) {
    return { kind: "cancel", reason: "amount_mismatch" };
  }
  if (input.hasSession) {
    if (!input.sessionLive) {
      return { kind: "cancel", reason: "session_closed" };
    }
    if (!input.payerSeated) {
      return { kind: "cancel", reason: "payer_left" };
    }
    if (input.claimedLinesResult !== "ok") {
      return { kind: "cancel", reason: input.claimedLinesResult };
    }
  }
  if (input.unavailableDishIds.length > 0) {
    return {
      kind: "cancel",
      reason: "sold_out",
      unavailableDishIds: input.unavailableDishIds,
    };
  }

  if (input.paymentMethod === "split" && input.splitSharesCount >= 2) {
    return { kind: "split_held" };
  }
  return {
    kind: "capture",
    amountToCapturePiasters: Math.round(input.expectedChargePiasters),
  };
}

export type SplitShareHoldStatus = "held" | "capturing" | "captured" | "released";

export interface HoldableSplitShare extends AdjustableShare {
  readonly holdStatus?: SplitShareHoldStatus;
  readonly authorizedPiasters?: number;
  readonly captureAmountPiasters?: number;
}

export interface OrderHoldDecisionInput {
  readonly orderExists: boolean;
  readonly orderStatus?: "new" | "firing" | "ready" | "served" | "cancelled";
  readonly paymentStatus?: "unpaid" | "paid";
  readonly captureState?: "capturing" | "captured";
  readonly capturingPaymentIntentId?: string;
  readonly unavailableDishIds: ReadonlyArray<string>;
  readonly splitShares?: ReadonlyArray<HoldableSplitShare>;
  readonly targetSplitDinerIds?: ReadonlyArray<string>;
  readonly nonSplitExpectedPiasters?: number;
  readonly authorizedAmountPiasters: number;
  readonly paymentIntentId: string;
}

export type OrderHoldDecision =
  | { readonly kind: "already_processed" }
  | { readonly kind: "already_capturing" }
  | {
      readonly kind: "cancel";
      readonly reason: HoldReleaseReason;
      readonly unavailableDishIds?: ReadonlyArray<string>;
    }
  | { readonly kind: "split_held"; readonly matchedDinerIds: Array<string> }
  | {
      readonly kind: "capture_split_batch";
      readonly matchedDinerIds: Array<string>;
    }
  | {
      readonly kind: "capture_single";
      readonly amountToCapturePiasters: number;
    };

/**
 * Single authoritative decision for an authorized `cashier_hold_upgrade` hold
 * (either a split share or a full unpaid counter order).
 */
export function decideOrderHold(input: OrderHoldDecisionInput): OrderHoldDecision {
  if (!input.orderExists) {
    return { kind: "cancel", reason: "order_not_found" };
  }
  const matchingShare = input.splitShares?.find(
    (s) => s.stripePaymentIntentId === input.paymentIntentId && s.paid,
  );
  if (matchingShare) {
    return input.captureState === "capturing" || matchingShare.holdStatus === "capturing"
      ? { kind: "already_capturing" }
      : { kind: "already_processed" };
  }
  if (
    input.captureState === "capturing" &&
    input.capturingPaymentIntentId === input.paymentIntentId
  ) {
    return { kind: "already_capturing" };
  }
  if (input.orderStatus === "cancelled") {
    return { kind: "cancel", reason: "order_cancelled" };
  }
  if (input.paymentStatus === "paid") {
    return { kind: "cancel", reason: "already_paid" };
  }
  if (input.captureState === "capturing") {
    return { kind: "cancel", reason: "capture_in_progress" };
  }
  if (input.unavailableDishIds.length > 0) {
    return {
      kind: "cancel",
      reason: "sold_out",
      unavailableDishIds: input.unavailableDishIds,
    };
  }

  if (input.splitShares && input.splitShares.length > 0) {
    const unpaid = input.splitShares.filter((s) => !s.paid);
    const requested =
      input.targetSplitDinerIds && input.targetSplitDinerIds.length > 0
        ? new Set(input.targetSplitDinerIds)
        : null;
    const targets = requested
      ? unpaid.filter((s) => requested.has(s.dinerId))
      : unpaid;
    if (targets.length === 0) {
      return { kind: "cancel", reason: "share_already_paid" };
    }
    const expected = targets.reduce((sum, s) => sum + s.amountPiasters, 0);
    if (
      !Number.isFinite(expected) ||
      expected <= 0 ||
      !Number.isFinite(input.authorizedAmountPiasters) ||
      Math.round(input.authorizedAmountPiasters) !== Math.round(expected)
    ) {
      return { kind: "cancel", reason: "share_changed" };
    }
    const matchedIds = targets.map((s) => s.dinerId);
    const matchedSet = new Set(matchedIds);
    const allCovered = input.splitShares.every(
      (s) => s.paid || matchedSet.has(s.dinerId),
    );
    return allCovered
      ? { kind: "capture_split_batch", matchedDinerIds: matchedIds }
      : { kind: "split_held", matchedDinerIds: matchedIds };
  }

  const expected = input.nonSplitExpectedPiasters ?? 0;
  if (
    !Number.isFinite(expected) ||
    expected <= 0 ||
    !Number.isFinite(input.authorizedAmountPiasters) ||
    Math.round(input.authorizedAmountPiasters) !== Math.round(expected)
  ) {
    return { kind: "cancel", reason: "share_changed" };
  }
  return {
    kind: "capture_single",
    amountToCapturePiasters: Math.round(expected),
  };
}

export interface OrderHoldCaptureEntry {
  readonly paymentIntentId: string;
  readonly amountToCapturePiasters: number;
  readonly authorizedPiasters: number;
  readonly isPartial: boolean;
}

export interface OrderHoldCapturePlan {
  readonly captures: Array<OrderHoldCaptureEntry>;
  readonly cancels: Array<string>;
}

/**
 * Groups all uncaptured card holds on a split order by PaymentIntent ID.
 * Supports partial capture when a share shrank before capture, and free cancel
 * if a share shrank all the way to 0.
 */
export function buildOrderHoldCapturePlan(
  shares: ReadonlyArray<HoldableSplitShare>,
): OrderHoldCapturePlan {
  const byPi = new Map<
    string,
    { authorized: number; target: number }
  >();
  for (const share of shares) {
    const piId = share.stripePaymentIntentId?.trim();
    if (
      !piId ||
      !share.paid ||
      (share.holdStatus !== "held" && share.holdStatus !== "capturing")
    ) {
      continue;
    }
    const prev = byPi.get(piId) ?? { authorized: 0, target: 0 };
    const auth = Math.max(0, Math.round(share.authorizedPiasters ?? share.amountPiasters));
    const target = Math.max(0, Math.round(heldPiasters(share)));
    byPi.set(piId, {
      authorized: prev.authorized + auth,
      target: prev.target + target,
    });
  }

  const captures: Array<OrderHoldCaptureEntry> = [];
  const cancels: Array<string> = [];
  for (const [paymentIntentId, totals] of byPi.entries()) {
    const amountToCapturePiasters = Math.min(totals.authorized, totals.target);
    if (amountToCapturePiasters > 0) {
      captures.push({
        paymentIntentId,
        amountToCapturePiasters,
        authorizedPiasters: totals.authorized,
        isPartial: amountToCapturePiasters < totals.authorized,
      });
    } else {
      cancels.push(paymentIntentId);
    }
  }
  return { captures, cancels };
}

export { holdReleaseMessage } from "./checkoutRejection";

export type CaptureErrorDisposition = "unexpected_state" | "retryable" | "terminal";

export function classifyStripeCaptureError(error: unknown): CaptureErrorDisposition {
  const err =
    error && typeof error === "object"
      ? (error as { readonly code?: unknown; readonly type?: unknown; readonly statusCode?: unknown })
      : null;
  const code = typeof err?.code === "string" ? err.code : undefined;
  const type = typeof err?.type === "string" ? err.type : undefined;
  const statusCode = typeof err?.statusCode === "number" ? err.statusCode : undefined;

  if (code === "payment_intent_unexpected_state") {
    return "unexpected_state";
  }
  if (
    type === "StripeConnectionError" ||
    type === "StripeAPIError" ||
    type === "StripeRateLimitError" ||
    type === "StripeIdempotencyError" ||
    statusCode === 409 ||
    statusCode === 429 ||
    (statusCode !== undefined && statusCode >= 500)
  ) {
    return "retryable";
  }
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
    return "terminal";
  }
  return "retryable";
}
