import { describe, expect, it } from "vitest";
import {
  collectCancellableHoldIntents,
  collectRefundablePaymentIntents,
  planOrderCancellationRefund,
} from "../orders/orderLifecycleRules";
import {
  classifyCartCaptureStatus,
  classifyPendingSettlementStatus,
  nextOrderPrimaryPaymentIntentId,
} from "./doubleCollectionDb";
import {
  buildOrderHoldCapturePlan,
  CHECKOUT_CLAIM_TTL_MS,
  classifyStripeCaptureError,
  decideCartHold,
  decideOrderHold,
  evaluateClaimedLines,
  holdReleaseMessage,
  isClaimActive,
  isClaimBlockedByOther,
  isClaimBlockingDiner,
  isClaimReleasableBySameDiner,
  nextCancelRetryDelayMs,
  STALE_CAPTURING_TAKEOVER_MS,
  type CartHoldDecisionInput,
  type ClaimedCartLineSlice,
  type HoldableSplitShare,
} from "./holdDecision";
import { isCaptureInFlightStatus } from "./holdActions";

const NOW = 1_700_000_000_000;

function makeLine(
  overrides: Partial<ClaimedCartLineSlice> = {},
): ClaimedCartLineSlice {
  return {
    _id: overrides._id ?? "cartItems:1",
    sessionId: overrides.sessionId ?? "tableSessions:1",
    dishId: overrides.dishId ?? "burger-1",
    quantity: overrides.quantity ?? 1,
    requiredOption: overrides.requiredOption ?? { id: "med" },
    extras: overrides.extras ?? [{ id: "cheese" }],
    note: overrides.note ?? "no onions",
    checkoutClaim: overrides.checkoutClaim,
    removalRequest: overrides.removalRequest,
  };
}

function makeCartHoldInput(
  overrides: Partial<CartHoldDecisionInput> = {},
): CartHoldDecisionInput {
  return {
    status: "pending",
    expectedChargePiasters: 25_000,
    authorizedAmountPiasters: 25_000,
    itemCount: 1,
    hasSession: true,
    sessionLive: true,
    payerSeated: true,
    claimedLinesResult: "ok",
    unavailableDishIds: [],
    paymentMethod: "full",
    splitSharesCount: 0,
    nowMs: NOW,
    ...overrides,
  };
}

describe("cart line claim rules", () => {
  it("treats claims as active only before expiresAtMs and blocks only other diners", () => {
    const claim = {
      pendingCheckoutId: "pc:1",
      dinerId: "diner-a",
      expiresAtMs: NOW + CHECKOUT_CLAIM_TTL_MS,
    };
    expect(isClaimActive(claim, NOW)).toBe(true);
    expect(isClaimActive(claim, claim.expiresAtMs)).toBe(false);
    expect(isClaimBlockedByOther(claim, "diner-a", NOW)).toBe(false);
    expect(isClaimBlockedByOther(claim, "diner-b", NOW)).toBe(true);
    expect(isClaimBlockedByOther(claim, "diner-b", claim.expiresAtMs)).toBe(
      false,
    );
  });

  it("verifies claimed lines match exact content, session, and ownership", () => {
    const expected = makeLine();
    const claimed = makeLine({
      checkoutClaim: {
        pendingCheckoutId: "pc:1",
        dinerId: "diner-a",
        expiresAtMs: NOW + 60_000,
      },
    });
    expect(
      evaluateClaimedLines({
        sessionId: "tableSessions:1",
        pendingCheckoutId: "pc:1",
        expectedItems: [expected],
        currentLines: [claimed],
        nowMs: NOW,
      }),
    ).toBe("ok");

    // Quantity edited mid-checkout -> cart_changed
    expect(
      evaluateClaimedLines({
        sessionId: "tableSessions:1",
        pendingCheckoutId: "pc:1",
        expectedItems: [expected],
        currentLines: [makeLine({ quantity: 2 })],
        nowMs: NOW,
      }),
    ).toBe("cart_changed");

    // Deleted line -> cart_changed
    expect(
      evaluateClaimedLines({
        sessionId: "tableSessions:1",
        pendingCheckoutId: "pc:1",
        expectedItems: [expected],
        currentLines: [null],
        nowMs: NOW,
      }),
    ).toBe("cart_changed");

    // Open removal ask -> removal_pending
    expect(
      evaluateClaimedLines({
        sessionId: "tableSessions:1",
        pendingCheckoutId: "pc:1",
        expectedItems: [expected],
        currentLines: [makeLine({ removalRequest: {} })],
        nowMs: NOW,
      }),
    ).toBe("removal_pending");

    // Claimed by a different active checkout -> lines_claimed
    expect(
      evaluateClaimedLines({
        sessionId: "tableSessions:1",
        pendingCheckoutId: "pc:1",
        expectedItems: [expected],
        currentLines: [
          makeLine({
            checkoutClaim: {
              pendingCheckoutId: "pc:other",
              dinerId: "diner-b",
              expiresAtMs: NOW + 60_000,
            },
          }),
        ],
        nowMs: NOW,
      }),
    ).toBe("lines_claimed");
  });
});

describe("decideCartHold", () => {
  it("approves capture for single-payer checkout when all checks pass", () => {
    expect(decideCartHold(makeCartHoldInput())).toEqual({
      kind: "capture",
      amountToCapturePiasters: 25_000,
    });
  });

  it("holds instead of capturing for multi-diner split initiator", () => {
    expect(
      decideCartHold(
        makeCartHoldInput({ paymentMethod: "split", splitSharesCount: 3 }),
      ),
    ).toEqual({ kind: "split_held" });
  });

  it("captures immediately for a 1-person split", () => {
    expect(
      decideCartHold(
        makeCartHoldInput({ paymentMethod: "split", splitSharesCount: 1 }),
      ),
    ).toEqual({ kind: "capture", amountToCapturePiasters: 25_000 });
  });

  it("cancels hold (free) when a dish sold out, bag changed, session closed, payer left, or amount mismatches", () => {
    expect(
      decideCartHold(makeCartHoldInput({ unavailableDishIds: ["dish-86"] })),
    ).toEqual({
      kind: "cancel",
      reason: "sold_out",
      unavailableDishIds: ["dish-86"],
    });
    expect(
      decideCartHold(makeCartHoldInput({ claimedLinesResult: "cart_changed" })),
    ).toEqual({ kind: "cancel", reason: "cart_changed" });
    expect(
      decideCartHold(makeCartHoldInput({ sessionLive: false })),
    ).toEqual({ kind: "cancel", reason: "session_closed" });
    expect(
      decideCartHold(makeCartHoldInput({ payerSeated: false })),
    ).toEqual({ kind: "cancel", reason: "payer_left" });
    expect(
      decideCartHold(makeCartHoldInput({ authorizedAmountPiasters: 20_000 })),
    ).toEqual({ kind: "cancel", reason: "amount_mismatch" });
  });

  it("respects the capturing lock and allows reconcile takeover only after stale threshold", () => {
    expect(
      decideCartHold(
        makeCartHoldInput({
          status: "capturing",
          captureStartedAtMs: NOW - 3000,
          allowStaleCaptureTakeover: true,
        }),
      ),
    ).toEqual({ kind: "already_capturing" });

    expect(
      decideCartHold(
        makeCartHoldInput({
          status: "capturing",
          captureStartedAtMs: NOW - STALE_CAPTURING_TAKEOVER_MS,
          allowStaleCaptureTakeover: true,
        }),
      ),
    ).toEqual({ kind: "capture", amountToCapturePiasters: 25_000 });
  });

  it("returns idempotent terminal states for fulfilled and hold_released", () => {
    expect(
      decideCartHold(makeCartHoldInput({ status: "fulfilled" })),
    ).toEqual({ kind: "already_fulfilled" });
    expect(
      decideCartHold(
        makeCartHoldInput({
          status: "hold_released",
          failureReason: "sold_out",
        }),
      ),
    ).toEqual({ kind: "already_released", reason: "sold_out" });
  });

  it("treats a failed row whose PI now reaches requires_capture like pending (retry with good card)", () => {
    expect(
      decideCartHold(
        makeCartHoldInput({
          status: "failed",
          failureReason: "Your card was declined.",
        }),
      ),
    ).toEqual({ kind: "capture", amountToCapturePiasters: 25_000 });

    expect(
      decideCartHold(
        makeCartHoldInput({
          status: "failed",
          unavailableDishIds: ["dish-86"],
        }),
      ),
    ).toEqual({
      kind: "cancel",
      reason: "sold_out",
      unavailableDishIds: ["dish-86"],
    });
  });

  it("only releases same-diner claims for pending/abandoned checkouts, never authorized or capturing", () => {
    expect(isClaimReleasableBySameDiner(undefined)).toBe(true);
    expect(isClaimReleasableBySameDiner("pending")).toBe(true);
    expect(isClaimReleasableBySameDiner("failed")).toBe(true);
    expect(isClaimReleasableBySameDiner("canceled")).toBe(true);
    expect(isClaimReleasableBySameDiner("hold_released")).toBe(true);
    expect(isClaimReleasableBySameDiner("authorized")).toBe(false);
    expect(isClaimReleasableBySameDiner("capturing")).toBe(false);
    expect(isClaimReleasableBySameDiner("fulfilled")).toBe(false);
  });
});

describe("decideOrderHold & buildOrderHoldCapturePlan", () => {
  const shareA: HoldableSplitShare = {
    dinerId: "a",
    dinerName: "Mona",
    amountPiasters: 10_000,
    paid: true,
    holdStatus: "held",
    authorizedPiasters: 10_000,
    stripePaymentIntentId: "pi_a",
  };
  const shareB: HoldableSplitShare = {
    dinerId: "b",
    dinerName: "Ziad",
    amountPiasters: 10_000,
    paid: false,
  };
  const shareC: HoldableSplitShare = {
    dinerId: "c",
    dinerName: "Omar",
    amountPiasters: 10_000,
    paid: false,
  };

  it("holds middle split share without capturing until 100% covered", () => {
    expect(
      decideOrderHold({
        orderExists: true,
        orderStatus: "new",
        paymentStatus: "unpaid",
        unavailableDishIds: [],
        splitShares: [shareA, shareB, shareC],
        targetSplitDinerIds: ["b"],
        authorizedAmountPiasters: 10_000,
        paymentIntentId: "pi_b",
      }),
    ).toEqual({ kind: "split_held", matchedDinerIds: ["b"] });
  });

  it("triggers capture_split_batch when the final share completes 100%", () => {
    expect(
      decideOrderHold({
        orderExists: true,
        orderStatus: "new",
        paymentStatus: "unpaid",
        unavailableDishIds: [],
        splitShares: [shareA, shareB, shareC],
        targetSplitDinerIds: ["b", "c"],
        authorizedAmountPiasters: 20_000,
        paymentIntentId: "pi_bc",
      }),
    ).toEqual({ kind: "capture_split_batch", matchedDinerIds: ["b", "c"] });
  });

  it("cancels hold (free) if cashier paid, order cancelled, dish sold out, or share changed", () => {
    expect(
      decideOrderHold({
        orderExists: true,
        orderStatus: "new",
        paymentStatus: "paid",
        unavailableDishIds: [],
        nonSplitExpectedPiasters: 10_000,
        authorizedAmountPiasters: 10_000,
        paymentIntentId: "pi_dup",
      }),
    ).toEqual({ kind: "cancel", reason: "already_paid" });

    expect(
      decideOrderHold({
        orderExists: true,
        orderStatus: "cancelled",
        paymentStatus: "unpaid",
        unavailableDishIds: [],
        nonSplitExpectedPiasters: 10_000,
        authorizedAmountPiasters: 10_000,
        paymentIntentId: "pi_canc",
      }),
    ).toEqual({ kind: "cancel", reason: "order_cancelled" });

    expect(
      decideOrderHold({
        orderExists: true,
        orderStatus: "new",
        paymentStatus: "unpaid",
        unavailableDishIds: ["dish-86"],
        splitShares: [shareA, shareB],
        targetSplitDinerIds: ["b"],
        authorizedAmountPiasters: 10_000,
        paymentIntentId: "pi_b",
      }),
    ).toEqual({
      kind: "cancel",
      reason: "sold_out",
      unavailableDishIds: ["dish-86"],
    });

    expect(
      decideOrderHold({
        orderExists: true,
        orderStatus: "new",
        paymentStatus: "unpaid",
        unavailableDishIds: [],
        splitShares: [shareA, { ...shareB, amountPiasters: 12_000 }],
        targetSplitDinerIds: ["b"],
        authorizedAmountPiasters: 10_000,
        paymentIntentId: "pi_b",
      }),
    ).toEqual({ kind: "cancel", reason: "share_changed" });
  });

  it("groups multi-share PIs and supports partial capture or free cancel when shares shrink", () => {
    const plan = buildOrderHoldCapturePlan([
      {
        dinerId: "a",
        dinerName: "Mona",
        amountPiasters: 10_000,
        authorizedPiasters: 10_000,
        refundPiasters: 1500,
        paid: true,
        holdStatus: "held",
        stripePaymentIntentId: "pi_a",
      },
      {
        dinerId: "b",
        dinerName: "Ziad",
        amountPiasters: 10_000,
        authorizedPiasters: 10_000,
        refundPiasters: 500,
        paid: true,
        holdStatus: "capturing",
        stripePaymentIntentId: "pi_bc",
      },
      {
        dinerId: "c",
        dinerName: "Omar",
        amountPiasters: 10_000,
        authorizedPiasters: 10_000,
        paid: true,
        holdStatus: "capturing",
        stripePaymentIntentId: "pi_bc",
      },
      {
        dinerId: "d",
        dinerName: "Sara",
        amountPiasters: 5000,
        authorizedPiasters: 5000,
        refundPiasters: 5000,
        paid: true,
        holdStatus: "held",
        stripePaymentIntentId: "pi_zero",
      },
      {
        dinerId: "cash",
        dinerName: "Cashier",
        amountPiasters: 5000,
        paid: true,
        paidChannel: "cashier",
      },
    ]);

    expect(plan.captures).toEqual([
      {
        paymentIntentId: "pi_a",
        amountToCapturePiasters: 8500,
        authorizedPiasters: 10_000,
        isPartial: true,
      },
      {
        paymentIntentId: "pi_bc",
        amountToCapturePiasters: 19_500,
        authorizedPiasters: 20_000,
        isPartial: true,
      },
    ]);
    expect(plan.cancels).toEqual(["pi_zero"]);
  });

  it("provides plain bilingual hold-release messages and classifies capture errors", () => {
    const claimed = holdReleaseMessage("lines_claimed");
    expect(claimed.errorEn).toContain("tablemate is paying");
    expect(claimed.errorAr.length).toBeGreaterThan(5);

    const soldOut = holdReleaseMessage("sold_out");
    expect(soldOut.errorEn).toContain("not charged");
    expect(soldOut.errorAr).toContain("اتخصم");

    expect(
      classifyStripeCaptureError({ code: "payment_intent_unexpected_state" }),
    ).toBe("unexpected_state");
    expect(classifyStripeCaptureError({ statusCode: 409 })).toBe("retryable");
    expect(
      classifyStripeCaptureError({ type: "StripeIdempotencyError", statusCode: 400 }),
    ).toBe("retryable");
    expect(classifyStripeCaptureError({ statusCode: 503 })).toBe("retryable");
    expect(classifyStripeCaptureError({ statusCode: 400 })).toBe("terminal");

    expect(nextCancelRetryDelayMs(0)).toBe(30_000);
    expect(nextCancelRetryDelayMs(1)).toBe(120_000);
    expect(nextCancelRetryDelayMs(2)).toBe(600_000);
    expect(nextCancelRetryDelayMs(3)).toBeNull();
  });

  it("returns already_capturing no-op for duplicate settle of the same cashier hold, while cancelling a different PI", () => {
    expect(
      decideOrderHold({
        orderExists: true,
        orderStatus: "new",
        paymentStatus: "unpaid",
        captureState: "capturing",
        capturingPaymentIntentId: "pi_same",
        unavailableDishIds: [],
        nonSplitExpectedPiasters: 15_000,
        authorizedAmountPiasters: 15_000,
        paymentIntentId: "pi_same",
      }),
    ).toEqual({ kind: "already_capturing" });

    expect(
      decideOrderHold({
        orderExists: true,
        orderStatus: "new",
        paymentStatus: "unpaid",
        captureState: "capturing",
        capturingPaymentIntentId: "pi_same",
        unavailableDishIds: [],
        nonSplitExpectedPiasters: 15_000,
        authorizedAmountPiasters: 15_000,
        paymentIntentId: "pi_other",
      }),
    ).toEqual({ kind: "cancel", reason: "capture_in_progress" });
  });

  it("cancels uncaptured split holds for free instead of scheduling refunds", () => {
    const waitingSplit = {
      paymentStatus: "unpaid" as const,
      totalPiasters: 40_000,
      stripePaymentIntentId: "pi_hold_a",
      splitShares: [
        {
          dinerId: "d1",
          dinerName: "Mona",
          amountPiasters: 20_000,
          paid: true,
          holdStatus: "held" as const,
          authorizedPiasters: 20_000,
          stripePaymentIntentId: "pi_hold_a",
        },
        {
          dinerId: "d2",
          dinerName: "Ziad",
          amountPiasters: 20_000,
          paid: false,
        },
      ],
    };
    expect(collectCancellableHoldIntents(waitingSplit)).toEqual(["pi_hold_a"]);
    expect(collectRefundablePaymentIntents(waitingSplit)).toEqual([]);
    expect(planOrderCancellationRefund(waitingSplit)).toEqual({
      piIds: [],
      refundStatus: "none",
      expectedRefundCount: undefined,
      refundablePiasters: 0,
    });
  });

  it("plans partial batch-capture rollback with refund for captured, free cancel for held, and cash hand-back for cashier shares", () => {
    const partialRollbackSplit = {
      paymentStatus: "unpaid" as const,
      totalPiasters: 60_000,
      stripePaymentIntentId: "pi_hold_b",
      processedStripePaymentIntentIds: ["pi_cap_a"],
      splitShares: [
        {
          dinerId: "a",
          dinerName: "Mona",
          amountPiasters: 20_000,
          paid: true,
          paidChannel: "card" as const,
          holdStatus: "captured" as const,
          stripePaymentIntentId: "pi_cap_a",
        },
        {
          dinerId: "b",
          dinerName: "Ziad",
          amountPiasters: 20_000,
          paid: true,
          paidChannel: "card" as const,
          holdStatus: "held" as const,
          stripePaymentIntentId: "pi_hold_b",
        },
        {
          dinerId: "c",
          dinerName: "Omar",
          amountPiasters: 20_000,
          paid: true,
          paidChannel: "cashier" as const,
        },
      ],
    };
    expect(collectCancellableHoldIntents(partialRollbackSplit)).toEqual(["pi_hold_b"]);
    expect(planOrderCancellationRefund(partialRollbackSplit)).toEqual({
      piIds: ["pi_cap_a"],
      refundStatus: "pending",
      expectedRefundCount: 1,
      refundablePiasters: 20_000,
    });

    const unpaidCashAndHoldSplit = {
      paymentStatus: "unpaid" as const,
      totalPiasters: 40_000,
      stripePaymentIntentId: "pi_hold_b",
      splitShares: [
        {
          dinerId: "b",
          dinerName: "Ziad",
          amountPiasters: 20_000,
          paid: true,
          paidChannel: "card" as const,
          holdStatus: "held" as const,
          stripePaymentIntentId: "pi_hold_b",
        },
        {
          dinerId: "c",
          dinerName: "Omar",
          amountPiasters: 20_000,
          paid: true,
          paidChannel: "cashier" as const,
        },
      ],
    };
    expect(collectCancellableHoldIntents(unpaidCashAndHoldSplit)).toEqual(["pi_hold_b"]);
    expect(planOrderCancellationRefund(unpaidCashAndHoldSplit)).toEqual({
      piIds: [],
      refundStatus: "manual_cashier",
      expectedRefundCount: undefined,
      refundablePiasters: 0,
    });
  });

  it("gates completeCartCaptureRecord by pendingCheckout status and rejects non-live or split drafts", () => {
    expect(classifyCartCaptureStatus("fulfilled", true, false)).toBe("already_fulfilled");
    expect(classifyCartCaptureStatus("capturing", false, false)).toBe("complete");
    expect(classifyCartCaptureStatus("capturing", false, true)).toBe("split_not_capturable");
    expect(classifyCartCaptureStatus("needs_refund", false, false)).toBe("already_refunding");
    expect(classifyCartCaptureStatus("refunded", false, false)).toBe("already_refunding");
    for (const status of ["hold_released", "failed", "canceled", "pending", "authorized"] as const) {
      expect(classifyCartCaptureStatus(status, false, false)).toBe("reject_and_refund");
    }
    expect(classifyCartCaptureStatus("fulfilled", false, false)).toBe("reject_and_refund");
  });

  it("blocks same-diner edits/counter-orders over authorized or capturing claims, while allowing releasable pending ones", () => {
    const active = { pendingCheckoutId: "pc:1", dinerId: "diner-a", expiresAtMs: NOW + 60_000 };
    const expired = { pendingCheckoutId: "pc:1", dinerId: "diner-a", expiresAtMs: NOW - 1 };
    expect(isClaimBlockingDiner(undefined, "diner-a", "capturing", NOW)).toBe(false);
    expect(isClaimBlockingDiner(expired, "diner-b", "capturing", NOW)).toBe(false);
    expect(isClaimBlockingDiner(active, "diner-b", "pending", NOW)).toBe(true);
    expect(isClaimBlockingDiner(active, undefined, "pending", NOW)).toBe(true);
    expect(isClaimBlockingDiner(active, "diner-a", "pending", NOW)).toBe(false);
    expect(isClaimBlockingDiner(active, "diner-a", "failed", NOW)).toBe(false);
    expect(isClaimBlockingDiner(active, "diner-a", "canceled", NOW)).toBe(false);
    expect(isClaimBlockingDiner(active, "diner-a", "hold_released", NOW)).toBe(false);
    expect(isClaimBlockingDiner(active, "diner-a", "authorized", NOW)).toBe(true);
    expect(isClaimBlockingDiner(active, "diner-a", "capturing", NOW)).toBe(true);
  });

  it("routes settlePendingCheckoutRecord status cleanly: rejects hold_released/canceled, completes capturing, keeps pending legacy", () => {
    expect(classifyPendingSettlementStatus("fulfilled", true)).toBe("already_fulfilled");
    expect(classifyPendingSettlementStatus("capturing", false)).toBe("complete_capture");
    expect(classifyPendingSettlementStatus("needs_refund", false)).toBe("already_refunding");
    expect(classifyPendingSettlementStatus("refunded", false)).toBe("already_refunding");
    expect(classifyPendingSettlementStatus("hold_released", false)).toBe("reject_and_refund");
    expect(classifyPendingSettlementStatus("canceled", false)).toBe("reject_and_refund");
    expect(classifyPendingSettlementStatus("pending", false)).toBe("settle_legacy");
  });

  it("repoints or clears order.stripePaymentIntentId when a reverted capture failure strips it", () => {
    expect(
      nextOrderPrimaryPaymentIntentId("pi_a", "pi_b", [
        { paid: true, stripePaymentIntentId: "pi_a" },
      ]),
    ).toBe("pi_a");
    expect(
      nextOrderPrimaryPaymentIntentId("pi_a", "pi_a", [
        { paid: false },
        { paid: true, stripePaymentIntentId: "pi_b" },
      ]),
    ).toBe("pi_b");
    expect(
      nextOrderPrimaryPaymentIntentId("pi_a", "pi_a", [
        { paid: false },
        { paid: true },
      ]),
    ).toBeUndefined();
    expect(nextOrderPrimaryPaymentIntentId("pi_a", "pi_a", undefined)).toBeUndefined();
  });
});

describe("isCaptureInFlightStatus", () => {
  it("treats processing and requires_capture as a capture still in flight", () => {
    expect(isCaptureInFlightStatus("processing")).toBe(true);
    expect(isCaptureInFlightStatus("requires_capture")).toBe(true);
    expect(isCaptureInFlightStatus("canceled")).toBe(false);
    expect(isCaptureInFlightStatus("requires_payment_method")).toBe(false);
  });
});
