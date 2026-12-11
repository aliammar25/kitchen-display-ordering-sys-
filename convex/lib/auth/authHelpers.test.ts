import { describe, expect, it } from "vitest";
import {
  buildAnonymizedMemberPatch,
  isMemberActiveStaff,
  isMemberDeleted,
  isMemberDeletedOrDisabled,
  resolveMemberInviteState,
  sanitizeDisplayName,
  STAFF_INVITE_TTL_MS,
} from "./authHelpers";
import { countActiveAdminRecords } from "./rbac";

describe("privacy-preserving member soft-delete", () => {
  it("scrubs all PII, uses a unique non-colliding placeholder email, and sets disabled + deletedAtMs", () => {
    const now = 1_795_000_000_000;
    const patch = buildAnonymizedMemberPatch("member_abc123", now);

    expect(patch.name).toBe("Former Guest");
    expect(patch.email).toBe("deleted+member_abc123@deleted.local");
    expect(patch.firstName).toBeUndefined();
    expect(patch.lastName).toBeUndefined();
    expect(patch.phone).toBeUndefined();
    expect(patch.birthday).toBeUndefined();
    expect(patch.gender).toBeUndefined();
    expect(patch.googleSub).toBeUndefined();
    expect(patch.avatarImageUrl).toBeUndefined();
    expect(patch.dietaryNote).toBe("");
    expect(patch.favoriteDishIds).toEqual([]);
    expect(patch.role).toBe("customer");
    expect(patch.disabled).toBe(true);
    expect(patch.deletedAtMs).toBe(now);
    expect(isMemberDeleted(patch)).toBe(true);
    expect(isMemberDeleted({})).toBe(false);
  });

  it("excludes soft-deleted accounts from active admin counts", () => {
    const activeCount = countActiveAdminRecords([
      { disabled: false, invitePendingClaim: false },
      { disabled: true, deletedAtMs: 1_795_000_000_000 },
      { disabled: false, deletedAtMs: 1_795_000_000_000 },
    ]);
    expect(activeCount).toBe(1);
  });

  it("centralizes deleted/disabled and staff invite validity checks", () => {
    const now = 1_795_000_000_000;
    expect(isMemberDeletedOrDisabled({})).toBe(false);
    expect(isMemberDeletedOrDisabled({ disabled: true })).toBe(true);
    expect(isMemberDeletedOrDisabled({ deletedAtMs: now })).toBe(true);
    expect(isMemberActiveStaff({ disabled: false })).toBe(true);
    expect(isMemberActiveStaff({ invitePendingClaim: true })).toBe(false);

    expect(resolveMemberInviteState({}, now)).toEqual({ status: "none" });
    expect(
      resolveMemberInviteState(
        {
          invitePendingClaim: true,
          invitedRole: "cashier",
          invitedAtMs: now - 60_000,
        },
        now,
      ),
    ).toEqual({
      status: "active",
      invitedRole: "cashier",
      invitedAtMs: now - 60_000,
    });
    expect(
      resolveMemberInviteState(
        {
          invitePendingClaim: true,
          invitedRole: "kitchen",
          invitedAtMs: now - STAFF_INVITE_TTL_MS - 1,
        },
        now,
      ),
    ).toEqual({ status: "expired" });
    expect(
      resolveMemberInviteState(
        {
          invitePendingClaim: true,
          invitedRole: "customer",
          invitedAtMs: now - 1000,
        },
        now,
      ),
    ).toEqual({ status: "expired" });
  });
});

describe("sanitizeDisplayName (server)", () => {
  it("counts code points like the server, so both keep the same name", () => {
    expect(sanitizeDisplayName("Ahmed " + "a\u0301".repeat(18))).toBe("Ahmed");
    expect(sanitizeDisplayName("👨‍👩‍👧‍👦".repeat(4) + " Ahmed Hesham")).toBe("👨‍👩‍👧‍👦".repeat(3) + "👨‍👩");
  });

  it("matches the client rule for compound and long names", () => {
    expect(sanitizeDisplayName("يوسف عبد الرحمن محمد")).toBe("يوسف عبد الرحمن");
    expect(sanitizeDisplayName("Youssef Abd El Rahman Ali")).toBe("Youssef Abd El Rahman");
    expect(sanitizeDisplayName("Abdelrahman Elshennawy")).toBe("Abdelrahman Elshennawy");
    expect(sanitizeDisplayName("  Ahmed   Hesham  Extra ")).toBe("Ahmed Hesham");
  });
});
