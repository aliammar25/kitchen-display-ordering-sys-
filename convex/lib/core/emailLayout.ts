/**
 * Shared building blocks for every transactional email, so they all look like the
 * website: warm off-white page, white rounded card, the red wordmark, Plus Jakarta Sans
 * (IBM Plex Sans Arabic for Arabic), hairline dividers and one pill-shaped button.
 *
 * Email clients ignore most CSS, so everything here is table-based with inline styles.
 * Every helper that takes `*Html` expects already-escaped markup; plain strings go
 * through `escapeHtml`.
 */
export type EmailLocale = "en" | "ar";
export type EmailTone = "brand" | "success" | "warning" | "danger" | "neutral";

/** Hex versions of the website tokens in src/index.css (light theme). */
export const EMAIL_COLORS = {
  page: "#f4f1ec",
  card: "#ffffff",
  surface: "#fbfaf8",
  border: "#e8e4de",
  text: "#151312",
  muted: "#5e5a56",
  subtle: "#8a847d",
  primary: "#e33c05",
  primaryInk: "#b32100",
} as const;

const TONES: Record<EmailTone, { readonly bg: string; readonly fg: string }> = {
  brand: { bg: "#fdeee8", fg: "#b32100" },
  success: { bg: "#eaf6ef", fg: "#1e7a46" },
  warning: { bg: "#fdf3e3", fg: "#8a4b0f" },
  danger: { bg: "#fcebea", fg: "#c4281c" },
  neutral: { bg: "#f4f1ec", fg: "#5e5a56" },
};

const FONT_EN =
  "'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONT_AR =
  "'IBM Plex Sans Arabic','Plus Jakarta Sans',Tahoma,'Segoe UI',Arial,sans-serif";
const FONT_MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function emailFont(locale: EmailLocale): string {
  return locale === "ar" ? FONT_AR : FONT_EN;
}

function start(locale: EmailLocale): "left" | "right" {
  return locale === "ar" ? "right" : "left";
}

function end(locale: EmailLocale): "left" | "right" {
  return locale === "ar" ? "left" : "right";
}

/** Small rounded label above the heading, e.g. "Reservation confirmed". */
export function emailEyebrow(label: string, tone: EmailTone): string {
  const { bg, fg } = TONES[tone];
  return `<div style="margin:0 0 16px 0;"><span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:${bg};color:${fg};font-size:12px;font-weight:700;line-height:1.4;">${escapeHtml(label)}</span></div>`;
}

export function emailHeading(html: string): string {
  return `<h1 style="margin:0 0 10px 0;font-size:24px;font-weight:800;line-height:1.25;letter-spacing:-0.02em;color:${EMAIL_COLORS.text};">${html}</h1>`;
}

export function emailSubheading(html: string): string {
  return `<h2 style="margin:0 0 8px 0;font-size:18px;font-weight:800;line-height:1.35;color:${EMAIL_COLORS.text};">${html}</h2>`;
}

export function emailParagraph(html: string, options?: { readonly small?: boolean }): string {
  const small = options?.small === true;
  return `<p style="margin:0 0 ${small ? "0" : "24px"} 0;font-size:${small ? "13px" : "15px"};line-height:1.6;color:${small ? EMAIL_COLORS.subtle : EMAIL_COLORS.muted};">${html}</p>`;
}

export interface EmailDetailRow {
  readonly label: string;
  /** Already-escaped value markup. */
  readonly valueHtml: string;
  readonly emphasis?: boolean;
}

/** Label/value list on a soft surface with hairline dividers, like the app's receipt card. */
export function emailDetailRows(
  rows: ReadonlyArray<EmailDetailRow>,
  locale: EmailLocale,
): string {
  const body = rows
    .map((row, index) => {
      const divider = index === 0 ? "" : `border-top:1px solid ${EMAIL_COLORS.border};`;
      return `<tr>
          <td valign="top" style="${divider}padding:13px 18px;font-size:13px;line-height:1.5;color:${EMAIL_COLORS.muted};text-align:${start(locale)};">${escapeHtml(row.label)}</td>
          <td valign="top" style="${divider}padding:13px 18px;font-size:14px;line-height:1.5;font-weight:${row.emphasis ? "800" : "600"};color:${row.emphasis ? EMAIL_COLORS.primaryInk : EMAIL_COLORS.text};text-align:${end(locale)};">${row.valueHtml}</td>
        </tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px 0;background-color:${EMAIL_COLORS.surface};border:1px solid ${EMAIL_COLORS.border};border-radius:16px;border-collapse:separate;">${body}</table>`;
}

/** Tinted callout for refunds, policies and warnings. */
export function emailNotice(params: {
  readonly tone: EmailTone;
  readonly title: string;
  readonly detail: string;
  readonly locale: EmailLocale;
}): string {
  const { bg, fg } = TONES[params.tone];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px 0;">
      <tr>
        <td style="padding:14px 18px;border-radius:14px;background-color:${bg};text-align:${start(params.locale)};">
          <div style="font-size:14px;font-weight:700;line-height:1.5;color:${fg};">${escapeHtml(params.title)}</div>
          <div style="margin-top:2px;font-size:13px;line-height:1.6;color:${EMAIL_COLORS.muted};">${escapeHtml(params.detail)}</div>
        </td>
      </tr>
    </table>`;
}

/** Full-width primary pill button. `labelHtml` is already escaped. */
export function emailButton(href: string, labelHtml: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;">
      <tr>
        <td align="center" style="border-radius:999px;background-color:${EMAIL_COLORS.primary};">
          <a ses:no-track href="${escapeHtml(href)}" style="display:block;padding:15px 24px;border-radius:999px;font-size:15px;font-weight:700;line-height:1.2;color:#ffffff;text-decoration:none;">${labelHtml}</a>
        </td>
      </tr>
    </table>`;
}

/** "Or open this link" line under a button, for clients that strip buttons. */
export function emailLinkFallback(url: string, label: string): string {
  return `<p style="margin:0;font-size:12px;line-height:1.6;color:${EMAIL_COLORS.subtle};word-break:break-all;">${escapeHtml(label)} <a ses:no-track href="${escapeHtml(url)}" dir="ltr" style="color:${EMAIL_COLORS.primaryInk};text-decoration:none;">${escapeHtml(url)}</a></p>`;
}

/** One-time code on a soft surface, large and easy to copy. */
export function emailCode(code: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px 0;">
      <tr>
        <td align="center" dir="ltr" style="padding:20px 16px;border-radius:16px;background-color:${EMAIL_COLORS.page};font-family:${FONT_MONO};font-size:34px;font-weight:700;letter-spacing:10px;line-height:1.1;color:${EMAIL_COLORS.text};">${escapeHtml(code)}</td>
      </tr>
    </table>`;
}

export function emailDivider(): string {
  return `<div style="height:1px;line-height:1px;font-size:1px;background-color:${EMAIL_COLORS.border};margin:8px 0 28px 0;">&nbsp;</div>`;
}

/** A block in the other language inside a bilingual email. */
export function emailLanguageSection(locale: EmailLocale, innerHtml: string): string {
  const dir = locale === "ar" ? "rtl" : "ltr";
  return `<div dir="${dir}" lang="${locale === "ar" ? "ar-EG" : "en"}" style="font-family:${emailFont(locale)};text-align:${start(locale)};">${innerHtml}</div>`;
}

export interface EmailShellParams {
  readonly locale: EmailLocale;
  readonly title: string;
  /** Inbox preview text. */
  readonly preheader: string;
  readonly logoUrl: string;
  readonly brandName: string;
  /** Already-escaped card markup. */
  readonly bodyHtml: string;
  /** Already-escaped footer lines, shown small and centered under the card. */
  readonly footerLinesHtml: ReadonlyArray<string>;
}

export function renderEmailShell(params: EmailShellParams): string {
  const { locale } = params;
  const dir = locale === "ar" ? "rtl" : "ltr";
  const logoWidth = locale === "ar" ? 65 : 96;
  const footer = params.footerLinesHtml
    .map(
      (line) =>
        `<p style="margin:0 0 6px 0;font-size:12px;line-height:1.6;color:${EMAIL_COLORS.subtle};">${line}</p>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="${locale === "ar" ? "ar-EG" : "en"}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(params.title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&amp;family=IBM+Plex+Sans+Arabic:wght@400;600;700&amp;display=swap" rel="stylesheet" />
  <style>
    @media only screen and (max-width: 560px) {
      .krave-card { padding: 28px 22px !important; border-radius: 20px !important; }
      .krave-page { padding: 24px 12px !important; }
    }
  </style>
</head>
<body dir="${dir}" style="margin:0;padding:0;background-color:${EMAIL_COLORS.page};font-family:${emailFont(locale)};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${escapeHtml(params.preheader)}</div>
  <table role="presentation" class="krave-page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${EMAIL_COLORS.page};padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
          <tr>
            <td style="padding:0 4px 20px 4px;text-align:${start(locale)};">
              <img src="${escapeHtml(params.logoUrl)}" width="${logoWidth}" height="32" alt="${escapeHtml(params.brandName)}" style="display:inline-block;width:${logoWidth}px;height:32px;border:0;" />
            </td>
          </tr>
          <tr>
            <td class="krave-card" style="padding:36px 32px;background-color:${EMAIL_COLORS.card};border:1px solid ${EMAIL_COLORS.border};border-radius:24px;box-shadow:0 1px 2px rgba(0,0,0,0.04),0 4px 16px -6px rgba(0,0,0,0.06);text-align:${start(locale)};">
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:24px 16px 0 16px;text-align:center;">
              ${footer}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** The venue details every email footer needs. `VenueConfig` satisfies this. */
export interface EmailVenue {
  readonly brandNameEn: string;
  readonly brandNameAr: string;
  readonly fullAddress: string;
  readonly addressLabelAr: string;
  readonly operatingHoursLabelEn: string;
  readonly operatingHoursLabelAr: string;
  readonly directionsUrl: string;
}

/** Brand, address and hours on one line, plus an optional directions link. */
export function emailVenueFooter(
  venue: EmailVenue,
  locale: EmailLocale,
  options?: { readonly withDirections?: boolean },
): ReadonlyArray<string> {
  const isAr = locale === "ar";
  const parts = isAr
    ? [venue.brandNameAr, venue.addressLabelAr, venue.operatingHoursLabelAr]
    : [venue.brandNameEn, venue.fullAddress, venue.operatingHoursLabelEn];
  const lines = [parts.map(escapeHtml).join(" &middot; ")];
  if (options?.withDirections) {
    lines.push(
      `<a ses:no-track href="${escapeHtml(venue.directionsUrl)}" style="color:${EMAIL_COLORS.primaryInk};font-weight:700;text-decoration:none;">${isAr ? "الاتجاهات على الخريطة" : "Get directions"}</a>`,
    );
  }
  return lines;
}

/** Fallback when a caller doesn't pass the live venue (tests and previews). */
export const DEFAULT_EMAIL_VENUE: EmailVenue = {
  brandNameEn: "Krave",
  brandNameAr: "كريف",
  fullAddress: "Road 9, Maadi, Cairo",
  addressLabelAr: "شارع 9، المعادي، القاهرة",
  operatingHoursLabelEn: "Daily 12 PM – 1 AM",
  operatingHoursLabelAr: "يوميا من 12 الظهر لـ 1 بالليل",
  directionsUrl: "https://maps.google.com/?q=29.9602,31.2569",
};
