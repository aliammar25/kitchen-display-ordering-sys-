import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  canToggleOrderLine,
  canTransitionKdsStatus,
  computeServerCheckBreakdown,
  deriveKdsStatusAfterToggle,
  MAX_TIP_PIASTERS,
  pickSplitPeople,
  splitAmountsForPeople,
  splitEquallyServer,
} from "./orderState";

describe("KDS order state machine (1-tap bump & recall)", () => {
  it("allows 1-tap bump straight to served from new, firing, and ready", () => {
    expect(canTransitionKdsStatus("new", "firing")).toBe(true);
    expect(canTransitionKdsStatus("new", "served")).toBe(true);
    expect(canTransitionKdsStatus("firing", "served")).toBe(true);
    expect(canTransitionKdsStatus("ready", "served")).toBe(true);
    expect(canTransitionKdsStatus("firing", "ready")).toBe(true);
  });

  it("keeps the ready -> firing correction out of the shared bump table", () => {
    // A client must never be able to bump a ready ticket back to firing on its
    // own; that correction only exists as a consequence of a checklist edit.
    expect(canTransitionKdsStatus("ready", "firing")).toBe(false);
    expect(canTransitionKdsStatus("ready", "new")).toBe(false);
  });

  it("derives the ticket status from a line check-off", () => {
    // Every line ticked off: the plate is cooked, whatever the ticket was.
    expect(deriveKdsStatusAfterToggle("new", true)).toBe("ready");
    expect(deriveKdsStatusAfterToggle("firing", true)).toBe("ready");
    expect(deriveKdsStatusAfterToggle("ready", true)).toBe("ready");
    // A line coming off the checklist: back to the line.
    expect(deriveKdsStatusAfterToggle("new", false)).toBe("firing");
    expect(deriveKdsStatusAfterToggle("ready", false)).toBe("firing");
    expect(deriveKdsStatusAfterToggle("firing", false)).toBe("firing");
    expect(deriveKdsStatusAfterToggle("served", false)).toBe("served");
  });

  it("allows controlled recall from served back to firing or ready", () => {
    expect(canTransitionKdsStatus("served", "firing")).toBe(true);
    expect(canTransitionKdsStatus("served", "ready")).toBe(true);
    expect(canTransitionKdsStatus("served", "new")).toBe(false);
  });

  it("never allows transitioning into or out of cancelled via KDS", () => {
    expect(canTransitionKdsStatus("cancelled", "firing")).toBe(false);
    expect(canTransitionKdsStatus("cancelled", "served")).toBe(false);
    expect(canTransitionKdsStatus("new", "cancelled")).toBe(false);
    expect(canTransitionKdsStatus("firing", "cancelled")).toBe(false);
  });

  it("only allows checking off lines on paid non-terminal tickets", () => {
    expect(canToggleOrderLine("paid", "new")).toBe(true);
    expect(canToggleOrderLine("paid", "firing")).toBe(true);
    expect(canToggleOrderLine("paid", "ready")).toBe(true);
    expect(canToggleOrderLine("paid", "served")).toBe(false);
    expect(canToggleOrderLine("paid", "cancelled")).toBe(false);
    expect(canToggleOrderLine("unpaid", "new")).toBe(false);
  });
});

describe("server payment math invariants", () => {
  it("conserves piasters exactly across randomized totals, percentages, and explicit tips", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.constantFrom<0 | 5 | 10>(0, 5, 10),
        fc.option(fc.integer({ min: -100, max: 300_000 }), { nil: undefined }),
        (menuTotal, tipPercent, explicitTip) => {
          const b = computeServerCheckBreakdown(menuTotal, tipPercent, explicitTip);
          expect(b.servicePiasters).toBe(0);
          expect(b.subtotalPiasters + b.vatPiasters).toBe(menuTotal);
          expect(b.tipPiasters).toBeGreaterThanOrEqual(0);
          expect(b.tipPiasters).toBeLessThanOrEqual(MAX_TIP_PIASTERS);
          expect(b.totalPiasters).toBe(menuTotal + b.tipPiasters);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("clears contradictory tipPercent when explicitTipPiasters overrides percentage tip", () => {
    const breakdown = computeServerCheckBreakdown(20_000, 10, 500);
    expect(breakdown.tipPiasters).toBe(500);
    expect(breakdown.tipPercent).toBe(0);
    expect(breakdown.totalPiasters).toBe(20_500);

    const matching = computeServerCheckBreakdown(20_000, 10, 2000);
    expect(matching.tipPiasters).toBe(2000);
    expect(matching.tipPercent).toBe(10);
  });

  it("distributes equal splits with at most 1 piaster spread and exact sum conservation", () => {
    expect(splitEquallyServer(10_000, 3)).toEqual([3334, 3333, 3333]);
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 20 }),
        (totalPiasters, dinerCount) => {
          const shares = splitEquallyServer(totalPiasters, dinerCount);
          expect(shares).toHaveLength(dinerCount);
          expect(shares.reduce((sum, n) => sum + n, 0)).toBe(totalPiasters);
          expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("pickSplitPeople", () => {
  const diners = [
    { id: "d-ali", name: "Ali" },
    { id: "d-mona", name: "Mona" },
    { id: "d-omar", name: "Omar" },
    { id: "d-sara", name: "Sara" },
  ];

  it("defaults to everyone seated when no ids are chosen", () => {
    expect(pickSplitPeople(diners, undefined, "d-ali")).toEqual({
      ok: true,
      people: diners,
    });
  });

  it("keeps a chosen subset in seat order", () => {
    expect(
      pickSplitPeople(diners, ["d-sara", "d-ali", "d-omar"], "d-ali"),
    ).toEqual({ ok: true, people: [diners[0], diners[2], diners[3]] });
  });

  it("refuses a payer who is not in the split", () => {
    expect(pickSplitPeople(diners, ["d-mona", "d-omar"], "d-ali")).toEqual({
      ok: false,
      reason: "split_people_changed",
    });
  });

  it("refuses an unknown, duplicate, invalid, or too-small choice", () => {
    const refused = { ok: false, reason: "split_people_changed" } as const;
    expect(pickSplitPeople(diners, ["d-ali", "d-ghost"], "d-ali")).toEqual(refused);
    expect(pickSplitPeople(diners, ["d-ali", "d-ali"], "d-ali")).toEqual(refused);
    expect(pickSplitPeople(diners, ["d-ali", "not valid!"], "d-ali")).toEqual(refused);
    expect(pickSplitPeople(diners, ["d-ali"], "d-ali")).toEqual(refused);
    expect(pickSplitPeople(diners, [], "d-ali")).toEqual(refused);
  });

  it("splits the total among 3 of 4 people with the payer first", () => {
    const picked = pickSplitPeople(
      diners,
      ["d-ali", "d-omar", "d-sara"],
      "d-ali",
    );
    expect(picked.ok).toBe(true);
    if (!picked.ok) {
      return;
    }
    const amounts = splitAmountsForPeople(10_000, picked.people, "d-ali");
    expect(amounts).toEqual([3334, 3333, 3333]);
    expect(amounts.reduce((sum, n) => sum + n, 0)).toBe(10_000);
    // Payer in the middle seat still gets the first (rounded-up) share.
    const mid = splitAmountsForPeople(10_000, picked.people, "d-omar");
    expect(mid).toEqual([3333, 3334, 3333]);
  });
});
