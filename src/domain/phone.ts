/** Strict Egyptian mobile number validator & canonicalizer (010 / 011 / 012 / 015). Rejects repeated placeholder numbers (01000000000, 01010101010, 01234567890, etc.). */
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

export function isValidEgyptianMobile(phone: string): boolean {
  return normalizeEgyptianMobile(phone) !== null;
}

export function formatEgyptianMobileDisplay(phone: string): string {
  const normalized = normalizeEgyptianMobile(phone);
  if (!normalized) {
    return phone;
  }
  return `${normalized.slice(0, 3)} ${normalized.slice(3, 7)} ${normalized.slice(7)}`;
}
