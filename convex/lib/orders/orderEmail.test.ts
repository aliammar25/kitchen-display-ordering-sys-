import { describe, expect, it } from "vitest";
import { buildOrderCancelledEmail } from "./orderEmail";

describe("buildOrderCancelledEmail", () => {
  const baseParams = {
    ticketCode: "KR-U9HBWA",
    tableNumber: "1",
    guestName: "Ahmed <script>alert(1)</script>",
    totalPiasters: 33_000,
    refundablePiasters: 33_000,
    refundStatus: "pending" as const,
    cancellationCode: "service_close" as const,
    cancelledReason: "Service closed <img src=x onerror=alert(1)>",
    items: [
      {
        nameEn: "Smoked Smash Burger",
        nameAr: "سماش برجر مدخن",
        quantity: 2,
        lineTotalPiasters: 33_000,
      },
    ],
    logoUrl: "https://krave.ahmedhesham.workers.dev/logos/krave-logo.png",
    trackUrl: "https://krave.ahmedhesham.workers.dev/track/KR-U9HBWA",
  };

  it("escapes dynamic HTML fields and renders bilingual EN/AR details and tracker link", () => {
    const built = buildOrderCancelledEmail(baseParams);
    expect(built.subject).toContain("KR-U9HBWA");
    expect(built.html).not.toContain("<script>");
    expect(built.html).not.toContain("<img src=x");
    expect(built.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(built.html).toContain("#KR-U9HBWA");
    expect(built.html).toContain("Table 1");
    expect(built.html).toContain("ترابيزة 1");
    expect(built.html).toContain("330 EGP");
    expect(built.html).toContain("330 ج.م");
    expect(built.html).toContain(
      "https://krave.ahmedhesham.workers.dev/track/KR-U9HBWA",
    );
    expect(built.html).toContain("Stripe refund initiated");
    expect(built.html).toContain("تم بدء رد المبلغ عبر Stripe");
    expect(built.text).toContain("KR-U9HBWA");
    expect(built.text).toContain("Smoked Smash Burger");
  });

  it("renders distinct refund copy for succeeded, failed, manual_cashier, and none", () => {
    const succeeded = buildOrderCancelledEmail({
      ...baseParams,
      refundStatus: "succeeded",
      cancellationCode: "kitchen_timeout",
    });
    expect(succeeded.html).toContain("Refunded 330 EGP via Stripe");
    expect(succeeded.html).toContain("تم رد مبلغ 330 ج.م عبر Stripe");
    expect(succeeded.html).toContain("45 minutes");

    const failed = buildOrderCancelledEmail({
      ...baseParams,
      refundStatus: "failed",
      cancellationCode: "staff_void",
    });
    expect(failed.html).toContain("Refund requires staff assistance");
    expect(failed.html).toContain("الاسترداد يحتاج مساعدة الفريق");

    const manual = buildOrderCancelledEmail({
      ...baseParams,
      refundStatus: "manual_cashier",
      cancellationCode: "table_closed",
    });
    expect(manual.html).toContain("Cash refund ready at counter");
    expect(manual.html).toContain("استرداد نقدي جاهز عند الكاشير");

    const none = buildOrderCancelledEmail({
      ...baseParams,
      refundablePiasters: 0,
      refundStatus: "none",
      cancellationCode: "unpaid_timeout",
    });
    expect(none.html).toContain("No charge was captured");
    expect(none.html).toContain("لم يتم خصم أي مبلغ");
  });

  it("shows the free table-perk dish as Free in both languages", () => {
    const built = buildOrderCancelledEmail({
      ...baseParams,
      items: [
        ...baseParams.items,
        {
          nameEn: "Sparkling Karkadeh Mint",
          nameAr: "كركديه فوار بالنعناع",
          quantity: 1,
          lineTotalPiasters: 0,
          complimentary: true,
        },
      ],
    });
    expect(built.html).toContain("Sparkling Karkadeh Mint");
    expect(built.html).toContain(">Free<");
    expect(built.html).toContain(">هدية<");
    expect(built.text).toContain("Sparkling Karkadeh Mint (كركديه فوار بالنعناع): Free");
  });

  it("uses the website look: light page, white card, PNG wordmark, brand button", () => {
    const built = buildOrderCancelledEmail(baseParams);
    expect(built.html).toContain("#f4f1ec");
    expect(built.html).toContain("border-radius:24px");
    expect(built.html).toContain("#e33c05");
    expect(built.html).not.toContain("#18181B");
    expect(built.html).toContain('dir="rtl"');
  });
});
