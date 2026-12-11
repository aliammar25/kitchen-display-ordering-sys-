import { describe, expect, it } from "vitest";
import {
  isSeatInUse,
  isTablematePaymentFor,
  PAYMENT_CONFIRM_HOLD_MS,
  PENDING_SEAT_HOLD_MS,
  recentPendingCheckouts,
  type SeatUsageData,
} from "./seatUsage";

const empty: SeatUsageData = { cartOwnerIds: new Set(), orders: [], pending: [] };
const mona = { id: "d-mona" };

describe("isSeatInUse", () => {
  it("is free when the guest has nothing at the table", () => {
    expect(isSeatInUse(mona, empty)).toBe(false);
  });

  it("is in use with a dish in the bag", () => {
    expect(isSeatInUse(mona, { ...empty, cartOwnerIds: new Set(["d-mona"]) })).toBe(true);
  });

  it("is in use when a tablemate paid for this guest's dishes", () => {
    const data = { ...empty, orders: [{ status: "new", dinerId: "d-ali", targetDinerId: "d-mona" }] };
    expect(isSeatInUse(mona, data)).toBe(true);
  });

  it("is in use with an equal-split share", () => {
    const data = {
      ...empty,
      orders: [{ status: "served", dinerId: "d-ali", splitShares: [{ dinerId: "d-ali" }, { dinerId: "d-mona" }] }],
    };
    expect(isSeatInUse(mona, data)).toBe(true);
  });

  it("ignores cancelled orders", () => {
    const data = { ...empty, orders: [{ status: "cancelled", dinerId: "d-mona" }] };
    expect(isSeatInUse(mona, data)).toBe(false);
  });

  it("matches a signed-in guest's earlier orders by account after a device change", () => {
    const data = { ...empty, orders: [{ status: "new", dinerId: "d-old-phone", memberId: "m1" }] };
    expect(isSeatInUse({ id: "d-new-phone", memberId: "m1" }, data)).toBe(true);
    expect(isSeatInUse({ id: "d-new-phone" }, data)).toBe(false);
  });

  it("is in use while an online payment names the guest", () => {
    expect(isSeatInUse(mona, { ...empty, pending: [{ splitDinerIds: ["d-ali", "d-mona"] }] })).toBe(true);
    expect(isSeatInUse(mona, { ...empty, pending: [{ dinerId: "d-ali", targetDinerId: "d-mona" }] })).toBe(true);
  });
});

describe("recentPendingCheckouts", () => {
  const now = 10_000_000;
  it("keeps a payment started a minute ago", () => {
    expect(recentPendingCheckouts([{ createdAtMs: now - 60_000 }], now)).toHaveLength(1);
  });

  it("drops a payment the guest walked away from", () => {
    expect(recentPendingCheckouts([{ createdAtMs: now - PENDING_SEAT_HOLD_MS }], now)).toHaveLength(0);
  });
});

describe("isTablematePaymentFor", () => {
  const now = 1_000_000_000;
  const payment = { dinerId: "d-ali", createdAtMs: now - 60_000, splitDinerIds: ["d-ali", "d-mona"] };

  it("holds a guest whose share is in a tablemate's payment that is going through", () => {
    expect(isTablematePaymentFor(payment, "d-mona", now)).toBe(true);
  });

  it("does not hold the guest who is paying", () => {
    expect(isTablematePaymentFor(payment, "d-ali", now)).toBe(false);
  });

  it("does not hold a guest who is not in the split", () => {
    expect(isTablematePaymentFor(payment, "d-sara", now)).toBe(false);
  });

  it("stops holding once the payment form has been open too long", () => {
    const stale = { ...payment, createdAtMs: now - PAYMENT_CONFIRM_HOLD_MS };
    expect(isTablematePaymentFor(stale, "d-mona", now)).toBe(false);
  });

  it("does not hold anyone for a payment that is not a split", () => {
    expect(isTablematePaymentFor({ dinerId: "d-ali", createdAtMs: now }, "d-mona", now)).toBe(false);
  });
});
