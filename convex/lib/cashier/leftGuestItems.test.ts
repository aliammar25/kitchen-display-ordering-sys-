import { describe, expect, it } from "vitest";
import {
  findLeftGuestItems,
  hasInFlightCardPayment,
  isPendingIntentAuthorizedInEvents,
  isUnpaidCounterOrder,
  planRemoveLeftGuestItem,
  type LeftGuestItemSource,
} from "./leftGuestItems";

function item(patch: Partial<LeftGuestItemSource>): LeftGuestItemSource {
  return {
    dishId: "koshari",
    nameEn: "Koshari",
    nameAr: "كشري",
    quantity: 1,
    lineTotalPiasters: 8500,
    ownerName: "Ahmed",
    ...patch,
  };
}

describe("findLeftGuestItems", () => {
  it("lists only dishes whose owner is no longer seated", () => {
    const items = [
      item({ dishId: "tea", ownerDinerId: "diner-still-here", ownerName: "Sara" }),
      item({ ownerDinerId: "diner-left", ownerName: "Ahmed" }),
      item({ dishId: "untagged" }),
    ];

    const left = findLeftGuestItems(items, ["diner-still-here"]);

    expect(left).toEqual([
      {
        index: 1,
        dishId: "koshari",
        nameEn: "Koshari",
        nameAr: "كشري",
        quantity: 1,
        lineTotalPiasters: 8500,
        ownerName: "Ahmed",
        ownerDinerId: "diner-left",
        reason: "left",
      },
    ]);
  });

  it("does not ask about a dish shared with the table or a free dish", () => {
    const items = [
      item({ ownerDinerId: "diner-left", sharedWithTable: true }),
      item({ ownerDinerId: "diner-left", complimentary: true }),
    ];

    expect(findLeftGuestItems(items, ["diner-still-here"])).toEqual([]);
  });

  it("lists a sold-out dish whose owner is still seated", () => {
    const items = [
      item({ ownerDinerId: "diner-still-here", ownerName: "Sara" }),
      item({ dishId: "tea", ownerDinerId: "diner-still-here", ownerName: "Sara" }),
    ];

    const listed = findLeftGuestItems(items, ["diner-still-here"], ["koshari"]);

    expect(listed).toEqual([
      {
        index: 0,
        dishId: "koshari",
        nameEn: "Koshari",
        nameAr: "كشري",
        quantity: 1,
        lineTotalPiasters: 8500,
        ownerName: "Sara",
        ownerDinerId: "diner-still-here",
        reason: "sold_out",
      },
    ]);
  });

  it("lists a sold-out dish with no owner, with an empty owner id", () => {
    const items = [item({ ownerName: "" })];

    const listed = findLeftGuestItems(items, [], new Set(["koshari"]));

    expect(listed).toHaveLength(1);
    expect(listed[0]?.reason).toBe("sold_out");
    expect(listed[0]?.ownerDinerId).toBe("");
  });

  it("never lists a complimentary dish, sold out or not", () => {
    const items = [
      item({ complimentary: true, ownerDinerId: "diner-still-here" }),
      item({ dishId: "free-pie", complimentary: true, ownerDinerId: "diner-left" }),
    ];

    expect(findLeftGuestItems(items, ["diner-still-here"], ["koshari", "free-pie"])).toEqual([]);
  });

  it("sold out beats left when a dish is both", () => {
    const items = [item({ ownerDinerId: "diner-left" })];

    const listed = findLeftGuestItems(items, ["diner-still-here"], ["koshari"]);

    expect(listed).toHaveLength(1);
    expect(listed[0]?.reason).toBe("sold_out");
  });

  it("accepts a set of seated diners", () => {
    const items = [item({ ownerDinerId: "diner-left" })];

    expect(findLeftGuestItems(items, new Set(["diner-left"]))).toEqual([]);
    expect(findLeftGuestItems(items, new Set<string>())).toHaveLength(1);
  });
});

describe("isUnpaidCounterOrder", () => {
  const base = { status: "new", paymentStatus: "unpaid", payByMs: 123 };

  it("accepts a new unpaid counter hold", () => {
    expect(isUnpaidCounterOrder(base)).toBe(true);
    expect(isUnpaidCounterOrder({ ...base, splitShares: [] })).toBe(true);
  });

  it("rejects paid, cooking, no-deadline and split orders", () => {
    expect(isUnpaidCounterOrder({ ...base, paymentStatus: "paid" })).toBe(false);
    expect(isUnpaidCounterOrder({ ...base, status: "firing" })).toBe(false);
    expect(isUnpaidCounterOrder({ status: "new", paymentStatus: "unpaid" })).toBe(false);
    expect(
      isUnpaidCounterOrder({ ...base, splitShares: [{ dinerId: "d1" }] }),
    ).toBe(false);
  });
});

describe("planRemoveLeftGuestItem", () => {
  const seated = ["diner-still-here"];
  const twoDishes = [
    item({ dishId: "tea", lineTotalPiasters: 10_000, ownerDinerId: "diner-still-here", ownerName: "Sara" }),
    item({ ownerDinerId: "diner-left", ownerName: "Ahmed" }),
  ];

  it("removes the left guest's dish and reprices a percentage tip on what is left", () => {
    const plan = planRemoveLeftGuestItem({
      items: twoDishes,
      itemIndex: 1,
      expectedDishId: "koshari",
      expectedOwnerDinerId: "diner-left",
      seatedDinerIds: seated,
      tipPercent: 10,
      tipPiasters: 9999,
    });

    expect(plan.ok).toBe(true);
    if (!plan.ok) { return; }
    expect(plan.cancelOrder).toBe(false);
    expect(plan.remainingItems.map((dish) => dish.dishId)).toEqual(["tea"]);
    // 10% of the remaining 10,000 — the typed 9,999 is ignored for a % tip.
    expect(plan.breakdown.tipPiasters).toBe(1000);
    expect(plan.breakdown.totalPiasters).toBe(11_000);
    expect(plan.breakdown.subtotalPiasters + plan.breakdown.servicePiasters + plan.breakdown.vatPiasters + plan.breakdown.tipPiasters).toBe(11_000);
  });

  it("keeps a typed-in tip amount when the tip is not a percentage", () => {
    const plan = planRemoveLeftGuestItem({
      items: twoDishes,
      itemIndex: 1,
      expectedDishId: "koshari",
      expectedOwnerDinerId: "diner-left",
      seatedDinerIds: seated,
      tipPercent: 0,
      tipPiasters: 500,
    });

    expect(plan.ok).toBe(true);
    if (!plan.ok) { return; }
    expect(plan.breakdown.tipPiasters).toBe(500);
    expect(plan.breakdown.totalPiasters).toBe(10_500);
  });

  it("does not bill a remaining free dish", () => {
    const plan = planRemoveLeftGuestItem({
      items: [
        item({ dishId: "free-pie", lineTotalPiasters: 5000, complimentary: true }),
        item({ ownerDinerId: "diner-left" }),
      ],
      itemIndex: 1,
      expectedDishId: "koshari",
      expectedOwnerDinerId: "diner-left",
      seatedDinerIds: seated,
      tipPercent: 0,
      tipPiasters: 0,
    });

    expect(plan.ok).toBe(true);
    if (!plan.ok) { return; }
    expect(plan.cancelOrder).toBe(false);
    expect(plan.breakdown.totalPiasters).toBe(0);
  });

  it("cancels the order when the removed dish was the only one left", () => {
    const plan = planRemoveLeftGuestItem({
      items: [item({ ownerDinerId: "diner-left" })],
      itemIndex: 0,
      expectedDishId: "koshari",
      expectedOwnerDinerId: "diner-left",
      seatedDinerIds: seated,
      tipPercent: 0,
      tipPiasters: 0,
    });

    expect(plan.ok).toBe(true);
    if (!plan.ok) { return; }
    expect(plan.cancelOrder).toBe(true);
    expect(plan.remainingItems).toEqual([]);
  });

  it("refuses a stale screen: wrong dish, wrong owner, or owner back in the seat", () => {
    const base = {
      items: twoDishes,
      seatedDinerIds: seated,
      tipPercent: 0 as const,
      tipPiasters: 0,
    };

    expect(
      planRemoveLeftGuestItem({ ...base, itemIndex: 1, expectedDishId: "pizza", expectedOwnerDinerId: "diner-left" }),
    ).toEqual({ ok: false, reason: "item_mismatch" });
    expect(
      planRemoveLeftGuestItem({ ...base, itemIndex: 1, expectedDishId: "koshari", expectedOwnerDinerId: "someone-else" }),
    ).toEqual({ ok: false, reason: "item_mismatch" });
    expect(
      planRemoveLeftGuestItem({
        ...base,
        itemIndex: 1,
        expectedDishId: "koshari",
        expectedOwnerDinerId: "diner-left",
        seatedDinerIds: ["diner-left"],
      }),
    ).toEqual({ ok: false, reason: "not_left_guest" });
  });

  it("refuses an index that is not a line on the order", () => {
    for (const itemIndex of [-1, 2, 0.5]) {
      expect(
        planRemoveLeftGuestItem({
          items: twoDishes,
          itemIndex,
          expectedDishId: "koshari",
          expectedOwnerDinerId: "diner-left",
          seatedDinerIds: seated,
          tipPercent: 0,
          tipPiasters: 0,
        }),
      ).toEqual({ ok: false, reason: "index_out_of_range" });
    }
  });

  it("removes a sold-out dish whose owner is still seated", () => {
    const plan = planRemoveLeftGuestItem({
      items: twoDishes,
      itemIndex: 0,
      expectedDishId: "tea",
      expectedOwnerDinerId: "diner-still-here",
      seatedDinerIds: seated,
      soldOutDishIds: ["tea"],
      tipPercent: 0,
      tipPiasters: 0,
    });

    expect(plan.ok).toBe(true);
    if (!plan.ok) { return; }
    expect(plan.remainingItems.map((dish) => dish.dishId)).toEqual(["koshari"]);
  });

  it("removes an unowned sold-out dish when the client sends an empty owner", () => {
    const unowned = [
      item({ dishId: "tea", lineTotalPiasters: 10_000, ownerName: "" }),
      item({ ownerDinerId: "diner-still-here", ownerName: "Sara" }),
    ];

    const plan = planRemoveLeftGuestItem({
      items: unowned,
      itemIndex: 0,
      expectedDishId: "tea",
      expectedOwnerDinerId: "",
      seatedDinerIds: seated,
      soldOutDishIds: ["tea"],
      tipPercent: 0,
      tipPiasters: 0,
    });

    expect(plan.ok).toBe(true);
    if (!plan.ok) { return; }
    expect(plan.remainingItems.map((dish) => dish.dishId)).toEqual(["koshari"]);
  });

  it("still refuses a seated guest's dish that has not sold out", () => {
    expect(
      planRemoveLeftGuestItem({
        items: twoDishes,
        itemIndex: 0,
        expectedDishId: "tea",
        expectedOwnerDinerId: "diner-still-here",
        seatedDinerIds: seated,
        soldOutDishIds: ["koshari"],
        tipPercent: 0,
        tipPiasters: 0,
      }),
    ).toEqual({ ok: false, reason: "not_left_guest" });
  });

  it("refuses a complimentary dish even when it sold out", () => {
    const items = [
      item({ dishId: "free-pie", complimentary: true }),
      item({ ownerDinerId: "diner-still-here", ownerName: "Sara" }),
    ];

    expect(
      planRemoveLeftGuestItem({
        items,
        itemIndex: 0,
        expectedDishId: "free-pie",
        expectedOwnerDinerId: "",
        seatedDinerIds: seated,
        soldOutDishIds: ["free-pie"],
        tipPercent: 0,
        tipPiasters: 0,
      }),
    ).toEqual({ ok: false, reason: "not_left_guest" });
  });

  it("refuses a sold-out removal on a stale screen with the wrong owner", () => {
    expect(
      planRemoveLeftGuestItem({
        items: twoDishes,
        itemIndex: 0,
        expectedDishId: "tea",
        expectedOwnerDinerId: "someone-else",
        seatedDinerIds: seated,
        soldOutDishIds: ["tea"],
        tipPercent: 0,
        tipPiasters: 0,
      }),
    ).toEqual({ ok: false, reason: "item_mismatch" });
  });

  it("refuses a double-tap retry on identical twin lines when quantity, line total, or item count no longer matches", () => {
    const twinA = item({ ownerDinerId: "diner-left", quantity: 1, lineTotalPiasters: 8500 });
    const twinB = item({ ownerDinerId: "diner-left", quantity: 1, lineTotalPiasters: 8500 });
    const twinDiffQty = item({ ownerDinerId: "diner-left", quantity: 2, lineTotalPiasters: 17_000 });

    const first = planRemoveLeftGuestItem({
      items: [twinA, twinB],
      itemIndex: 0,
      expectedDishId: "koshari",
      expectedOwnerDinerId: "diner-left",
      expectedQuantity: 1,
      expectedLineTotalPiasters: 8500,
      expectedItemCount: 2,
      seatedDinerIds: seated,
      tipPercent: 0,
      tipPiasters: 0,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) { return; }
    expect(first.remainingItems).toHaveLength(1);

    // Exact replay against the post-removal bill fails instead of removing twinB at shifted index 0.
    expect(
      planRemoveLeftGuestItem({
        items: first.remainingItems,
        itemIndex: 0,
        expectedDishId: "koshari",
        expectedOwnerDinerId: "diner-left",
        expectedQuantity: 1,
        expectedLineTotalPiasters: 8500,
        expectedItemCount: 2,
        seatedDinerIds: seated,
        tipPercent: 0,
        tipPiasters: 0,
      }),
    ).toEqual({ ok: false, reason: "item_mismatch" });

    // Even without expectedItemCount, mismatched quantity or lineTotalPiasters rejects a shifted twin.
    expect(
      planRemoveLeftGuestItem({
        items: [twinDiffQty],
        itemIndex: 0,
        expectedDishId: "koshari",
        expectedOwnerDinerId: "diner-left",
        expectedQuantity: 1,
        expectedLineTotalPiasters: 8500,
        seatedDinerIds: seated,
        tipPercent: 0,
        tipPiasters: 0,
      }),
    ).toEqual({ ok: false, reason: "item_mismatch" });
    expect(
      planRemoveLeftGuestItem({
        items: [item({ ownerDinerId: "diner-left", quantity: 1, lineTotalPiasters: 9500 })],
        itemIndex: 0,
        expectedDishId: "koshari",
        expectedOwnerDinerId: "diner-left",
        expectedQuantity: 1,
        expectedLineTotalPiasters: 8500,
        seatedDinerIds: seated,
        tipPercent: 0,
        tipPiasters: 0,
      }),
    ).toEqual({ ok: false, reason: "item_mismatch" });
  });
});

describe("in-flight card payment checks for cashier Remove", () => {
  it("blocks only while capturing or holding an authorized share, not on an idle counter order", () => {
    expect(hasInFlightCardPayment({})).toBe(false);
    expect(hasInFlightCardPayment({ captureState: "captured" })).toBe(false);
    expect(hasInFlightCardPayment({ captureState: "capturing" })).toBe(true);
    expect(hasInFlightCardPayment({ capturingPaymentIntentId: "pi_cap" })).toBe(true);
    expect(
      hasInFlightCardPayment({
        splitShares: [{ paid: true, holdStatus: "held" }],
      }),
    ).toBe(true);
    expect(
      hasInFlightCardPayment({
        splitShares: [{ paid: true, holdStatus: "released" }],
      }),
    ).toBe(false);
  });

  it("treats a pending PI as authorized only when amount_capturable_updated arrived and was not released", () => {
    // Abandoned card sheet produces no webhook events -> not authorized.
    expect(isPendingIntentAuthorizedInEvents([])).toBe(false);
    // Declined card -> not authorized.
    expect(
      isPendingIntentAuthorizedInEvents([
        { eventType: "payment_intent.payment_failed", outcome: "payment_failed" },
      ]),
    ).toBe(false);
    // Stripe authorized hold waiting for 2s settle -> in flight.
    expect(
      isPendingIntentAuthorizedInEvents([
        { eventType: "payment_intent.amount_capturable_updated", outcome: "order_hold_scheduled" },
      ]),
    ).toBe(true);
    // Hold was already released -> no longer in flight.
    expect(
      isPendingIntentAuthorizedInEvents([
        { eventType: "payment_intent.amount_capturable_updated", outcome: "order_hold_scheduled" },
        { eventType: "hold.decide_order", outcome: "order_hold_released" },
      ]),
    ).toBe(false);
  });
});
