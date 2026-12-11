import { describe, expect, it } from "vitest";
import { mergeStaffAndRecentMembers, STAFF_LIST_ROLES } from "./admin";
import { planAdminRefundRetry } from "./lib/orders/adminOrderMutations";
import {
  buildCashierReceiptsBoard,
  cancelledOrderNeedsCashierAction,
  type CashierCancelledOrderSlice,
} from "./lib/orders/orderQueries";
import { wholeRefundIdempotencyKey } from "./lib/payments/stripeRefunds";

describe("admin staff listing (floor role coverage)", () => {
  it("always queries floor staff alongside admin, kitchen, and cashier", () => {
    expect(STAFF_LIST_ROLES).toContain("floor");
    expect(STAFF_LIST_ROLES).toEqual(["admin", "kitchen", "floor", "cashier"]);
  });

  it("keeps floor staff visible even when 150+ newer customers fill recentMembers", () => {
    const floorMember = { _id: "m_floor_1", role: "floor" };
    const adminMember = { _id: "m_admin_1", role: "admin" };
    const deletedFloor = {
      _id: "m_floor_del",
      role: "floor",
      deletedAtMs: 1000,
    };
    const recentCustomers = Array.from({ length: 150 }, (_, idx) => ({
      _id: `m_cust_${idx}`,
      role: "customer",
    }));

    const merged = mergeStaffAndRecentMembers(
      [[adminMember], [], [floorMember, deletedFloor], []],
      [...recentCustomers, floorMember],
    );

    expect(merged.map((m) => m._id)).toContain("m_floor_1");
    expect(merged.map((m) => m._id)).not.toContain("m_floor_del");
    expect(merged.filter((m) => m._id === "m_floor_1")).toHaveLength(1);
    expect(merged).toHaveLength(152);
  });
});

describe("cashier receipts board (cancelled orders needing staff action)", () => {
  const dayStart = 1_700_000_000_000;

  it("identifies cancelled orders that need cashier/staff action", () => {
    expect(
      cancelledOrderNeedsCashierAction({
        status: "cancelled",
        paymentStatus: "paid",
        totalPiasters: 15_000,
        refundStatus: "manual_cashier",
        createdAtMs: dayStart + 1000,
      }),
    ).toBe(true);
    expect(
      cancelledOrderNeedsCashierAction({
        status: "cancelled",
        paymentStatus: "paid",
        totalPiasters: 15_000,
        refundStatus: "failed",
        createdAtMs: dayStart + 1000,
      }),
    ).toBe(true);
    expect(
      cancelledOrderNeedsCashierAction({
        status: "cancelled",
        paymentStatus: "paid",
        totalPiasters: 15_000,
        refundStatus: "succeeded",
        refundError: "Hand back 50.00 EGP in cash at the counter (the cash part of this split).",
        createdAtMs: dayStart + 1000,
      }),
    ).toBe(true);
    expect(
      cancelledOrderNeedsCashierAction({
        status: "cancelled",
        paymentStatus: "unpaid",
        totalPiasters: 15_000,
        refundStatus: "none",
        doubleCollectionAlert: true,
        createdAtMs: dayStart + 1000,
      }),
    ).toBe(true);
    expect(
      cancelledOrderNeedsCashierAction({
        status: "cancelled",
        paymentStatus: "paid",
        totalPiasters: 15_000,
        refundStatus: "succeeded",
        stripePaymentIntentId: "pi_ok",
        createdAtMs: dayStart + 1000,
      }),
    ).toBe(false);
    expect(
      cancelledOrderNeedsCashierAction({
        status: "served",
        paymentStatus: "paid",
        totalPiasters: 15_000,
        refundStatus: "failed",
        createdAtMs: dayStart + 1000,
      }),
    ).toBe(false);
  });

  it("includes today's cancelled refund-action orders without counting them in daily totals", () => {
    type TestOrder = CashierCancelledOrderSlice & { readonly _id: string };
    const activePaid: TestOrder = {
      _id: "o_paid",
      status: "served",
      paymentStatus: "paid",
      totalPiasters: 25_000,
      paidAtMs: dayStart + 5000,
      createdAtMs: dayStart + 4000,
    };
    const cancelledCash: TestOrder = {
      _id: "o_cash_void",
      status: "cancelled",
      paymentStatus: "paid",
      totalPiasters: 12_000,
      refundStatus: "manual_cashier",
      paidAtMs: dayStart + 3000,
      cancelledAtMs: dayStart + 6000,
      createdAtMs: dayStart + 2000,
    };
    const cancelledUnpaidSplit: TestOrder = {
      _id: "o_split_void",
      status: "cancelled",
      paymentStatus: "unpaid",
      totalPiasters: 30_000,
      refundStatus: "failed",
      refundError: "Stripe 500",
      cancelledAtMs: dayStart + 8000,
      createdAtMs: dayStart + 1000,
    };
    const yesterdayCancelled: TestOrder = {
      _id: "o_old_void",
      status: "cancelled",
      paymentStatus: "paid",
      totalPiasters: 18_000,
      refundStatus: "manual_cashier",
      cancelledAtMs: dayStart - 10_000,
      createdAtMs: dayStart - 20_000,
    };
    const cleanCancelledCard: TestOrder = {
      _id: "o_clean_card_void",
      status: "cancelled",
      paymentStatus: "paid",
      totalPiasters: 14_000,
      refundStatus: "succeeded",
      stripePaymentIntentId: "pi_clean",
      paidAtMs: dayStart + 2000,
      cancelledAtMs: dayStart + 7000,
      createdAtMs: dayStart + 1500,
    };

    const board = buildCashierReceiptsBoard({
      todayPaidRows: [activePaid, cancelledCash, cleanCancelledCard],
      recentCancelledRows: [
        cancelledCash,
        cancelledUnpaidSplit,
        yesterdayCancelled,
        cleanCancelledCard,
      ],
      serviceDayStartMs: dayStart,
    });

    expect(board.todayPaidCount).toBe(1);
    expect(board.todayCollectedPiasters).toBe(25_000);
    expect(board.orders.map((o) => o._id)).toEqual([
      "o_split_void",
      "o_cash_void",
      "o_paid",
    ]);
  });
});

describe("admin failed-refund retry planning", () => {
  it("uses the exact same idempotency key format as the original refund", () => {
    expect(wholeRefundIdempotencyKey("pi_123")).toBe("auto-refund-pi_123");
  });

  it("refuses orders that are not cancelled, not failed, or have no card PIs", () => {
    expect(
      planAdminRefundRetry({
        status: "new",
        refundStatus: "failed",
        expectedRefundCount: 1,
        stripePaymentIntentId: "pi_1",
      }),
    ).toEqual({ ok: false, reason: "not_cancelled" });

    expect(
      planAdminRefundRetry({
        status: "cancelled",
        refundStatus: "succeeded",
        expectedRefundCount: 1,
        stripePaymentIntentId: "pi_1",
      }),
    ).toEqual({ ok: false, reason: "not_failed" });

    expect(
      planAdminRefundRetry({
        status: "cancelled",
        refundStatus: "failed",
        expectedRefundCount: undefined,
      }),
    ).toEqual({ ok: false, reason: "no_card_payment" });
  });

  it("retries only unconfirmed PIs on a partially-refunded split order", () => {
    const plan = planAdminRefundRetry(
      {
        status: "cancelled",
        refundStatus: "failed",
        expectedRefundCount: 2,
        paymentStatus: "paid",
        splitShares: [
          {
            dinerId: "a",
            dinerName: "A",
            amountPiasters: 10_000,
            paid: true,
            holdStatus: "captured",
            stripePaymentIntentId: "pi_a",
          },
          {
            dinerId: "b",
            dinerName: "B",
            amountPiasters: 10_000,
            paid: true,
            holdStatus: "captured",
            stripePaymentIntentId: "pi_b",
          },
        ],
      },
      new Set(["pi_a"]),
    );

    expect(plan).toEqual({
      ok: true,
      piIdsToRetry: ["pi_b"],
      expectedRefundCount: 2,
    });
  });
});
