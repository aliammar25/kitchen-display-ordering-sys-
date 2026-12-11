import { describe, expect, it } from "vitest";
import {
  adminDeleteBlockReason,
  hasLeftoverCaptureFields,
  isOrderMidCapture,
  isPaymentIntentCoveredByOrderCancellation,
  settledCaptureStateCleanup,
} from "./orderLifecycleRules";
import {
  collectRefundablePaymentIntents,
  computeOrderRefundOutcomePatch,
  computeRefundablePiasters,
  KITCHEN_ACK_TIMEOUT_MS,
  kitchenWaitAlert,
  planOrderCancellationRefund,
  SERVICE_CLOSE_AUTO_SERVE_MS,
  shouldAutoServeStaleCookingOrder,
  shouldCancelStaleNewOrder,
  UNPAID_HOLD_TIMEOUT_MS,
} from "./orderLifecycle";

describe("orderLifecycle pure rules", () => {
  it("exports the canonical timeout windows", () => {
    expect(KITCHEN_ACK_TIMEOUT_MS).toBe(45 * 60 * 1000);
    expect(UNPAID_HOLD_TIMEOUT_MS).toBe(20 * 60 * 1000);
    expect(SERVICE_CLOSE_AUTO_SERVE_MS).toBe(3 * 60 * 60 * 1000);
  });

  it("collects deduplicated Stripe PIs and excludes doubleCollectionPaymentIntentId", () => {
    expect(
      collectRefundablePaymentIntents({
        stripePaymentIntentId: "pi_main",
        processedStripePaymentIntentIds: ["pi_main", "pi_dup", "pi_extra"],
        doubleCollectionPaymentIntentId: "pi_dup",
        splitShares: [
          {
            dinerId: "d1",
            dinerName: "Nadine",
            amountPiasters: 15_000,
            paid: true,
            stripePaymentIntentId: "pi_main",
          },
          {
            dinerId: "d2",
            dinerName: "Ziad",
            amountPiasters: 15_000,
            paid: true,
            stripePaymentIntentId: "pi_split_2",
          },
          {
            dinerId: "d3",
            dinerName: "Omar",
            amountPiasters: 15_000,
            paid: false,
          },
        ],
      }),
    ).toEqual(["pi_main", "pi_extra", "pi_split_2"]);
  });

  it("ignores cashier-paid split shares and empty PIs", () => {
    expect(
      collectRefundablePaymentIntents({
        stripePaymentIntentId: undefined,
        processedStripePaymentIntentIds: [],
        splitShares: [
          {
            dinerId: "d1",
            dinerName: "Nadine",
            amountPiasters: 20_000,
            paid: true,
            paidChannel: "cashier",
          },
        ],
      }),
    ).toEqual([]);
  });

  it("does not auto-serve a plate recalled for a remake", () => {
    const createdAtMs = Date.UTC(2026, 11, 12, 16, 0);
    const now = createdAtMs + SERVICE_CLOSE_AUTO_SERVE_MS + 60_000;
    const order = { status: "firing" as const, paymentStatus: "paid" as const, createdAtMs };
    expect(shouldAutoServeStaleCookingOrder(order, now)).toBe(true);
    expect(shouldAutoServeStaleCookingOrder({ ...order, recalledAtMs: now - 5 * 60_000 }, now)).toBe(false);
  });

  it("counts only the card shares of a fully paid card-and-cash split", () => {
    expect(
      computeRefundablePiasters({
        paymentStatus: "paid",
        totalPiasters: 40_000,
        splitShares: [
          { dinerId: "d1", dinerName: "Nadine", amountPiasters: 20_000, paid: true, stripePaymentIntentId: "pi_1" },
          { dinerId: "d2", dinerName: "Ziad", amountPiasters: 20_000, paid: true, paidChannel: "cashier" },
        ],
      }),
    ).toBe(20_000);
  });

  it("leaves out what was already refunded to a card when dishes came out", () => {
    expect(
      computeRefundablePiasters({
        paymentStatus: "paid",
        totalPiasters: 22_000,
        splitShares: [
          { dinerId: "d1", dinerName: "Nadine", amountPiasters: 12_000, paid: true, stripePaymentIntentId: "pi_1", refundPiasters: 1000 },
          { dinerId: "d2", dinerName: "Ziad", amountPiasters: 12_000, paid: true, stripePaymentIntentId: "pi_2", refundPiasters: 1000 },
        ],
      }),
    ).toBe(22_000);
  });

  it("computes refundable piasters for full paid orders and partial split checks", () => {
    expect(
      computeRefundablePiasters({
        paymentStatus: "paid",
        totalPiasters: 33_000,
      }),
    ).toBe(33_000);

    expect(
      computeRefundablePiasters({
        paymentStatus: "unpaid",
        totalPiasters: 60_000,
        splitShares: [
          {
            dinerId: "d1",
            dinerName: "Nadine",
            amountPiasters: 20_000,
            paid: true,
            stripePaymentIntentId: "pi_1",
          },
          {
            dinerId: "d2",
            dinerName: "Ziad",
            amountPiasters: 20_000,
            paid: true,
            paidChannel: "cashier",
          },
          {
            dinerId: "d3",
            dinerName: "Omar",
            amountPiasters: 20_000,
            paid: false,
          },
        ],
      }),
    ).toBe(20_000);
  });

  it("plans cancellation refund status across Stripe, partial split, cashier cash, and unpaid holds", () => {
    expect(
      planOrderCancellationRefund({
        paymentStatus: "paid",
        totalPiasters: 33_000,
        stripePaymentIntentId: "pi_1",
      }),
    ).toEqual({
      piIds: ["pi_1"],
      refundStatus: "pending",
      expectedRefundCount: 1,
      refundablePiasters: 33_000,
    });

    expect(
      planOrderCancellationRefund({
        paymentStatus: "paid",
        totalPiasters: 40_000,
        splitShares: [
          {
            dinerId: "d1",
            dinerName: "A",
            amountPiasters: 20_000,
            paid: true,
            stripePaymentIntentId: "pi_a",
          },
          {
            dinerId: "d2",
            dinerName: "B",
            amountPiasters: 20_000,
            paid: true,
            stripePaymentIntentId: "pi_b",
          },
        ],
      }),
    ).toEqual({
      piIds: ["pi_a", "pi_b"],
      refundStatus: "pending",
      expectedRefundCount: 2,
      refundablePiasters: 40_000,
    });

    expect(
      planOrderCancellationRefund({
        paymentStatus: "paid",
        totalPiasters: 25_000,
      }),
    ).toEqual({
      piIds: [],
      refundStatus: "manual_cashier",
      expectedRefundCount: undefined,
      refundablePiasters: 25_000,
    });

    expect(
      planOrderCancellationRefund({
        paymentStatus: "unpaid",
        totalPiasters: 25_000,
      }),
    ).toEqual({
      piIds: [],
      refundStatus: "none",
      expectedRefundCount: undefined,
      refundablePiasters: 0,
    });
  });

  it("tracks single and multi-PI Stripe refund completion and error states", () => {
    const firstSharePatch = computeOrderRefundOutcomePatch(
      {
        paymentStatus: "paid",
        totalPiasters: 40_000,
        expectedRefundCount: 2,
        refundIds: [],
      },
      {
        paymentIntentId: "pi_a",
        ok: true,
        refundId: "re_1",
        now: 1000,
      },
    );
    expect(firstSharePatch).toEqual({
      refundId: "re_1",
      refundIds: ["re_1"],
      refundStatus: "pending",
    });

    const secondSharePatch = computeOrderRefundOutcomePatch(
      {
        paymentStatus: "paid",
        totalPiasters: 40_000,
        expectedRefundCount: 2,
        refundId: "re_1",
        refundIds: ["re_1"],
      },
      {
        paymentIntentId: "pi_b",
        ok: true,
        refundId: "re_2",
        now: 2000,
      },
    );
    expect(secondSharePatch).toEqual({
      refundId: "re_2",
      refundIds: ["re_1", "re_2"],
      refundStatus: "succeeded",
      refundedAtMs: 2000,
      refundedPiasters: 40_000,
      refundError: undefined,
    });

    expect(
      computeOrderRefundOutcomePatch(
        {
          paymentStatus: "paid",
          totalPiasters: 33_000,
          expectedRefundCount: 1,
        },
        {
          paymentIntentId: "pi_already",
          ok: true,
          refundStatus: "already_refunded",
          now: 3000,
        },
      ).refundStatus,
    ).toBe("succeeded");

    expect(
      computeOrderRefundOutcomePatch(
        { paymentStatus: "paid", totalPiasters: 33_000 },
        {
          paymentIntentId: "pi_err",
          ok: false,
          refundStatus: "retrying",
          errorDetail: "Rate limited",
          now: 4000,
        },
      ),
    ).toEqual({
      refundStatus: "pending",
      refundError: "Rate limited",
    });

    // Sibling split PI succeeding must NOT downgrade an already-failed refund back to pending
    expect(
      computeOrderRefundOutcomePatch(
        {
          paymentStatus: "paid",
          totalPiasters: 40_000,
          expectedRefundCount: 2,
          refundIds: [],
          refundStatus: "failed",
        },
        {
          paymentIntentId: "pi_b",
          ok: true,
          refundId: "re_b",
          now: 5000,
        },
      ),
    ).toEqual({
      refundId: "re_b",
      refundIds: ["re_b"],
      refundStatus: "failed",
    });

    // Stripe refund returned as "pending" must stay pending (not prematurely marked succeeded)
    expect(
      computeOrderRefundOutcomePatch(
        {
          paymentStatus: "paid",
          totalPiasters: 33_000,
          expectedRefundCount: 1,
          refundIds: [],
        },
        {
          paymentIntentId: "pi_pending",
          ok: true,
          refundId: "re_pending",
          refundStatus: "pending",
          now: 6000,
        },
      ),
    ).toEqual({
      refundId: "re_pending",
      refundStatus: "pending",
    });

    // Stripe refund returned as terminal "failed" or "canceled" marks failed
    expect(
      computeOrderRefundOutcomePatch(
        {
          paymentStatus: "paid",
          totalPiasters: 33_000,
          expectedRefundCount: 1,
          refundIds: [],
        },
        {
          paymentIntentId: "pi_canceled",
          ok: true,
          refundId: "re_canceled",
          refundStatus: "canceled",
          errorDetail: "Refund canceled by issuer",
          now: 7000,
        },
      ),
    ).toEqual({
      refundStatus: "failed",
      refundError: "Refund canceled by issuer",
    });

    expect(
      computeOrderRefundOutcomePatch(
        { paymentStatus: "paid", totalPiasters: 33_000 },
        {
          paymentIntentId: "pi_err",
          ok: false,
          refundStatus: "failed",
          errorDetail: "Charge disputed",
          now: 5000,
        },
      ),
    ).toEqual({
      refundStatus: "failed",
      refundError: "Charge disputed",
    });
  });

  it("classifies stale new orders across kitchen timeout, unpaid timeout, and Cairo service close", () => {
    const dinnerStart = Date.parse("2026-12-05T21:00:00+02:00");
    expect(
      shouldCancelStaleNewOrder(
        { status: "new", paymentStatus: "paid", createdAtMs: dinnerStart },
        dinnerStart + 44 * 60 * 1000,
      ),
    ).toBeNull();
    expect(
      shouldCancelStaleNewOrder(
        { status: "new", paymentStatus: "paid", createdAtMs: dinnerStart },
        dinnerStart + 45 * 60 * 1000,
      ),
    ).toBe("kitchen_timeout");

    expect(
      shouldCancelStaleNewOrder(
        { status: "new", paymentStatus: "unpaid", createdAtMs: dinnerStart },
        dinnerStart + 19 * 60 * 1000,
      ),
    ).toBeNull();
    expect(
      shouldCancelStaleNewOrder(
        { status: "new", paymentStatus: "unpaid", createdAtMs: dinnerStart },
        dinnerStart + 20 * 60 * 1000,
      ),
    ).toBe("unpaid_timeout");
    // A recalculated split gets a later pay-by time, and the sweeper honours it.
    expect(
      shouldCancelStaleNewOrder(
        { status: "new", paymentStatus: "unpaid", createdAtMs: dinnerStart, payByMs: dinnerStart + 28 * 60 * 1000 },
        dinnerStart + 25 * 60 * 1000,
      ),
    ).toBeNull();
    // The kitchen's 45 minutes start when the last share is paid.
    expect(
      shouldCancelStaleNewOrder(
        { status: "new", paymentStatus: "paid", createdAtMs: dinnerStart, paidAtMs: dinnerStart + 15 * 60 * 1000 },
        dinnerStart + 50 * 60 * 1000,
      ),
    ).toBeNull();

    // Production incident case: 12:30 AM Cairo order checked after 01:30 AM Cairo grace end
    const lateNightOrderMs = Date.parse("2026-12-06T00:30:00+02:00");
    const afterCloseMs = Date.parse("2026-12-06T01:35:00+02:00");
    expect(
      shouldCancelStaleNewOrder(
        { status: "new", paymentStatus: "paid", createdAtMs: lateNightOrderMs },
        afterCloseMs,
      ),
    ).toBe("service_close");
  });

  it("auto-serves stale cooking orders across service close or 3h safety window", () => {
    const eveningMs = Date.parse("2026-12-05T19:00:00+02:00");
    expect(
      shouldAutoServeStaleCookingOrder(
        { status: "firing", paymentStatus: "paid", createdAtMs: eveningMs },
        eveningMs + 2 * 60 * 60 * 1000,
      ),
    ).toBe(false);
    expect(
      shouldAutoServeStaleCookingOrder(
        { status: "ready", paymentStatus: "paid", createdAtMs: eveningMs },
        eveningMs + 3 * 60 * 60 * 1000,
      ),
    ).toBe(true);
    expect(
      shouldAutoServeStaleCookingOrder(
        {
          status: "firing",
          paymentStatus: "paid",
          createdAtMs: Date.parse("2026-12-06T00:30:00+02:00"),
        },
        Date.parse("2026-12-06T01:35:00+02:00"),
      ),
    ).toBe(true);
    expect(
      shouldAutoServeStaleCookingOrder(
        { status: "new", paymentStatus: "paid", createdAtMs: eveningMs },
        eveningMs + 4 * 60 * 60 * 1000,
      ),
    ).toBe(false);
  });

  it("keeps the cash hand-back note when the card part of a split is refunded", () => {
    const cashNote = "Hand back 50.00 EGP in cash at the counter (the cash part of this split).";
    const order = { paymentStatus: "paid" as const, totalPiasters: 10_000, expectedRefundCount: 1, refundIds: [], refundError: cashNote };
    const done = computeOrderRefundOutcomePatch(order, { paymentIntentId: "pi_a", ok: true, refundId: "re_1", now: 1 });
    expect(done.refundError).toBe(cashNote);
    const failed = computeOrderRefundOutcomePatch(order, { paymentIntentId: "pi_a", ok: false, errorDetail: "card expired", now: 1 });
    expect(failed.refundError).toBe(`${cashNote} | card expired`);
  });

  it("nudges untouched paid tickets at 15 and 30 minutes, before the 45-minute cancel", () => {
    const start = Date.parse("2026-12-05T21:00:00+02:00");
    const paidNew = { status: "new" as const, paymentStatus: "paid" as const, createdAtMs: start };
    expect(kitchenWaitAlert(paidNew, start + 14 * 60_000)).toBe("none");
    expect(kitchenWaitAlert(paidNew, start + 15 * 60_000)).toBe("late_15");
    expect(kitchenWaitAlert(paidNew, start + 29 * 60_000)).toBe("late_15");
    expect(kitchenWaitAlert(paidNew, start + 30 * 60_000)).toBe("late_30");
    expect(kitchenWaitAlert(paidNew, start + 44 * 60_000)).toBe("late_30");
    // A split's wait starts when its last share is paid, not when it was ordered.
    const split = { ...paidNew, paidAtMs: start + 20 * 60_000 };
    expect(kitchenWaitAlert(split, start + 34 * 60_000)).toBe("none");
    expect(kitchenWaitAlert(split, start + 50 * 60_000)).toBe("late_30");
    // Touched or unpaid tickets are never nudged.
    expect(kitchenWaitAlert({ ...paidNew, status: "firing" as const }, start + 60 * 60_000)).toBe("none");
    expect(kitchenWaitAlert({ ...paidNew, paymentStatus: "unpaid" as const }, start + 60 * 60_000)).toBe("none");
  });

  it("clears capturing fields when an order settles to paid", () => {
    const capturingOrder = {
      captureState: "capturing" as const,
      capturingPaymentIntentId: "pi_counter",
      pendingTipPercent: 10 as const,
      pendingTipPiasters: 1500,
    };
    expect(hasLeftoverCaptureFields(capturingOrder)).toBe(true);
    expect(settledCaptureStateCleanup(capturingOrder)).toEqual({
      captureState: "captured",
      capturingPaymentIntentId: undefined,
      pendingTipPercent: undefined,
      pendingTipPiasters: undefined,
    });
    expect(hasLeftoverCaptureFields({ captureState: "captured" })).toBe(false);
    expect(settledCaptureStateCleanup({ captureState: undefined })).toEqual({
      captureState: undefined,
      capturingPaymentIntentId: undefined,
      pendingTipPercent: undefined,
      pendingTipPiasters: undefined,
    });
  });

  it("identifies whether a PI on a cancelled split was already refunded or still needs a conflict refund", () => {
    const cancelledSplit = {
      paymentStatus: "unpaid" as const,
      stripePaymentIntentId: "pi_3",
      processedStripePaymentIntentIds: ["pi_1"],
      doubleCollectionPaymentIntentId: "pi_dup",
      splitShares: [
        { dinerId: "a", dinerName: "A", amountPiasters: 10_000, paid: true, holdStatus: "captured" as const, stripePaymentIntentId: "pi_1" },
        { dinerId: "b", dinerName: "B", amountPiasters: 10_000, paid: true, holdStatus: "released" as const, stripePaymentIntentId: "pi_2" },
        { dinerId: "c", dinerName: "C", amountPiasters: 10_000, paid: true, holdStatus: "released" as const, stripePaymentIntentId: "pi_3" },
      ],
    };
    expect(isPaymentIntentCoveredByOrderCancellation(cancelledSplit, "pi_1")).toBe(true);
    expect(isPaymentIntentCoveredByOrderCancellation(cancelledSplit, "pi_dup")).toBe(true);
    // Released holds were not refunded on cancel (even if stored as primary stripePaymentIntentId):
    // if a concurrent reconcile captured pi_3, it must go to conflict refund.
    expect(isPaymentIntentCoveredByOrderCancellation(cancelledSplit, "pi_3")).toBe(false);
    expect(isPaymentIntentCoveredByOrderCancellation(cancelledSplit, "pi_2")).toBe(false);
    expect(isPaymentIntentCoveredByOrderCancellation(cancelledSplit, "pi_other")).toBe(false);
    // A legacy paid order cancelled without processedStripePaymentIntentIds was still refunded via stripePaymentIntentId.
    expect(
      isPaymentIntentCoveredByOrderCancellation(
        { paymentStatus: "paid", stripePaymentIntentId: "pi_legacy" },
        "pi_legacy",
      ),
    ).toBe(true);
  });

  it("blocks adminDeleteOrder on capturing orders and unpaid orders with card holds", () => {
    expect(
      adminDeleteBlockReason({
        status: "new",
        paymentStatus: "unpaid",
        captureState: "capturing",
        capturingPaymentIntentId: "pi_cap",
      }),
    ).toBe("capturing");
    expect(
      adminDeleteBlockReason({
        status: "new",
        paymentStatus: "unpaid",
        splitShares: [
          {
            dinerId: "a",
            dinerName: "A",
            amountPiasters: 30_000,
            paid: true,
            holdStatus: "held",
            stripePaymentIntentId: "pi_hold_a",
          },
          { dinerId: "b", dinerName: "B", amountPiasters: 30_000, paid: false },
        ],
      }),
    ).toBe("card_money_open");
    expect(adminDeleteBlockReason({ status: "new", paymentStatus: "paid" })).toBe("paid");
    expect(adminDeleteBlockReason({ status: "new", paymentStatus: "unpaid" })).toBeNull();
    expect(
      adminDeleteBlockReason({
        status: "cancelled",
        paymentStatus: "unpaid",
        stripePaymentIntentId: "pi_cancelled",
      }),
    ).toBeNull();
  });

  it("identifies orders that are actively mid-capture", () => {
    expect(isOrderMidCapture({ status: "new", captureState: "capturing" })).toBe(true);
    expect(isOrderMidCapture({ status: "new", captureState: "captured" })).toBe(false);
    expect(isOrderMidCapture({ status: "new", captureState: undefined })).toBe(false);
    expect(isOrderMidCapture({ status: "cancelled", captureState: "capturing" })).toBe(false);
    expect(isOrderMidCapture({ status: "served", captureState: "capturing" })).toBe(false);
  });
});
