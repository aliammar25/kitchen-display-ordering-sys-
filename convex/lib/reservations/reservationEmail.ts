/**
 * Bilingual (EN/AR) emails for reservation confirmations, edits and cancellations.
 *
 * Guest-provided strings (name, special request) are escaped before interpolation.
 * Layout and colors come from the shared email layout so they match the website.
 */
import { formatMinutesTo12Hour, parseTimeSlotToMinutes } from "./reservationTime";
import {
  DEFAULT_EMAIL_VENUE,
  emailButton,
  emailDetailRows,
  emailEyebrow,
  emailHeading,
  emailLinkFallback,
  emailNotice,
  emailParagraph,
  emailVenueFooter,
  escapeHtml,
  renderEmailShell,
  type EmailLocale,
  type EmailTone,
  type EmailVenue,
} from "../core/emailLayout";

export type ReservationEmailEvent = "confirmed" | "updated" | "cancelled" | "reminder" | "missed";

function byEvent<T>(event: ReservationEmailEvent, options: Readonly<Record<ReservationEmailEvent, T>>): T {
  return options[event];
}
export type { EmailLocale };


function formatZoneDisplay(zone: string | undefined, isAr: boolean): string {
  switch (zone) {
    case "patio":
      return isAr ? "التراس · شارع 9" : "Road 9 Patio";
    case "chef-counter":
      return isAr ? "كاونتر الشيف" : "Chef's Counter";
    case "private":
      return isAr ? "طاولات العائلات والخاصة" : "Private Dining";
    case "indoor":
    default:
      return isAr ? "الصالة الرئيسية" : "Main Dining Hall";
  }
}

function formatOccasionDisplay(
  occasion: string | undefined,
  isAr: boolean,
): string | null {
  switch (occasion) {
    case "birthday":
      return isAr ? "عيد ميلاد" : "Birthday Celebration";
    case "anniversary":
      return isAr ? "ذكرى سنوية" : "Anniversary";
    case "family":
      return isAr ? "عزومة عائلية" : "Family Gathering";
    case "business":
      return isAr ? "غداء أو عشاء عمل" : "Business Dinner";
    case "date":
      return isAr ? "عشاء خاص" : "Date Night";
    default:
      return null;
  }
}

export interface ReservationTicketEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export function buildReservationTicketEmail(params: {
  readonly event?: ReservationEmailEvent;
  readonly locale?: EmailLocale;
  readonly code: string;
  readonly name: string;
  readonly phone: string;
  readonly date: string;
  readonly time: string;
  readonly guests: number;
  readonly logoUrl: string;
  readonly manageUrl: string;
  /** Where "Book another table" goes after a cancelled or missed booking. */
  readonly bookAgainUrl?: string;
  readonly assignedTableNumbers?: ReadonlyArray<string>;
  readonly assignedZone?: string;
  readonly seatingDurationMinutes?: number;
  readonly occasion?: string;
  readonly specialRequest?: string;
  readonly venue?: EmailVenue;
}): ReservationTicketEmail {
  const event: ReservationEmailEvent = params.event ?? "confirmed";
  const isAr = params.locale === "ar";
  const locale: EmailLocale = isAr ? "ar" : "en";
  const venue = params.venue ?? DEFAULT_EMAIL_VENUE;

  const safeName = escapeHtml(params.name);
  // Times are stored in English ("8:00 PM"); Arabic emails read them as "8:00 م".
  const slotMinutes = parseTimeSlotToMinutes(params.time);
  const timeLabel = isAr && slotMinutes !== null ? formatMinutesTo12Hour(slotMinutes, true) : params.time;
  const isClosedOut = event === "cancelled" || event === "missed";
  const ctaUrl = isClosedOut && params.bookAgainUrl ? params.bookAgainUrl : params.manageUrl;
  const safeCode = escapeHtml(params.code);

  const tablesLabel =
    params.assignedTableNumbers && params.assignedTableNumbers.length > 0
      ? params.assignedTableNumbers.length === 1
        ? isAr
          ? `ترابيزة T${escapeHtml(params.assignedTableNumbers[0]!)}`
          : `Table T${escapeHtml(params.assignedTableNumbers[0]!)}`
        : isAr
          ? `ترابيزات متصلة ${params.assignedTableNumbers.map((t) => `T${escapeHtml(t)}`).join(" + ")}`
          : `Tables ${params.assignedTableNumbers.map((t) => `T${escapeHtml(t)}`).join(" + ")} (Combined)`
      : isAr
        ? "بتتحدد لما توصل"
        : "Assigned when you arrive";

  const zoneLabel = formatZoneDisplay(params.assignedZone, isAr);
  const durationMin =
    params.seatingDurationMinutes ?? (params.guests <= 4 ? 90 : 120);
  const occasionLabel = formatOccasionDisplay(params.occasion, isAr);
  const cleanedNote = params.specialRequest?.trim();

  const statusTone = byEvent<EmailTone>(event, {
    confirmed: "success",
    updated: "warning",
    cancelled: "danger",
    reminder: "success",
    missed: "warning",
  });
  const statusSubtitle = byEvent(event, {
    confirmed: isAr ? "الحجز اتأكد" : "Reservation confirmed",
    updated: isAr ? "الحجز اتعدّل" : "Reservation updated",
    cancelled: isAr ? "الحجز اتلغى" : "Reservation cancelled",
    reminder: isAr ? "تذكير بالحجز" : "Reservation reminder",
    missed: isAr ? "الحجز اتفوّت" : "Booking missed",
  });
  const nameHtml = `<bdi dir="auto">${safeName}</bdi>`;
  const headline = byEvent(event, {
    confirmed: isAr ? `مستنيينك قريب يا ${nameHtml}.` : `See you soon, ${nameHtml}.`,
    updated: isAr ? `تم تحديث تفاصيل حجزك يا ${nameHtml}.` : `Your booking has changed, ${nameHtml}.`,
    cancelled: isAr ? `تم إلغاء حجزك يا ${nameHtml}.` : `Your booking is cancelled, ${nameHtml}.`,
    reminder: isAr ? `ترابيزتك مستنياك يا ${nameHtml}.` : `Your table is coming up, ${nameHtml}.`,
    missed: isAr ? `افتقدناك يا ${nameHtml}.` : `We missed you, ${nameHtml}.`,
  });
  const leadBody = byEvent(event, {
    confirmed: isAr
      ? "اعرض كود الحجز أو الـ QR من حسابك عند الاستقبال لما توصل."
      : "Show your booking code or the QR code in your account at the host desk when you arrive.",
    updated: isAr
      ? "دي تفاصيل حجزك الجديدة. اعرضها عند الاستقبال لما توصل."
      : "Here are your new details. Show this booking at the host desk when you arrive.",
    cancelled: isAr
      ? "الترابيزة اتحررت. هنكون مبسوطين نستقبلك مرة تانية."
      : "Your table has been released. We'd love to host you another time.",
    reminder: isAr
      ? "لو مش هتقدر تيجي، من فضلك الغي الحجز من الزرار تحت عشان ضيف تاني ياخد الترابيزة."
      : "If you can't make it, please cancel with the button below so another guest can have the table.",
    missed: isAr
      ? "الترابيزة اتحررت بعد 20 دقيقة من ميعاد حجزك. لو ده حصل بالغلط، كلمنا."
      : "Your table was released 20 minutes after your booking time. If we got this wrong, please call us.",
  });
  const ctaLabel =
    isClosedOut
      ? isAr
        ? "احجز ميعاد جديد"
        : "Book another table"
      : isAr
        ? "افتح الحجز أو عدّله"
        : "View, change or cancel";
  const missedPolicy = isAr
    ? "لو فوّت حجزين خلال 90 يوم من غير ما تلغي، الحجز أونلاين بيتوقف 30 يوم."
    : "Missing two bookings within 90 days without cancelling pauses online booking for 30 days.";

  const detailRows = [
    { label: isAr ? "كود الحجز" : "Booking code", valueHtml: `<bdi dir="ltr">#${safeCode}</bdi>`, emphasis: true },
    { label: isAr ? "التاريخ" : "Date", valueHtml: `<bdi dir="ltr">${escapeHtml(params.date)}</bdi>` },
    {
      label: isAr ? "الميعاد" : "Time",
      valueHtml: `<bdi dir="ltr">${escapeHtml(timeLabel)}</bdi> &middot; ${durationMin} ${isAr ? "دقيقة" : "min"}`,
    },
    { label: isAr ? "الترابيزة" : "Table", valueHtml: tablesLabel },
    { label: isAr ? "المكان" : "Area", valueHtml: escapeHtml(zoneLabel) },
    {
      label: isAr ? "عدد الأفراد" : "Guests",
      valueHtml: isAr
        ? `${params.guests} ${params.guests === 1 ? "فرد" : "أفراد"}`
        : `${params.guests} ${params.guests === 1 ? "guest" : "guests"}`,
    },
    { label: isAr ? "الموبايل" : "Phone", valueHtml: `<bdi dir="ltr">${escapeHtml(params.phone)}</bdi>` },
    ...(occasionLabel
      ? [{ label: isAr ? "المناسبة" : "Occasion", valueHtml: escapeHtml(occasionLabel) }]
      : []),
    ...(cleanedNote
      ? [{ label: isAr ? "طلب خاص" : "Request", valueHtml: `<bdi dir="auto">${escapeHtml(cleanedNote)}</bdi>` }]
      : []),
  ];

  const bodyHtml = [
    emailEyebrow(statusSubtitle, statusTone),
    emailHeading(headline),
    emailParagraph(escapeHtml(leadBody)),
    emailDetailRows(detailRows, locale),
    event === "cancelled"
      ? ""
      : event === "missed"
        ? emailNotice({
            tone: "warning",
            title: isAr ? "سياسة الحجوزات الفايتة" : "Missed-booking policy",
            detail: missedPolicy,
            locale,
          })
        : emailNotice({
          tone: "warning",
          title: isAr ? "بنستناك 20 دقيقة" : "We hold your table for 20 minutes",
          detail: isAr
            ? `لو اتأخرت أكتر من 20 دقيقة بعد ميعادك، الترابيزة بتتحرر تلقائيا. تقدر تعدّل الميعاد أونلاين لحد ساعتين قبله. ${missedPolicy}`
            : `If you're more than 20 minutes late, the table is released. You can change the time online up to 2 hours before. ${missedPolicy}`,
          locale,
        }),
    emailButton(ctaUrl, escapeHtml(ctaLabel)),
    emailLinkFallback(ctaUrl, isAr ? "أو افتح الرابط ده:" : "Or open this link:"),
  ].join("");

  const html = renderEmailShell({
    locale,
    title: `${statusSubtitle} #${params.code}`,
    preheader: isAr
      ? `${statusSubtitle}: ${params.date} الساعة ${timeLabel}، ${params.guests} أفراد.`
      : `${statusSubtitle}: ${params.date} at ${params.time}, ${params.guests} ${params.guests === 1 ? "guest" : "guests"}.`,
    logoUrl: params.logoUrl,
    brandName: isAr ? venue.brandNameAr : venue.brandNameEn,
    bodyHtml,
    footerLinesHtml: emailVenueFooter(venue, locale, { withDirections: !isClosedOut }),
  });

  const cleanTablesText = tablesLabel
    .replaceAll("&amp;", "&")
    .replaceAll("&#39;", "'");

  const text = isAr
    ? [
        `أهلاً ${params.name}،`,
        "",
        statusSubtitle,
        `كود الحجز: #${params.code}`,
        `التاريخ: ${params.date}`,
        `الميعاد: ${timeLabel} (${durationMin} دقيقة)`,
        `الترابيزة: ${cleanTablesText}`,
        `المنطقة: ${zoneLabel}`,
        `عدد الأفراد: ${params.guests}`,
        `الموبايل: ${params.phone}`,
        occasionLabel ? `المناسبة: ${occasionLabel}` : null,
        cleanedNote ? `طلب خاص: ${cleanedNote}` : null,
        event === "missed"
          ? `\n${leadBody}\n${missedPolicy}`
          : event !== "cancelled"
            ? `\nسياسة المهلة: بنحتفظ بترابيزتك لمدة 20 دقيقة بعد الميعاد قبل التحرير التلقائي.\n${missedPolicy}`
            : null,
        "",
        `${isClosedOut ? "احجز تاني" : "إدارة الحجز أو التذكرة"}: ${ctaUrl}`,
      ]
        .filter((line): line is string => line !== null)
        .join("\n")
    : [
        `Hi ${params.name},`,
        "",
        byEvent(event, {
          confirmed: "Your table at Krave (Maadi) is confirmed!",
          updated: "Your reservation at Krave (Maadi) has been updated.",
          cancelled: "Your reservation at Krave (Maadi) has been cancelled.",
          reminder: "A reminder of your table at Krave (Maadi). Can't make it? Please cancel below.",
          missed: `We missed you at Krave (Maadi). ${leadBody} ${missedPolicy}`,
        }),
        `Code: #${params.code}`,
        `Date: ${params.date}`,
        `Time: ${params.time} (${durationMin} min seating)`,
        `Assigned Table: ${cleanTablesText}`,
        `Zone: ${zoneLabel}`,
        `Guests: ${params.guests}`,
        `Phone: ${params.phone}`,
        occasionLabel ? `Occasion: ${occasionLabel}` : null,
        cleanedNote ? `Special Request: ${cleanedNote}` : null,
        isClosedOut
          ? null
          : `\n20-Minute Grace Policy: Your table is held for 20 minutes past your seating time before auto-releasing.\n${missedPolicy}`,
        "",
        `${isClosedOut ? "Book another table" : "View ticket, edit, or cancel"}: ${ctaUrl}`,
      ]
        .filter((line): line is string => line !== null)
        .join("\n");

  const subject = byEvent(event, {
    confirmed: isAr
      ? `تأكيد حجزك في كريف يوم ${params.date} الساعة ${timeLabel} (#${params.code})`
      : `Confirmed: Your table at Krave on ${params.date} at ${params.time} (#${params.code})`,
    updated: isAr
      ? `تم تحديث حجزك في كريف يوم ${params.date} الساعة ${timeLabel} (#${params.code})`
      : `Updated: Your table at Krave on ${params.date} at ${params.time} (#${params.code})`,
    cancelled: isAr
      ? `تم إلغاء حجزك في كريف يوم ${params.date} (#${params.code})`
      : `Cancelled: Your Krave reservation on ${params.date} (#${params.code})`,
    reminder: isAr
      ? `تذكير: حجزك في كريف يوم ${params.date} الساعة ${timeLabel} (#${params.code})`
      : `Reminder: Your table at Krave on ${params.date} at ${params.time} (#${params.code})`,
    missed: isAr
      ? `افتقدناك: حجزك في كريف يوم ${params.date} (#${params.code})`
      : `We missed you: your Krave booking on ${params.date} (#${params.code})`,
  });

  return { subject, text, html };
}
