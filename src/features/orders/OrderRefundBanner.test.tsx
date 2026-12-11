/** Tests for Order Refund Banner. */
import { describe, expect, it } from "vitest";
import type { KitchenOrder } from "@/domain/contracts";
import { formatEgp } from "@/domain/money";
import { getRefundBannerMeta } from "./OrderRefundBanner";

describe("getRefundBannerMeta", () => {
  it("uses the safe refund amount when processor identifiers are unavailable", () => {
    const order: KitchenOrder = {
      id: "KR-TEST12",
      tableNumber: "12",
      guestName: "Omar",
      status: "cancelled",
      createdAtMs: 1,
      totalPiasters: 4000,
      paymentMethod: "full",
      paymentStatus: "paid",
      refundStatus: "pending",
      refundAmountPiasters: 2500,
      items: [],
    };

    const banner = getRefundBannerMeta(order, false, "en");

    expect(banner.status).toBe("pending");
    expect(banner.title).toContain(formatEgp(2500, "en"));
  });

  it("tells a card guest plainly that the kitchen timeout refunded their card", () => {
    const order: KitchenOrder = {
      id: "KR-TIME1",
      tableNumber: "4",
      guestName: "Mona",
      status: "cancelled",
      createdAtMs: 1,
      totalPiasters: 9000,
      paymentMethod: "full",
      paymentStatus: "paid",
      refundStatus: "succeeded",
      stripePaymentIntentId: "pi_1",
      cancellationCode: "kitchen_timeout",
      items: [],
    };

    expect(getRefundBannerMeta(order, false, "en").description).toBe(
      "The kitchen didn't start your order in time, so we cancelled it and refunded your card. Show this screen to our staff.",
    );
    expect(getRefundBannerMeta(order, true, "ar").description).toBe(
      "المطبخ ما بدأش طلبك في الوقت، فألغيناه ورجعنا المبلغ على كارتك. اعرض الشاشة دي لطاقم الصالة.",
    );
  });

  it("sends a cash guest to the cashier instead of promising a card refund", () => {
    const order: KitchenOrder = {
      id: "KR-TIME2",
      tableNumber: "4",
      guestName: "Mona",
      status: "cancelled",
      createdAtMs: 1,
      totalPiasters: 9000,
      paymentMethod: "full",
      paymentStatus: "paid",
      paidChannel: "cashier",
      cancellationCode: "kitchen_timeout",
      items: [],
    };

    const banner = getRefundBannerMeta(order, false, "en");
    expect(banner.status).toBe("manual_cashier");
    expect(banner.description).toBe(
      "The kitchen didn't start your order in time, so we cancelled it. Show this screen at the cashier to get your money back.",
    );
    expect(getRefundBannerMeta(order, true, "ar").description).toBe(
      "المطبخ ما بدأش طلبك في الوقت، فألغيناه. اعرض الشاشة دي على الكاشير عشان تستلم فلوسك.",
    );
  });

  it("says a pending card refund has only started, and names the cash part of a split", () => {
    const order: KitchenOrder = {
      id: "KR-TIME3",
      tableNumber: "4",
      guestName: "Mona",
      status: "cancelled",
      createdAtMs: 1,
      totalPiasters: 9000,
      paymentMethod: "full",
      paymentStatus: "paid",
      refundStatus: "pending",
      stripePaymentIntentId: "pi_3",
      refundError: "Hand back 45.00 EGP in cash at the counter (the cash part of this split).",
      cancellationCode: "kitchen_timeout",
      items: [],
    };
    expect(getRefundBannerMeta(order, false, "en").description).toBe(
      "The kitchen didn't start your order in time, so we cancelled it and started a refund to your card (banks can take a few days). The part paid in cash comes back at the cashier. Show this screen to our staff.",
    );
  });
});
