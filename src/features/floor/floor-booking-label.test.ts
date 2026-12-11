/** Tests for Floor booking label. */
import { describe, expect, it } from "vitest";
import { bookingGuestLabel } from "./floor-booking-label";

describe("bookingGuestLabel", () => {
  it("joins the guest name with the party size using Latin digits", () => {
    expect(bookingGuestLabel("Mona", 4)).toBe("Mona (4)");
    expect(bookingGuestLabel("  Mona  ", 4)).toBe("Mona (4)");
  });

  it("returns just the name when the party size is unknown", () => {
    expect(bookingGuestLabel("Mona", undefined)).toBe("Mona");
    expect(bookingGuestLabel("Mona", Number.NaN)).toBe("Mona");
  });

  it("returns null without a name, so callers keep their plain wording", () => {
    expect(bookingGuestLabel(undefined, 4)).toBeNull();
    expect(bookingGuestLabel("   ", 4)).toBeNull();
    expect(bookingGuestLabel("", undefined)).toBeNull();
  });
});
