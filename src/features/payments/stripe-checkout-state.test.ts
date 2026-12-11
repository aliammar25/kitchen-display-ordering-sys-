/** Tests for Stripe checkout state. */
import { describe, expect, it } from "vitest";
import {
  holdReleaseReasonCopy,
  isStripeConfirmReadyForFinalize,
} from "./stripe-checkout-state";

describe("stripe-checkout-state manual capture helpers", () => {
  it("treats both requires_capture and succeeded as ready to finalize", () => {
    expect(isStripeConfirmReadyForFinalize("requires_capture")).toBe(true);
    expect(isStripeConfirmReadyForFinalize("succeeded")).toBe(true);
    expect(isStripeConfirmReadyForFinalize("processing")).toBe(false);
    expect(isStripeConfirmReadyForFinalize("requires_action")).toBe(false);
    expect(isStripeConfirmReadyForFinalize(undefined)).toBe(false);
  });

  it("returns plain EN and AR copy stating the card was not charged", () => {
    expect(holdReleaseReasonCopy("sold_out", false)).toContain("not charged");
    expect(holdReleaseReasonCopy("sold_out", true)).toContain("اتخصم");
    expect(holdReleaseReasonCopy("lines_claimed", false)).toContain("tablemate");
    expect(holdReleaseReasonCopy(undefined, false)).toContain("not charged");
  });
});
