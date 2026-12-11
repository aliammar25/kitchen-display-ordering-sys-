import { describe, expect, it } from "vitest";
import { buildMagicCodeEmailHtml, buildWaitlistEmailHtml } from "../auth/authEmail";
import { buildReservationTicketEmail } from "../reservations/reservationEmail";
import { emailDetailRows, escapeHtml, renderEmailShell } from "./emailLayout";

describe("email layout", () => {
  it("sets direction, language and the wordmark for Arabic emails", () => {
    const html = renderEmailShell({
      locale: "ar",
      title: "t",
      preheader: "p",
      logoUrl: "https://example.com/logos/email/krave-wordmark-ar.png",
      brandName: "كريف",
      bodyHtml: "<p>x</p>",
      footerLinesHtml: [],
    });
    expect(html).toContain('<html lang="ar-EG" dir="rtl">');
    expect(html).toContain("IBM Plex Sans Arabic");
    expect(html).toContain("krave-wordmark-ar.png");
  });

  it("aligns detail labels to the start and values to the end", () => {
    expect(emailDetailRows([{ label: "Date", valueHtml: "1" }], "en")).toMatch(
      /text-align:left;">Date<[\s\S]*text-align:right;">1</,
    );
    expect(emailDetailRows([{ label: "التاريخ", valueHtml: "1" }], "ar")).toMatch(
      /text-align:right;">التاريخ<[\s\S]*text-align:left;">1</,
    );
  });

  it("escapes HTML", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

describe("transactional emails", () => {
  it("sign-in code email shows the code and escapes the address", () => {
    const html = buildMagicCodeEmailHtml({
      code: "482913",
      logoUrl: "https://example.com/l.png",
      magicLinkUrl: "https://example.com/account?magic=abc",
      normalizedEmail: "guest<x>@example.com",
    });
    expect(html).toContain("482913");
    expect(html).toContain("guest&lt;x&gt;@example.com");
    expect(html).toContain("https://example.com/account?magic=abc");
  });

  it("waitlist email links to the menu", () => {
    const html = buildWaitlistEmailHtml({
      toEmail: "a@b.co",
      logoUrl: "https://example.com/l.png",
      menuUrl: "https://example.com/menu",
      brandNameEn: "Krave",
      fullAddress: "Road 9, Maadi, Cairo",
      operatingHoursLabelEn: "Daily 12 PM – 1 AM",
    });
    expect(html).toContain("https://example.com/menu");
    expect(html).toContain("Road 9, Maadi, Cairo");
  });

  const reservation = {
    code: "R7K2",
    name: "Sara <b>",
    phone: "+20 100 000 0000",
    date: "2026-12-20",
    time: "8:30 PM",
    guests: 4,
    logoUrl: "https://example.com/l.png",
    manageUrl: "https://example.com/reserve/manage/tok",
    assignedTableNumbers: ["5"],
    specialRequest: "Window seat <script>",
  };

  it("reservation emails cover each event in English and Arabic", () => {
    const confirmed = buildReservationTicketEmail(reservation);
    expect(confirmed.subject).toContain("Confirmed");
    expect(confirmed.html).toContain("Reservation confirmed");
    expect(confirmed.html).toContain("Table T5");
    expect(confirmed.html).toContain("20 minutes");
    expect(confirmed.html).not.toContain("<script>");
    expect(confirmed.html).toContain("Sara &lt;b&gt;");

    const cancelled = buildReservationTicketEmail({ ...reservation, event: "cancelled" });
    expect(cancelled.html).toContain("Reservation cancelled");
    expect(cancelled.html).not.toContain("20 minutes");

    const arabic = buildReservationTicketEmail({ ...reservation, locale: "ar", event: "updated" });
    expect(arabic.html).toContain('dir="rtl"');
    expect(arabic.html).toContain("الحجز اتعدّل");
    expect(arabic.html).toContain("ترابيزة T5");
  });
});
