/**
 * Centralized venue & platform configuration for Convex backend actions,
 * Stripe metadata/invoices, webhook gating, and transactional emails.
 * All fields read from environment variables with Krave Maadi defaults.
 */
export interface VenueConfig {
  readonly venueId: string;
  readonly brandNameEn: string;
  readonly brandNameAr: string;
  readonly addressLine1: string;
  readonly city: string;
  readonly country: string;
  readonly fullAddress: string;
  readonly currency: string;
  readonly siteUrl: string;
  readonly logoPath: string;
  /** PNG wordmarks for email headers (email clients do not render SVG). */
  readonly emailLogoPathEn: string;
  readonly emailLogoPathAr: string;
  readonly operatingHoursLabelEn: string;
  readonly operatingHoursLabelAr: string;
  readonly addressLabelAr: string;
  readonly directionsUrl: string;
}

export function getVenueConfig(): VenueConfig {
  const venueId = (process.env.VENUE_ID?.trim() || "krave").toLowerCase();
  const brandNameEn = process.env.VENUE_BRAND_NAME_EN?.trim() || "Krave";
  const brandNameAr = process.env.VENUE_BRAND_NAME_AR?.trim() || "كريف";
  const addressLine1 =
    process.env.VENUE_ADDRESS_LINE1?.trim() || "Road 9, Maadi";
  const city = process.env.VENUE_CITY?.trim() || "Cairo";
  const country = process.env.VENUE_COUNTRY?.trim() || "EG";
  const fullAddress =
    process.env.VENUE_ADDRESS_FULL?.trim() ||
    `${addressLine1}, ${city}`;
  const currency = (process.env.VENUE_CURRENCY?.trim() || "egp").toLowerCase();
  const siteUrl = (
    process.env.SITE_URL?.trim() || "https://krave.ahmedhesham.workers.dev"
  ).replace(/\/$/, "");
  const logoPath =
    process.env.VENUE_LOGO_PATH?.trim() || "/logos/krave-logo.png";
  const operatingHoursLabelEn =
    process.env.VENUE_HOURS_LABEL_EN?.trim() || "Daily 12 PM – 1 AM";
  const operatingHoursLabelAr =
    process.env.VENUE_HOURS_LABEL_AR?.trim() || "يوميا من 12 الظهر لـ 1 بالليل";
  const addressLabelAr =
    process.env.VENUE_ADDRESS_AR?.trim() || "شارع 9، المعادي، القاهرة";
  const emailLogoPathEn =
    process.env.VENUE_EMAIL_LOGO_PATH_EN?.trim() ||
    "/logos/email/krave-wordmark-en.png";
  const emailLogoPathAr =
    process.env.VENUE_EMAIL_LOGO_PATH_AR?.trim() ||
    "/logos/email/krave-wordmark-ar.png";
  const directionsUrl =
    process.env.VENUE_DIRECTIONS_URL?.trim() ||
    "https://maps.google.com/?q=29.9602,31.2569";

  return {
    venueId,
    brandNameEn,
    brandNameAr,
    addressLine1,
    city,
    country,
    fullAddress,
    currency,
    siteUrl,
    logoPath,
    emailLogoPathEn,
    emailLogoPathAr,
    operatingHoursLabelEn,
    operatingHoursLabelAr,
    addressLabelAr,
    directionsUrl,
  };
}

export function resolveAllowedSiteUrl(originUrl?: string): string {
  const config = getVenueConfig();
  const candidate = originUrl?.trim().replace(/\/$/, "");
  if (!candidate) {
    return config.siteUrl;
  }
  const extraOrigins = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((entry) => entry.trim().replace(/\/$/, ""))
    .filter(Boolean);
  const isAllowed =
    candidate === config.siteUrl ||
    extraOrigins.includes(candidate) ||
    /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(candidate);
  return isAllowed ? candidate : config.siteUrl;
}
