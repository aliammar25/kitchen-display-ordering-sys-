/** Tests for Merge Seats Dialog. */
import { describe, expect, it } from "vitest";
import { seatDetailLine, type Seat } from "./MergeSeatsDialog";

const baseSeat: Seat = {
  slot: 0,
  name: "Omar",
  joinedAtMs: Date.UTC(2026, 10, 5, 18, 42),
  bagDishes: 3,
  orderDishes: 2,
  orderCount: 1,
};

describe("seatDetailLine", () => {
  it("shows joined time and counts in English", () => {
    expect(seatDetailLine(baseSeat, false)).toBe("joined 8:42 PM · 3 in bag · 2 ordered");
  });

  it("counts ordered dishes, so the chip adds up to the dishes the merge moves", () => {
    expect(seatDetailLine({ ...baseSeat, orderDishes: 5, orderCount: 1 }, false)).toContain("5 ordered");
  });

  it("shows joined time and counts in Egyptian Arabic", () => {
    expect(seatDetailLine(baseSeat, true)).toBe("قعد 8:42 م · 3 في السلة · 2 اتطلبوا");
  });

  it("drops the joined time when the server did not send one", () => {
    const { joinedAtMs: _ignored, ...rest } = baseSeat;
    expect(seatDetailLine(rest, false)).toBe("3 in bag · 2 ordered");
  });
});
