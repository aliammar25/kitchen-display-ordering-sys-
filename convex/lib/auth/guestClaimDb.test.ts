import { describe, expect, it } from "vitest";
import type { Id } from "../../_generated/dataModel";
import {
  canClaimGuestOrder,
  linkGuestDinerToMember,
  mergeMemberFavorites,
  type TableDinerEntry,
} from "./guestClaimDb";

describe("Guest-to-account history claim rules", () => {
  it("authorizes guest order claim strictly when unclaimed and trackingToken matches in constant time", () => {
    const otherMember = "member_other" as Id<"members">;

    expect(
      canClaimGuestOrder(
        { memberId: undefined, trackingToken: "secret-track-token-1" },
        "secret-track-token-1",
      ),
    ).toBe(true);
    expect(
      canClaimGuestOrder(
        { memberId: undefined, trackingToken: "secret-track-token-1" },
        "wrong-token",
      ),
    ).toBe(false);
    expect(
      canClaimGuestOrder(
        { memberId: otherMember, trackingToken: "secret-track-token-1" },
        "secret-track-token-1",
      ),
    ).toBe(false);
    expect(
      canClaimGuestOrder({ memberId: undefined, trackingToken: undefined }, "any"),
    ).toBe(false);
  });

  it("links an unclaimed table diner to the signed-in member and refuses to overwrite an already-linked seat", () => {
    const memberId = "member_1" as Id<"members">;
    const otherMemberId = "member_2" as Id<"members">;
    const diners: ReadonlyArray<TableDinerEntry> = [
      {
        id: "diner_guest",
        dinerToken: "secret-diner-token",
        name: "Guest",
        avatarId: 0,
      },
      {
        id: "diner_linked",
        dinerToken: "other-token",
        name: "Sara",
        avatarId: 2,
        memberId: otherMemberId,
      },
    ];

    const linked = linkGuestDinerToMember(diners, 0, {
      memberId,
      name: "Ahmed Hesham",
      avatarId: 4,
      avatarStyle: "face",
      dietaryNote: "No peanuts",
    });

    expect(linked).not.toBeNull();
    expect(linked?.[0]).toMatchObject({
      id: "diner_guest",
      memberId,
      name: "Ahmed Hesham",
      avatarId: 4,
      dietaryNote: "No peanuts",
    });
    expect(linked?.[1]).toEqual(diners[1]);

    // Refuses to hijack an already-claimed seat
    expect(
      linkGuestDinerToMember(diners, 1, {
        memberId,
        name: "Ahmed Hesham",
        avatarId: 4,
        dietaryNote: "",
      }),
    ).toBeNull();
  });

  it("deduplicates and caps merged guest favorites at 40 dishes", () => {
    const existing = ["dish-a", "dish-b"];
    const incoming = ["dish-b", "dish-c"];
    expect(mergeMemberFavorites(existing, incoming)).toEqual([
      "dish-a",
      "dish-b",
      "dish-c",
    ]);

    const many = Array.from({ length: 50 }, (_, idx) => `dish-${idx}`);
    expect(mergeMemberFavorites([], many)).toHaveLength(40);
  });
});
