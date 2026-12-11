import { describe, expect, it } from "vitest";
import {
  evaluateOrderRemovalAsk,
  evaluateRemovalAsk,
  planDinerRemoval,
  REST_OF_BILL_DINER_ID,
  type AdjustableShare,
} from "./splitAdjust";

const egp = (pounds: number) => pounds * 100;
const share = (dinerId: string, amount: number, paid: boolean): AdjustableShare => {
  const base: AdjustableShare = { dinerId, dinerName: dinerId, amountPiasters: amount, paid };
  if (!paid) {
    return base;
  }
  return { ...base, paidChannel: "card", stripePaymentIntentId: `pi_${dinerId}` };
};
const item = (owner: string, total: number, extra: { shared?: boolean; free?: boolean } = {}) => ({
  ownerDinerId: owner,
  lineTotalPiasters: total,
  sharedWithTable: extra.shared,
  complimentary: extra.free,
});
const plan = (shares: Array<AdjustableShare>, items: Array<ReturnType<typeof item>>, dinerId = "ahmed") =>
  planDinerRemoval({ shares, items, dinerId, tipPercent: 0, tipPiasters: 0 });

describe("planDinerRemoval", () => {
  it("leaves the others owing the rest when his dishes cost less than his share", () => {
    const result = plan(
      [share("mona", egp(100), true), share("ziad", egp(100), true), share("ahmed", egp(100), false)],
      [item("mona", egp(110)), item("ziad", egp(110)), item("ahmed", egp(80))],
    );
    expect(result.kind).toBe("adjusted");
    if (result.kind !== "adjusted") {
      return;
    }
    expect(result.breakdown.totalPiasters).toBe(egp(220));
    expect(result.fullyPaid).toBe(false);
    const rest = result.shares.find((s) => s.dinerId === REST_OF_BILL_DINER_ID);
    expect(rest?.amountPiasters).toBe(egp(20));
    expect(result.refunds).toEqual([]);
  });

  it("gives the difference back when they already paid more than the new bill", () => {
    const result = plan(
      [share("mona", egp(100), true), share("ziad", egp(100), true), share("ahmed", egp(100), false)],
      [item("mona", egp(90)), item("ziad", egp(90)), item("ahmed", egp(120))],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    expect(result.fullyPaid).toBe(true);
    expect(result.refunds.map((r) => r.amountPiasters)).toEqual([egp(10), egp(10)]);
    expect(result.shares.map((s) => s.refundPiasters)).toEqual([egp(10), egp(10)]);
  });

  it("splits what is left over the friends who have not paid yet", () => {
    const result = plan(
      [share("mona", egp(100), true), share("ziad", egp(100), false), share("sara", egp(100), false), share("ahmed", egp(100), false)],
      [item("mona", egp(100)), item("ziad", egp(100)), item("sara", egp(100)), item("ahmed", egp(100))],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    expect(result.breakdown.totalPiasters).toBe(egp(300));
    expect(result.shares.filter((s) => !s.paid).map((s) => s.amountPiasters)).toEqual([egp(100), egp(100)]);
  });

  it("re-splits equally: the unpaid guest owes a fair part and a paid guest's gap is the rest of the bill", () => {
    const result = plan(
      [share("a", egp(100), true), share("b", egp(100), false), share("ahmed", egp(100), false)],
      [item("a", egp(125)), item("b", egp(75)), item("ahmed", egp(50))],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    expect(result.breakdown.totalPiasters).toBe(egp(200));
    expect(result.shares.find((s) => s.dinerId === "b")?.amountPiasters).toBe(egp(100));
    expect(result.shares.find((s) => s.restOfBill)).toBeUndefined();

    const short = plan(
      [share("a", egp(100), true), share("b", egp(100), false), share("ahmed", egp(100), false)],
      [item("a", egp(150)), item("b", egp(100)), item("ahmed", egp(50))],
    );
    if (short.kind !== "adjusted") {
      throw new Error(short.kind);
    }
    expect(short.shares.find((s) => s.dinerId === "b")?.amountPiasters).toBe(egp(125));
    expect(short.shares.find((s) => s.restOfBill)?.amountPiasters).toBe(egp(25));
  });

  it("does not let the unpaid guest off free when the guest who left had the big dish", () => {
    const result = plan(
      [share("a", egp(100), true), share("b", egp(100), false), share("ahmed", egp(100), false)],
      [item("a", egp(50)), item("b", egp(50)), item("ahmed", egp(200))],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    expect(result.shares.find((s) => s.dinerId === "b")?.amountPiasters).toBe(egp(50));
    expect(result.refunds.map((r) => r.amountPiasters)).toEqual([egp(50)]);
    expect(result.shares.find((s) => s.dinerId === "a")?.refundPiasters).toBe(egp(50));
  });

  it("keeps dishes for the table and the free perk on the order", () => {
    const result = plan(
      [share("mona", egp(100), true), share("ahmed", egp(100), false)],
      [item("mona", egp(80)), item("ahmed", egp(60), { shared: true }), item("ahmed", egp(60)), item("table", 0, { free: true })],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    expect(result.removedCount).toBe(1);
    expect(result.breakdown.totalPiasters).toBe(egp(140));
  });

  it("refuses when his share is already paid, and cancels when nothing would be left", () => {
    expect(plan([share("mona", egp(50), false), share("ahmed", egp(50), true)], [item("ahmed", egp(100))]).kind).toBe("share_paid");
    expect(plan([share("mona", egp(50), false), share("ahmed", egp(50), false)], [item("ahmed", egp(100))]).kind).toBe("cancel_order");
    expect(plan([share("mona", egp(50), false)], [item("mona", egp(50))]).kind).toBe("not_in_split");
  });

  it("re-plans the open rest-of-bill share instead of stacking a second one", () => {
    const first = plan(
      [share("mona", egp(100), true), share("ziad", egp(100), false), share("ahmed", egp(100), false)],
      [item("mona", egp(100)), item("ziad", egp(100)), item("ahmed", egp(100))],
    );
    if (first.kind !== "adjusted") {
      throw new Error(first.kind);
    }
    const second = plan(first.shares, first.items, "ziad");
    if (second.kind !== "adjusted") {
      throw new Error(second.kind);
    }
    expect(second.shares).toHaveLength(1);
    expect(second.fullyPaid).toBe(true);
  });
});

describe("planDinerRemoval edge cases", () => {
  it("never bills a free perk line, whatever price it carries", () => {
    const result = plan(
      [share("mona", egp(100), false), share("ziad", egp(100), false), share("ahmed", egp(100), false)],
      [item("mona", egp(100)), item("ziad", egp(100)), item("ahmed", egp(100)), item("table", egp(50), { free: true })],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    expect(result.breakdown.totalPiasters).toBe(egp(200));
  });

  it("adds a new refund on top of one already given back", () => {
    const mona = { ...share("mona", egp(150), true), refundPiasters: egp(10) };
    const result = plan(
      [mona, share("ziad", egp(150), true), share("ahmed", egp(150), false)],
      [item("mona", egp(90)), item("ziad", egp(90)), item("ahmed", egp(120))],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    expect(result.refunds.map((r) => r.amountPiasters)).toEqual([egp(50), egp(60)]);
    expect(result.shares.map((s) => s.refundPiasters)).toEqual([egp(60), egp(60)]);
    expect(result.fullyPaid).toBe(true);
  });

  it("gives an overpaid guest their money back even when a tablemate is short", () => {
    const result = plan(
      [share("mona", egp(200), true), share("ziad", egp(50), true), share("ahmed", egp(50), false)],
      [item("mona", egp(150)), item("ziad", egp(150)), item("ahmed", egp(60))],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    expect(result.refunds).toEqual([{ shareIndex: 0, amountPiasters: egp(50) }]);
    const rest = result.shares.find((s) => s.dinerId === REST_OF_BILL_DINER_ID);
    expect(rest?.amountPiasters).toBe(egp(100));
    const held = result.shares.reduce((sum, s) => sum + (s.paid ? s.amountPiasters - (s.refundPiasters ?? 0) : s.amountPiasters), 0);
    expect(held).toBe(result.breakdown.totalPiasters);
  });

  it("keeps every piaster when the new bill does not split evenly", () => {
    const result = plan(
      [share("mona", 3334, false), share("ziad", 3333, false), share("sara", 3333, false), share("ahmed", 3333, false)],
      [item("mona", 3334), item("ziad", 3333), item("sara", 3334), item("ahmed", 3332)],
    );
    if (result.kind !== "adjusted") {
      throw new Error(result.kind);
    }
    const owed = result.shares.reduce((sum, s) => sum + s.amountPiasters, 0);
    expect(owed).toBe(result.breakdown.totalPiasters);
  });
});

describe("evaluateRemovalAsk", () => {
  const now = 1_000_000_000;
  it("asks when nothing was asked before", () => {
    expect(evaluateRemovalAsk(undefined, now)).toBe("fresh");
  });
  it("waits while the owner can still keep it", () => {
    expect(evaluateRemovalAsk({ deadlineMs: now + 1 }, now)).toBe("already_asked");
  });
  it("carries out an ask that ran out", () => {
    expect(evaluateRemovalAsk({ deadlineMs: now }, now)).toBe("expired");
  });
  it("refuses a repeat ask once the owner kept it (a Keep stands)", () => {
    expect(evaluateRemovalAsk({ deadlineMs: now - 60_000, keptAtMs: now - 60_000 }, now)).toBe("just_kept");
    expect(evaluateRemovalAsk({ deadlineMs: now - 3_600_000, keptAtMs: now - 3_600_000 }, now)).toBe("just_kept");
  });
});

describe("evaluateOrderRemovalAsk", () => {
  const now = 1_000_000_000;
  it("keeps the refusal for the diner who answered Keep, without blocking an ask about another diner", () => {
    const keptByB = { targetDinerId: "b", deadlineMs: now - 60_000, keptAtMs: now - 60_000 };
    expect(evaluateOrderRemovalAsk(keptByB, "b", now)).toBe("just_kept");
    expect(evaluateOrderRemovalAsk(keptByB, "c", now)).toBe("fresh");
  });
  it("still blocks any second ask while a live ask is in progress", () => {
    const liveAsk = { targetDinerId: "b", deadlineMs: now + 60_000 };
    expect(evaluateOrderRemovalAsk(liveAsk, "b", now)).toBe("already_asked");
    expect(evaluateOrderRemovalAsk(liveAsk, "c", now)).toBe("already_asked");
  });
});
