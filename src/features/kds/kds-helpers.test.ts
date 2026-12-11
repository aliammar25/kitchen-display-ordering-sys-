/** Tests for Kds helpers. */
import { describe, expect, it } from "vitest";
import type { KitchenOrder } from "@/domain/contracts";
import {
  canTransitionKdsStatus,
  compareKdsRailOrders,
  deriveKdsStatusAfterCheck,
  getNextAction,
  kitchenWaitAlert,
  selectActiveOrdersForChime,
} from "./kds-helpers";

/** A minimal live kitchen ticket, used to exercise the rail ordering. */
function makeTicket(
  id: string,
  createdAtMs: number,
  recalledAtMs?: number,
): KitchenOrder {
  return {
    id,
    tableNumber: "T1",
    guestName: "Guest",
    status: "firing",
    createdAtMs,
    recalledAtMs,
    totalPiasters: 0,
    paymentMethod: "full",
    items: [],
  };
}

describe("KDS 1-tap getNextAction flow", () => {
  it("prompts Fire on new unchecked tickets and skips straight to Bump Done once all checked", () => {
    const newUnchecked = getNextAction("new", false, false);
    expect(newUnchecked?.next).toBe("firing");
    expect(newUnchecked?.label).toBe("Fire");

    const newAllChecked = getNextAction("new", false, true);
    expect(newAllChecked?.next).toBe("served");
    expect(newAllChecked?.label).toBe("Bump Done");
  });

  it("bumps straight from firing to served in 1 tap with zero redundant ready state", () => {
    const firingEn = getNextAction("firing", false, false);
    expect(firingEn?.next).toBe("served");
    expect(firingEn?.label).toBe("Bump Done");

    const firingAr = getNextAction("firing", true, true);
    expect(firingAr?.next).toBe("served");
    expect(firingAr?.label).toBe("تم التسليم");
  });

  it("keeps legacy ready tickets bumpable to served and returns null for served/cancelled", () => {
    expect(getNextAction("ready", false, true)?.next).toBe("served");
    expect(getNextAction("served", false, true)).toBeNull();
    expect(getNextAction("cancelled", false, true)).toBeNull();
  });
});

describe("KDS client state machine mirror", () => {
  it("mirrors the server transition table", () => {
    expect(canTransitionKdsStatus("new", "firing")).toBe(true);
    expect(canTransitionKdsStatus("firing", "ready")).toBe(true);
    expect(canTransitionKdsStatus("ready", "served")).toBe(true);
    expect(canTransitionKdsStatus("served", "firing")).toBe(true);
    expect(canTransitionKdsStatus("ready", "firing")).toBe(false);
    expect(canTransitionKdsStatus("cancelled", "firing")).toBe(false);
    expect(canTransitionKdsStatus("new", "cancelled")).toBe(false);
  });

  it("derives the ticket status from the checklist", () => {
    expect(deriveKdsStatusAfterCheck("new", true)).toBe("ready");
    expect(deriveKdsStatusAfterCheck("firing", true)).toBe("ready");
    expect(deriveKdsStatusAfterCheck("ready", true)).toBe("ready");
    expect(deriveKdsStatusAfterCheck("new", false)).toBe("firing");
    expect(deriveKdsStatusAfterCheck("ready", false)).toBe("firing");
    expect(deriveKdsStatusAfterCheck("firing", false)).toBe("firing");
    expect(deriveKdsStatusAfterCheck("served", false)).toBe("served");
  });
});


describe("KDS live rail order", () => {
  it("keeps the rail oldest first", () => {
    const older = makeTicket("A", 100);
    const newer = makeTicket("B", 200);
    expect(
      [newer, older].toSorted(compareKdsRailOrders).map((ticket) => ticket.id),
    ).toEqual(["A", "B"]);
  });

  it("puts a recalled plate at the end of the rail", () => {
    const old = makeTicket("A", 100);
    const recalled = makeTicket("B", 50, 900);
    const fresh = makeTicket("C", 800);
    expect(
      [fresh, recalled, old].toSorted(compareKdsRailOrders).map((t) => t.id),
    ).toEqual(["A", "C", "B"]);
  });

  it("orders recalled plates by the moment of the recall", () => {
    const createdFirst = makeTicket("A", 10, 950);
    const recalledFirst = makeTicket("B", 20, 900);
    expect(
      [createdFirst, recalledFirst]
        .toSorted(compareKdsRailOrders)
        .map((ticket) => ticket.id),
    ).toEqual(["B", "A"]);
  });
});

describe("kitchen not-started nudges", () => {
  it("flags paid untouched tickets at 15 and 30 minutes from payment", () => {
    const untouched = { ...makeTicket("A", 1_000_000), status: "new" as const, paymentStatus: "paid" as const, paidAtMs: 1_000_000 };
    expect(kitchenWaitAlert(untouched, 1_000_000 + 14 * 60_000)).toBe("none");
    expect(kitchenWaitAlert(untouched, 1_000_000 + 15 * 60_000)).toBe("late_15");
    expect(kitchenWaitAlert(untouched, 1_000_000 + 30 * 60_000)).toBe("late_30");
    expect(kitchenWaitAlert({ ...untouched, status: "firing" as const }, 1_000_000 + 40 * 60_000)).toBe("none");
    expect(kitchenWaitAlert({ ...untouched, paymentStatus: "unpaid" as const }, 1_000_000 + 40 * 60_000)).toBe("none");
  });
});

describe("KDS pagination chime boundary", () => {
  it("suppresses backfilled tickets but keeps orders created during page loading audible", () => {
    const earlier = makeTicket("A", 100);
    const arrivedDuringLoad = makeTicket("B", 200);

    expect(
      selectActiveOrdersForChime([earlier, arrivedDuringLoad], 150).map(
        (order) => order.id,
      ),
    ).toEqual(["B"]);
  });

  it("uses cashier payment time for a hold created before loading started", () => {
    const paidDuringLoad = { ...makeTicket("HOLD", 100), paidAtMs: 200 };

    expect(
      selectActiveOrdersForChime([paidDuringLoad], 150).map(
        (order) => order.id,
      ),
    ).toEqual(["HOLD"]);
  });

  it("keeps all newly observed tickets audible outside pagination", () => {
    const earlier = makeTicket("A", 100);
    const newer = makeTicket("B", 200);

    expect(
      selectActiveOrdersForChime([earlier, newer], null).map(
        (order) => order.id,
      ),
    ).toEqual(["A", "B"]);
  });
});
