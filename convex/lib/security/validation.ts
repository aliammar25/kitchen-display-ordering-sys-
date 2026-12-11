/**
 * Shared server-side validation & normalization utilities for Convex functions.
 */
export function normalizeTicketCode(raw: string): string {
  return raw.trim().replace(/^#+/, "").toUpperCase();
}

/**
 * A guest's device id. Letters, digits, "-" and "_" only: ids are joined with commas in
 * card-payment metadata, and "rest-of-bill" names the unclaimed part of a split.
 */
export function isValidDinerId(raw: string): boolean {
  return /^[A-Za-z0-9_-]{1,80}$/.test(raw) && raw !== "rest-of-bill";
}

export function isValidEmailAddress(raw: string): boolean {
  const trimmed = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function normalizeEgyptianMobile(raw: string): string | null {
  const digits = raw.replaceAll(/[\s()-]/g, "");
  const match = /^(?:\+?20)?0?(1[0125]\d{8})$/.exec(digits);
  if (!match) {
    return null;
  }
  const normalized = `0${match[1]}`;
  const subscriber = normalized.slice(3);

  if (/^(\d)\1{7}$/.test(subscriber)) {
    return null;
  }
  if (/(\d)\1{5,}/.test(normalized)) {
    return null;
  }
  if (/^(\d{2})\1{3}$/.test(subscriber)) {
    return null;
  }
  if (
    "01234567890123456789".includes(subscriber) ||
    "98765432109876543210".includes(subscriber)
  ) {
    return null;
  }
  if (new Set(subscriber.split("")).size < 3) {
    return null;
  }
  return normalized;
}
