/** Tests for Move Table Dialog. */
import { describe, expect, it } from "vitest";
import type { FloorTableDoc } from "@/data/api";
import { hasBookingSoon } from "./MoveTableDialog";

function freeTable(overrides: Partial<FloorTableDoc>): FloorTableDoc {
  return {
    number: "7",
    seats: 4,
    shape: "round",
    zone: "indoor",
    x: 0,
    y: 0,
    adjacentTo: [],
    occupied: false,
    activeDiners: [],
    ...overrides,
  };
}

describe("hasBookingSoon", () => {
  it("is false for a free table with no booking today", () => {
    expect(hasBookingSoon(freeTable({}))).toBe(false);
  });

  it("is true when a booking starts later today", () => {
    expect(hasBookingSoon(freeTable({ bookingStartMs: Date.now() + 60_000 }))).toBe(true);
  });

  it("is true while the table is held for a reservation starting now", () => {
    expect(hasBookingSoon(freeTable({ reserved: true }))).toBe(true);
  });

  it("is true when the table is too close to the next booking for a walk-in", () => {
    expect(hasBookingSoon(freeTable({ walkInBlocked: true }))).toBe(true);
  });
});
