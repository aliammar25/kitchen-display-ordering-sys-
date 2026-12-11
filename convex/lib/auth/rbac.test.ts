import { describe, expect, it } from "vitest";
import {
  checkExpectedRole,
  countActiveAdminRecords,
  FLOOR_STAFF_ROLES,
  isBootstrapAdminEmail,
  isFloorStaffRole,
  normalizeMemberRole,
  parseBootstrapAdminEmails,
} from "./rbac";

describe("RBAC pure helpers", () => {
  it("normalizes valid member roles and defaults invalid/missing roles to customer", () => {
    expect(normalizeMemberRole("admin")).toBe("admin");
    expect(normalizeMemberRole("kitchen")).toBe("kitchen");
    expect(normalizeMemberRole("cashier")).toBe("cashier");
    expect(normalizeMemberRole("floor")).toBe("floor");
    expect(normalizeMemberRole("customer")).toBe("customer");
    expect(normalizeMemberRole(undefined)).toBe("customer");
    expect(normalizeMemberRole("superadmin")).toBe("customer");
    expect(normalizeMemberRole(42)).toBe("customer");
  });

  it("grants floor table functions to floor, cashier and admin only", () => {
    expect([...FLOOR_STAFF_ROLES]).toEqual(["floor", "cashier", "admin"]);
    expect(isFloorStaffRole("floor")).toBe(true);
    expect(isFloorStaffRole("cashier")).toBe(true);
    expect(isFloorStaffRole("admin")).toBe(true);
    expect(isFloorStaffRole("kitchen")).toBe(false);
    expect(isFloorStaffRole("customer")).toBe(false);
    expect(isFloorStaffRole(undefined)).toBe(false);
  });

  it("parses comma-separated ADMIN_BOOTSTRAP_EMAILS case-insensitively", () => {
    const parsed = parseBootstrapAdminEmails(
      " Owner@Krave.eg , manager@krave.eg, , invalid-entry ",
    );
    expect(parsed.has("owner@krave.eg")).toBe(true);
    expect(parsed.has("manager@krave.eg")).toBe(true);
    expect(parsed.has("invalid-entry")).toBe(false);
    expect(parsed.size).toBe(2);
  });

  it("checks bootstrap admin email against process.env.ADMIN_BOOTSTRAP_EMAILS", () => {
    const previous = process.env.ADMIN_BOOTSTRAP_EMAILS;
    try {
      process.env.ADMIN_BOOTSTRAP_EMAILS = "boss@krave.eg, ops@krave.eg";
      expect(isBootstrapAdminEmail("BOSS@KRAVE.EG")).toBe(true);
      expect(isBootstrapAdminEmail("ops@krave.eg")).toBe(true);
      expect(isBootstrapAdminEmail("guest@krave.eg")).toBe(false);
    } finally {
      if (previous === undefined) {
        delete process.env.ADMIN_BOOTSTRAP_EMAILS;
      } else {
        process.env.ADMIN_BOOTSTRAP_EMAILS = previous;
      }
    }
  });

  it("counts only non-disabled active admin records", () => {
    expect(
      countActiveAdminRecords([
        { disabled: undefined },
        { disabled: false },
        { disabled: true },
      ]),
    ).toBe(2);
    expect(countActiveAdminRecords([{ disabled: true }])).toBe(0);
  });

  it("accepts a role edit only while the admin's screen still shows that role", () => {
    expect(checkExpectedRole("cashier", "cashier")).toEqual({ ok: true });
    expect(checkExpectedRole(undefined, "floor")).toEqual({ ok: true });

    expect(checkExpectedRole("cashier", "floor")).toEqual({
      ok: false,
      errorEn:
        "This person's role was just changed by someone else. Reload and try again.",
      errorAr: "حد تاني غيّر دور الشخص ده دلوقتي. حدّث الصفحة وجرب تاني.",
    });
  });
});
