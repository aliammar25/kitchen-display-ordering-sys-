/**
 * Bilingual (EN/AR) email for cancelled orders and Stripe/cashier refund updates.
 * Orders don't store a language, so the email has an English part and an Arabic part.
 *
 * All dynamic strings are escaped before interpolation. Layout and colors come from
 * the shared email layout so they match the website.
 */
import {
  DEFAULT_EMAIL_VENUE,
  emailButton,
  emailDetailRows,
  emailDivider,
  emailEyebrow,
  emailHeading,
  emailLanguageSection,
  emailNotice,
  emailParagraph,
  emailSubheading,
  emailVenueFooter,
  escapeHtml,
  renderEmailShell,
  type EmailTone,
  type EmailVenue,
} from "../core/emailLayout";

export { escapeHtml };
export type OrderEmailRefundStatus =
  | "none"
  | "pending"
  | "succeeded"
  | "failed"
  | "manual_cashier";

export type OrderEmailCancellationCode =
  | "kitchen_timeout"
  | "service_close"
  | "unpaid_timeout"
  | "table_closed"
  | "staff_void"
  | "guest_cancelled"
  | "sold_out";

export interface OrderCancelledEmailItem {
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly lineTotalPiasters: number;
  /** The free table-perk dish: shown as "Free" instead of a price. */
  readonly complimentary?: boolean;
}

export interface OrderCancelledEmailParams {
  readonly ticketCode: string;
  readonly tableNumber: string;
  readonly guestName: string;
  readonly totalPiasters: number;
  readonly refundablePiasters: number;
  readonly refundStatus: OrderEmailRefundStatus;
  readonly cancellationCode: OrderEmailCancellationCode;
  readonly cancelledReason: string;
  readonly items: ReadonlyArray<OrderCancelledEmailItem>;
  readonly logoUrl: string;
  readonly trackUrl: string;
  readonly venue?: EmailVenue;
}

export interface BuiltOrderCancelledEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}


function formatEmailEgp(piasters: number, isAr: boolean): string {
  const egp = Math.max(0, Math.round(piasters)) / 100;
  const formatted = Number.isInteger(egp) ? String(egp) : egp.toFixed(2);
  return isAr ? `${formatted} ج.م` : `${formatted} EGP`;
}

interface BilingualCopy {
  readonly en: string;
  readonly ar: string;
}

interface RefundEmailCopy {
  readonly titleEn: string;
  readonly titleAr: string;
  readonly detailEn: string;
  readonly detailAr: string;
  readonly tone: EmailTone;
}

function getCancellationCopy(code: OrderEmailCancellationCode): BilingualCopy {
  switch (code) {
    case "kitchen_timeout":
      return {
        en: "The kitchen did not start preparing this ticket within 45 minutes.",
        ar: "لم يبدأ المطبخ في تحضير الطلب خلال 45 دقيقة.",
      };
    case "service_close":
      return {
        en: "Restaurant service closed for the day before kitchen preparation started.",
        ar: "انتهت ساعات العمل اليومية للمطعم قبل بدء تحضير الطلب.",
      };
    case "unpaid_timeout":
      return {
        en: "The order wasn't fully paid within 20 minutes, so it was released.",
        ar: "الطلب ما اتدفعش بالكامل خلال 20 دقيقة، فاتلغى.",
      };
    case "table_closed":
      return {
        en: "The table session was closed before kitchen preparation began.",
        ar: "تم إغلاق جلسة الترابيزة قبل بدء تحضير الطلب.",
      };
    case "staff_void":
      return {
        en: "Cancelled by our restaurant team.",
        ar: "تم إلغاء الطلب بواسطة فريق المطعم.",
      };
    case "guest_cancelled":
      return {
        en: "Cancelled at your request.",
        ar: "تم إلغاء الطلب بناءً على طلبك.",
      };
    case "sold_out":
      return {
        en: "A dish sold out before the cards were charged, so nothing was charged. Please order again.",
        ar: "طبق خلص قبل ما الكروت تتخصم، فمفيش أي مبلغ اتخصم. اطلبوا تاني.",
      };
  }
}

function getRefundCopy(
  refundStatus: OrderEmailRefundStatus,
  refundablePiasters: number,
  ticketCode: string,
): RefundEmailCopy {
  const amountEn = formatEmailEgp(refundablePiasters, false);
  const amountAr = formatEmailEgp(refundablePiasters, true);

  switch (refundStatus) {
    case "pending":
      return {
        titleEn: `Stripe refund initiated (${amountEn})`,
        titleAr: `تم بدء رد المبلغ عبر Stripe (${amountAr})`,
        detailEn:
          "Your automatic Stripe refund has been submitted. Depending on your bank, funds typically appear on your card within 5–10 business days.",
        detailAr:
          "تم إرسال طلب الاسترداد التلقائي عبر Stripe إلى بطاقتك. يصل المبلغ عادة خلال 5 إلى 10 أيام عمل حسب البنك.",
        tone: "success",
      };
    case "succeeded":
      return {
        titleEn: `Refunded ${amountEn} via Stripe`,
        titleAr: `تم رد مبلغ ${amountAr} عبر Stripe`,
        detailEn:
          "Your refund has been processed by Stripe back to your original payment method.",
        detailAr: "تمت معالجة الاسترداد بنجاح عبر Stripe إلى وسيلة الدفع الأصلية.",
        tone: "success",
      };
    case "failed":
      return {
        titleEn: `Refund requires staff assistance (${amountEn})`,
        titleAr: `الاسترداد يحتاج مساعدة الفريق (${amountAr})`,
        detailEn: `Our automatic Stripe refund encountered an error. Please contact our team or visit the Maadi counter with #${ticketCode} so we can refund you immediately.`,
        detailAr: `حدثت مشكلة أثناء تنفيذ الاسترداد التلقائي. برجاء التواصل معنا أو زيارة فرع المعادي بكود #${ticketCode} لإتمام الرد فوراً.`,
        tone: "danger",
      };
    case "manual_cashier":
      return {
        titleEn: `Cash refund ready at counter (${amountEn})`,
        titleAr: `استرداد نقدي جاهز عند الكاشير (${amountAr})`,
        detailEn: `This order was paid at the counter. Show #${ticketCode} to our cashier in Maadi for an immediate cash refund.`,
        detailAr: `تم دفع هذا الطلب عند الكاشير. اعرض الكود #${ticketCode} للكاشير في فرع المعادي لاستلام المبلغ نقداً فوراً.`,
        tone: "warning",
      };
    case "none":
    default:
      return {
        titleEn: "No charge was captured",
        titleAr: "لم يتم خصم أي مبلغ",
        detailEn: "This order was unpaid, so no payment was taken from your card.",
        detailAr: "كان هذا الطلب بانتظار الدفع ولم يتم خصم أي مبلغ من بطاقتك.",
        tone: "neutral",
      };
  }
}

function itemPrice(item: OrderCancelledEmailItem, isAr: boolean): string {
  if (item.complimentary === true) {
    return isAr ? "هدية" : "Free";
  }
  return formatEmailEgp(item.lineTotalPiasters, isAr);
}

export function buildOrderCancelledEmail(
  params: OrderCancelledEmailParams,
): BuiltOrderCancelledEmail {
  const venue = params.venue ?? DEFAULT_EMAIL_VENUE;
  const safeCode = escapeHtml(params.ticketCode);
  const safeTable = escapeHtml(params.tableNumber);
  const safeGuest = escapeHtml(params.guestName);

  const reasonCopy = getCancellationCopy(params.cancellationCode);
  const refundCopy = getRefundCopy(
    params.refundStatus,
    params.refundablePiasters,
    params.ticketCode,
  );
  const totalEn = formatEmailEgp(params.totalPiasters, false);
  const totalAr = formatEmailEgp(params.totalPiasters, true);

  const itemRows = (isAr: boolean) =>
    params.items.map((item) => ({
      label: `${item.quantity}× ${isAr ? item.nameAr : item.nameEn}`,
      valueHtml:
        item.complimentary === true
          ? `<span style="color:#1e7a46;">${itemPrice(item, isAr)}</span>`
          : escapeHtml(itemPrice(item, isAr)),
    }));

  const englishHtml = [
    emailEyebrow("Order cancelled", "danger"),
    emailHeading(`Order <bdi dir="ltr">#${safeCode}</bdi> was cancelled`),
    emailParagraph(
      `Hi <bdi dir="auto">${safeGuest}</bdi>. Table ${safeTable}: ${escapeHtml(reasonCopy.en)}`,
    ),
    emailNotice({
      tone: refundCopy.tone,
      title: refundCopy.titleEn,
      detail: refundCopy.detailEn,
      locale: "en",
    }),
    emailDetailRows(
      [
        ...itemRows(false),
        { label: "Total", valueHtml: escapeHtml(totalEn), emphasis: true },
      ],
      "en",
    ),
  ].join("");

  const arabicHtml = emailLanguageSection(
    "ar",
    [
      emailSubheading(
        `طلبك رقم <bdi dir="ltr">#${safeCode}</bdi> اتلغى (ترابيزة ${safeTable})`,
      ),
      emailParagraph(escapeHtml(reasonCopy.ar)),
      emailNotice({
        tone: refundCopy.tone,
        title: refundCopy.titleAr,
        detail: refundCopy.detailAr,
        locale: "ar",
      }),
      emailDetailRows(
        [
          ...itemRows(true),
          { label: "الإجمالي", valueHtml: escapeHtml(totalAr), emphasis: true },
        ],
        "ar",
      ),
    ].join(""),
  );

  const bodyHtml = [
    englishHtml,
    emailDivider(),
    arabicHtml,
    emailButton(params.trackUrl, "Track order and refund &middot; تابع الطلب"),
    emailParagraph(`Staff note: ${escapeHtml(params.cancelledReason)}`, {
      small: true,
    }),
  ].join("");

  const html = renderEmailShell({
    locale: "en",
    title: `Order #${params.ticketCode} cancelled`,
    preheader: `${refundCopy.titleEn}. ${refundCopy.titleAr}.`,
    logoUrl: params.logoUrl,
    brandName: venue.brandNameEn,
    bodyHtml,
    footerLinesHtml: [
      ...emailVenueFooter(venue, "en"),
      ...emailVenueFooter(venue, "ar").map(
        (line) => `<span dir="rtl">${line}</span>`,
      ),
    ],
  });

  const itemsText = params.items
    .map(
      (item) =>
        `- ${item.quantity}x ${item.nameEn} (${item.nameAr}): ${itemPrice(item, false)}`,
    )
    .join("\n");

  const text = [
    `Hi ${params.guestName},`,
    "",
    `Order #${params.ticketCode} (Table ${params.tableNumber}) was cancelled.`,
    `Reason: ${reasonCopy.en} (${params.cancelledReason})`,
    `${refundCopy.titleEn}: ${refundCopy.detailEn}`,
    "",
    `أهلاً ${params.guestName}،`,
    `تم إلغاء الطلب رقم #${params.ticketCode} (ترابيزة ${params.tableNumber}).`,
    `السبب: ${reasonCopy.ar}`,
    `${refundCopy.titleAr}: ${refundCopy.detailAr}`,
    "",
    "Items / الأصناف:",
    itemsText,
    `Total / الإجمالي: ${totalEn} (${totalAr})`,
    "",
    `Track order & refund status: ${params.trackUrl}`,
  ].join("\n");

  const subject = `Order #${params.ticketCode} cancelled · ${venue.brandNameEn} | طلبك اتلغى`;

  return { subject, text, html };
}
