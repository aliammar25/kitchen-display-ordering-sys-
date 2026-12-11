/** Tests for Admin Order Row. */
import { describe, expect, it } from "vitest";
import { resolveAdminOrderPrimaryAction } from "./AdminOrderRow";

describe("resolveAdminOrderPrimaryAction", () => {
  it("switches unpaid counter holds with left-guest or sold-out items to Open in Cashier", () => {
    expect(
      resolveAdminOrderPrimaryAction(
        { status: "new", paymentStatus: "unpaid" },
        true,
      ),
    ).toBe("open_cashier");

    expect(
      resolveAdminOrderPrimaryAction(
        { status: "new", paymentStatus: "unpaid" },
        false,
      ),
    ).toBe("mark_paid");
  });

  it("shows Retry refund only for cancelled orders with failed refunds", () => {
    expect(
      resolveAdminOrderPrimaryAction(
        { status: "cancelled", paymentStatus: "paid", refundStatus: "failed" },
        false,
      ),
    ).toBe("retry_refund");

    expect(
      resolveAdminOrderPrimaryAction(
        { status: "cancelled", paymentStatus: "paid", refundStatus: "pending" },
        false,
      ),
    ).toBe("none");

    expect(
      resolveAdminOrderPrimaryAction(
        {
          status: "cancelled",
          paymentStatus: "paid",
          refundStatus: "manual_cashier",
        },
        false,
      ),
    ).toBe("none");

    expect(
      resolveAdminOrderPrimaryAction(
        { status: "firing", paymentStatus: "paid" },
        true,
      ),
    ).toBe("none");
  });
});
