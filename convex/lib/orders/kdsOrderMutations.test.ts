import { describe, expect, it } from "vitest";
import { kdsRefusalReason, selectLatestServedOrder } from "./kdsOrderMutations";

describe("latest served ticket selection", () => {
  it("selects by served time across the full candidate set", () => {
    const recentCreations = Array.from({ length: 50 }, (_, index) => ({
      ticketCode: `KR-NEW-${index}`,
      createdAtMs: 1000 + index,
      bumpedAtMs: 2000 + index,
    }));
    const olderCreation = {
      ticketCode: "KR-OLD",
      createdAtMs: 1,
      bumpedAtMs: 3000,
    };

    expect(
      selectLatestServedOrder([...recentCreations, olderCreation])?.ticketCode,
    ).toBe("KR-OLD");
  });

  it("keeps legacy served tickets without a timestamp recallable", () => {
    const legacyTicket = {
      ticketCode: "KR-LEGACY",
      createdAtMs: 4000,
    };
    const timestampedTicket = {
      ticketCode: "KR-RECENT",
      createdAtMs: 3000,
      bumpedAtMs: 3500,
    };

    expect(
      selectLatestServedOrder([timestampedTicket, legacyTicket])?.ticketCode,
    ).toBe("KR-LEGACY");
  });
});

describe("kds refusal reasons", () => {
  it("names why a tap was refused", () => {
    expect(kdsRefusalReason(null)).toBe("not_found");
    expect(kdsRefusalReason({ status: "new", paymentStatus: "unpaid" })).toBe("unpaid");
    expect(kdsRefusalReason({ status: "cancelled", paymentStatus: "paid" })).toBe("cancelled");
    expect(kdsRefusalReason({ status: "served", paymentStatus: "paid" }, "served")).toBe("already_served");
    expect(kdsRefusalReason({ status: "ready", paymentStatus: "paid" }, "firing")).toBe("wrong_state");
  });
});
