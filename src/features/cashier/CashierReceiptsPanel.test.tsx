/** Tests for Cashier Receipts Panel. */
import { describe, expect, it } from "vitest";
import type { KitchenOrder } from "@/domain/contracts";
import {
  cashHandbackPiasters,
  getCashierRefundInstruction,
} from "./CashierReceiptsPanel";

function baseCancelledOrder(
  overrides: Partial<KitchenOrder> = {},
): KitchenOrder {
  return {
    id: "KR-REF001",
    tableNumber: "5",
    guestName: "Salma",
    status: "cancelled",
    createdAtMs: 1_700_000_000_000,
    totalPiasters: 24_000,
    paymentMethod: "full",
    paymentStatus: "paid",
    paidChannel: "cashier",
    items: [],
    ...overrides,
  };
}

describe("CashierReceiptsPanel refund instructions", () => {
  it("computes cash hand-back for full counter orders and mixed split shares", () => {
    expect(
      cashHandbackPiasters(baseCancelledOrder({ totalPiasters: 24_000 })),
    ).toBe(24_000);

    expect(
      cashHandbackPiasters(
        baseCancelledOrder({
          paymentStatus: "unpaid",
          splitShares: [
            {
              dinerId: "d1",
              dinerName: "Ali",
              amountPiasters: 12_000,
              paid: true,
              paidChannel: "cashier",
            },
            {
              dinerId: "d2",
              dinerName: "Mona",
              amountPiasters: 12_000,
              paid: true,
              paidChannel: "card",
              stripePaymentIntentId: "pi_2",
            },
          ],
        }),
      ),
    ).toBe(12_000);
  });

  it("shows cash hand-back instruction for manual_cashier cancelled orders", () => {
    const order = baseCancelledOrder({ refundStatus: "manual_cashier" });
    const en = getCashierRefundInstruction(order, "en");
    const ar = getCashierRefundInstruction(order, "ar");

    expect(en?.tone).toBe("warning");
    expect(en?.text).toContain("Cash refund at counter");
    expect(en?.text).toContain("240");
    expect(ar?.tone).toBe("warning");
    expect(ar?.text).toContain("استرجاع كاش عند الكاشير");
    expect(ar?.text).toContain("240");
  });

  it("surfaces refundError detail and fallback copy for failed card refunds", () => {
    const withError = baseCancelledOrder({
      paidChannel: "card",
      stripePaymentIntentId: "pi_fail",
      refundStatus: "failed",
      refundError: "Stripe 503 service unavailable",
    });
    expect(getCashierRefundInstruction(withError, "en")).toEqual({
      tone: "danger",
      text: "Refund needs staff:",
      rawDetail: "Stripe 503 service unavailable",
    });

    const withoutError = baseCancelledOrder({
      paidChannel: "card",
      stripePaymentIntentId: "pi_fail2",
      refundStatus: "failed",
    });
    expect(getCashierRefundInstruction(withoutError, "en")?.text).toContain(
      "retry from Admin or Stripe",
    );
    expect(getCashierRefundInstruction(withoutError, "ar")?.text).toContain(
      "أعد المحاولة من الإدارة أو Stripe",
    );
  });

  it("returns null for normal paid orders with no refund error", () => {
    expect(
      getCashierRefundInstruction(
        baseCancelledOrder({ status: "served", refundStatus: undefined }),
        "en",
      ),
    ).toBeNull();
  });
});
