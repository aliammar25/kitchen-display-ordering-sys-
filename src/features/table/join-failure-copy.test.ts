/** Tests for Join failure copy. */
import { describe, expect, it } from "vitest";
import { getJoinFailureCopy, getOpenFailureCopy } from "./join-failure-copy";

describe("getJoinFailureCopy", () => {
  it("does not call a reserved table a wrong PIN", () => {
    const copy = getJoinFailureCopy("table_reserved", false, "9:30 PM");
    expect(copy?.title).toBe("This table is reserved now");
    expect(copy?.description).toBe("This table is booked at 9:30 PM. Please pick another table.");
  });

  it("leaves a wrong PIN to the PIN message", () => {
    expect(getJoinFailureCopy("invalid_pin", false)).toBeNull();
    expect(getJoinFailureCopy(undefined, true)).toBeNull();
  });
});

describe("getOpenFailureCopy", () => {
  it("points a booked guest at their own table", () => {
    const copy = getOpenFailureCopy(
      { ok: false, blockedReason: "wrong_table", assignedTableNumbers: ["5"] },
      false,
    );
    expect(copy.description).toBe("Your booking is at Table T5. Please go to that table.");
  });

  it("says the table can't take the booking when the move was refused", () => {
    const copy = getOpenFailureCopy(
      { ok: false, blockedReason: "wrong_table", assignedTableNumbers: ["5"] },
      false,
      { moveRefused: true },
    );
    expect(copy.description).toContain("can't take your booking");
    expect(copy.description).toContain("Table T5");
  });

  it("explains a booked table still occupied by others", () => {
    const copy = getOpenFailureCopy({ ok: false, blockedReason: "booked_table_occupied" }, false);
    expect(copy.description).toContain("still being used");
  });

  it("names the booking time for reserved tables", () => {
    const copy = getOpenFailureCopy(
      { ok: false, blockedReason: "table_reserved", reservedUntilLabel: "9:30 PM" },
      false,
    );
    expect(copy.description).toContain("booked at 9:30 PM");
    expect(copy.description).toContain("enter your booking code");
  });
});
