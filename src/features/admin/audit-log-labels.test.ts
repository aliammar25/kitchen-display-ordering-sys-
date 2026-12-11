/** Tests for Audit log labels. */
import { describe, expect, it } from "vitest";
import {
  formatAuditAction,
  normalizeAuditSummary,
} from "@/features/admin/audit-log-labels";

describe("audit-log-labels", () => {
  it("humanizes legacy stock.86 and new stock.sold_out actions cleanly", () => {
    expect(formatAuditAction("stock.86")).toEqual({
      labelEn: "Sold Out",
      labelAr: "نفدت الكمية",
      tone: "warning",
    });
    expect(formatAuditAction("stock.sold_out").labelEn).toBe("Sold Out");
    expect(formatAuditAction("stock.bulk_86").labelEn).toBe(
      "Category Sold Out",
    );
    expect(formatAuditAction("stock.restore").tone).toBe("positive");
  });

  it("humanizes the kitchen status change in both languages", () => {
    expect(formatAuditAction("order.kds_status_changed")).toEqual({
      labelEn: "Kitchen Status Changed",
      labelAr: "تغيير حالة الطلب في المطبخ",
      tone: "neutral",
    });
  });

  it("humanizes automated order, payment alert, and security actions", () => {
    expect(formatAuditAction("order.auto_served_service_close").labelEn).toBe(
      "Auto-Served (Close)",
    );
    expect(formatAuditAction("payment.double_collection_alert").tone).toBe(
      "danger",
    );
    expect(formatAuditAction("staff_login_denied").tone).toBe("danger");
    expect(formatAuditAction("order.auto_cancel_custom_reason").labelEn).toBe(
      "Order Auto-Cancelled",
    );
    expect(formatAuditAction("reservation.late_seat")).toEqual({
      labelEn: "Late Arrival Seated",
      labelAr: "تسكين وصول متأخر",
      tone: "warning",
    });
    expect(formatAuditAction("reservation.late_cancel").tone).toBe("warning");
    expect(formatAuditAction("staff.sessions_revoked")).toEqual({
      labelEn: "Signed Out of All Devices",
      labelAr: "خروج من كل الأجهزة",
      tone: "warning",
    });
  });

  it("normalizes legacy 86'd summaries without altering normal prose", () => {
    expect(normalizeAuditSummary("86'd extra cheesy burger")).toBe(
      "Marked extra cheesy burger sold out",
    );
    expect(normalizeAuditSummary("86'd 12 dishes")).toBe(
      "Marked 12 dishes sold out",
    );
    expect(normalizeAuditSummary("Restored extra cheesy burger")).toBe(
      "Restored extra cheesy burger",
    );
  });

  it("never leaks an English action key into the Arabic UI", () => {
    const unknown = formatAuditAction("cashier.confirm_payment_v2");
    expect(unknown.labelAr).toBe("عملية غير مصنفة");
    expect(unknown.labelEn).toContain("Cashier");
  });

  it("renders Arabic summaries instead of raw English operational prose", () => {
    expect(normalizeAuditSummary("Marked burger sold out", true)).toBe(
      "تم إيقاف burger مؤقتاً",
    );
    expect(normalizeAuditSummary("Restored burger", true)).toBe(
      "تم إرجاع burger للمنيو",
    );
    expect(normalizeAuditSummary("86'd burger", true)).toBe(
      "تم إيقاف burger مؤقتاً",
    );
    expect(normalizeAuditSummary("Changed staff role", true)).toBe(
      "تفاصيل العملية في السجل",
    );
  });
});
