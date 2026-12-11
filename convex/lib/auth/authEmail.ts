/**
 * Emails for passwordless sign-in codes and delivery waitlist confirmations.
 * Layout and colors come from the shared email layout so they match the website.
 */
import {
  DEFAULT_EMAIL_VENUE,
  emailButton,
  emailCode,
  emailEyebrow,
  emailHeading,
  emailParagraph,
  emailVenueFooter,
  escapeHtml,
  renderEmailShell,
  type EmailVenue,
} from "../core/emailLayout";

export function buildMagicCodeEmailHtml(params: {
  readonly code: string;
  readonly logoUrl: string;
  readonly magicLinkUrl: string;
  readonly normalizedEmail: string;
  readonly venue?: EmailVenue;
}): string {
  const venue = params.venue ?? DEFAULT_EMAIL_VENUE;
  const body = [
    emailEyebrow("Sign in", "brand"),
    emailHeading("Your sign-in code"),
    emailParagraph(
      `Enter this code in ${escapeHtml(venue.brandNameEn)} to finish signing in, or tap the button below.`,
    ),
    emailCode(params.code),
    emailButton(params.magicLinkUrl, `Sign in to ${escapeHtml(venue.brandNameEn)}`),
    emailParagraph(
      `The code works once and expires in 10 minutes. It was requested for <span style="color:#151312;font-weight:600;">${escapeHtml(params.normalizedEmail)}</span>. If that wasn&rsquo;t you, you can ignore this email.`,
      { small: true },
    ),
  ].join("");

  return renderEmailShell({
    locale: "en",
    title: `Your ${venue.brandNameEn} sign-in code`,
    preheader: `Your sign-in code is ${params.code}. It expires in 10 minutes.`,
    logoUrl: params.logoUrl,
    brandName: venue.brandNameEn,
    bodyHtml: body,
    footerLinesHtml: emailVenueFooter(venue, "en"),
  });
}

export function buildWaitlistEmailHtml(params: {
  readonly toEmail: string;
  readonly logoUrl: string;
  readonly menuUrl: string;
  readonly brandNameEn: string;
  readonly fullAddress: string;
  readonly operatingHoursLabelEn: string;
  readonly venue?: EmailVenue;
}): string {
  const venue: EmailVenue = {
    ...(params.venue ?? DEFAULT_EMAIL_VENUE),
    brandNameEn: params.brandNameEn,
    fullAddress: params.fullAddress,
    operatingHoursLabelEn: params.operatingHoursLabelEn,
  };
  const body = [
    emailEyebrow("You're on the list", "success"),
    emailHeading("We'll tell you first when delivery opens"),
    emailParagraph(
      `We saved <span style="color:#151312;font-weight:600;">${escapeHtml(params.toEmail)}</span> for early access to ${escapeHtml(venue.brandNameEn)} home delivery in Cairo. Your first delivery order will be free.`,
    ),
    emailButton(params.menuUrl, "Browse the menu"),
    emailParagraph(
      "Until then, you can still order at your table when you visit.",
      { small: true },
    ),
  ].join("");

  return renderEmailShell({
    locale: "en",
    title: `You're on the ${venue.brandNameEn} delivery list`,
    preheader: "You're on the list. We'll email you as soon as delivery opens.",
    logoUrl: params.logoUrl,
    brandName: venue.brandNameEn,
    bodyHtml: body,
    footerLinesHtml: emailVenueFooter(venue, "en"),
  });
}
