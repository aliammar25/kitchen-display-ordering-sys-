/** Tests for Kds refusal copy. */
import { describe, expect, it } from "vitest";
import { kdsRefusalCopy } from "./kds-refusal-copy";
import { kdsRefusalReason as serverReason } from "../../../convex/lib/orders/kdsOrderMutations";

describe("kds refusal copy", () => {
  it("has short copy in both languages for every reason", () => {
    const reasons = ["already_served", "cancelled", "unpaid", "wrong_state", "not_found"] as const;
    for (const reason of reasons) {
      expect(kdsRefusalCopy(reason, false).length).toBeGreaterThan(0);
      expect(kdsRefusalCopy(reason, true).length).toBeGreaterThan(0);
      expect(kdsRefusalCopy(reason, true)).not.toBe(kdsRefusalCopy(reason, false));
    }
    expect(kdsRefusalCopy(undefined, false)).toBe(kdsRefusalCopy("wrong_state", false));
  });

  it("server reasons agree with the client union", () => {
    expect(serverReason(null)).toBe("not_found");
    expect(serverReason({ status: "new", paymentStatus: "unpaid" })).toBe("unpaid");
    expect(serverReason({ status: "cancelled", paymentStatus: "paid" })).toBe("cancelled");
    expect(serverReason({ status: "served", paymentStatus: "paid" }, "served")).toBe("already_served");
    expect(serverReason({ status: "ready", paymentStatus: "paid" }, "firing")).toBe("wrong_state");
  });
});
