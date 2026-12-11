/** Tests for Cashier hold copy. */
import { describe, expect, it } from "vitest";
import {
  cashierCardPartPrefix,
  cashierConfirmToastTitle,
  hasHeldCardShares,
} from "./cashier-hold-copy";

describe("cashier-hold-copy", () => {
  const heldSplitOrder = {
    id: "KR-101",
    splitShares: [
      {
        dinerId: "a",
        dinerName: "Amina",
        amountPiasters: 15_000,
        paid: true,
        paidChannel: "card" as const,
        holdStatus: "held" as const,
      },
      {
        dinerId: "b",
        dinerName: "Karim",
        amountPiasters: 15_000,
        paid: false,
      },
    ],
  };

  const legacyPaidSplitOrder = {
    id: "KR-102",
    splitShares: [
      {
        dinerId: "a",
        dinerName: "Amina",
        amountPiasters: 15_000,
        paid: true,
        paidChannel: "card" as const,
        holdStatus: "captured" as const,
      },
      {
        dinerId: "b",
        dinerName: "Karim",
        amountPiasters: 15_000,
        paid: false,
      },
    ],
  };

  it("detects held or capturing card shares", () => {
    expect(hasHeldCardShares(heldSplitOrder)).toBe(true);
    expect(hasHeldCardShares({ id: "KR-103", captureState: "capturing" })).toBe(true);
    expect(hasHeldCardShares(legacyPaidSplitOrder)).toBe(false);
    expect(hasHeldCardShares({ id: "KR-104" })).toBe(false);
  });

  it("shows held card prefix when shares are only held, and paid prefix for legacy captured shares", () => {
    expect(cashierCardPartPrefix(heldSplitOrder, false)).toBe("Card held, charged together: ");
    expect(cashierCardPartPrefix(heldSplitOrder, true)).toBe("محجوز بالكارت، بيتخصم سوا: ");
    expect(cashierCardPartPrefix(legacyPaidSplitOrder, false)).toBe("Already paid by card: ");
    expect(cashierCardPartPrefix(legacyPaidSplitOrder, true)).toBe("اتدفع بالكارت ");
  });

  it("tells the cashier cards are still charging after confirming cash rest on a held split", () => {
    expect(cashierConfirmToastTitle(heldSplitOrder, false)).toBe(
      "Cash taken. Cards charging now; the kitchen gets it once they go through.",
    );
    expect(cashierConfirmToastTitle(heldSplitOrder, true)).toBe(
      "اتحصّل الكاش. الكروت بتتخصم دلوقتي؛ المطبخ هيستلم الطلب أول ما تعدي.",
    );
    expect(cashierConfirmToastTitle(legacyPaidSplitOrder, false)).toBe(
      "Paid, #KR-102 fired to Kitchen KDS",
    );
    expect(cashierConfirmToastTitle(legacyPaidSplitOrder, true)).toBe(
      "تم تحصيل #KR-102 وإرساله للمطبخ",
    );
  });
});
