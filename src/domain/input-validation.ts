/** Pure input sanitizers and validators for names, emails, phones, and Arabic/Latin digits. */
const ARABIC_INDIC_ZERO = 0x06_60;
const EXTENDED_ARABIC_ZERO = 0x06_f0;

export function normalizeAsciiDigits(raw: string): string {
  let out = "";
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      out += String(code - ARABIC_INDIC_ZERO);
    } else if (
      code >= EXTENDED_ARABIC_ZERO &&
      code <= EXTENDED_ARABIC_ZERO + 9
    ) {
      out += String(code - EXTENDED_ARABIC_ZERO);
    } else {
      out += ch;
    }
  }
  return out;
}

export function normalizeDigitsOnly(raw: string, maxLen: number): string {
  return normalizeAsciiDigits(raw).replaceAll(/\D/g, "").slice(0, maxLen);
}

export function sanitizePhoneInput(raw: string): string {
  const normalized = normalizeAsciiDigits(raw);
  const cleaned = normalized.replaceAll(/[^0-9+\s-]/g, "");
  const hasLeadingPlus = cleaned.startsWith("+");
  const withoutPlus = cleaned.replaceAll("+", "");
  return `${hasLeadingPlus ? "+" : ""}${withoutPlus}`.slice(0, 18);
}

export function stripControlChars(raw: string): string {
  let out = "";
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    const isControl =
      (code < 0x20 && code !== 0x09 && code !== 0x0a) ||
      code === 0x7f ||
      (code >= 0x20_0b && code <= 0x20_0f) ||
      (code >= 0x20_2a && code <= 0x20_2e) ||
      code === 0xfe_ff;
    if (!isControl) {
      out += ch;
    }
  }
  return out;
}

export function sanitizePersonNameInput(raw: string, maxLen: number): string {
  return stripControlChars(raw)
    .replaceAll(/[^\p{L}\s'.-]/gu, "")
    .replaceAll(/\s{2,}/g, " ")
    .slice(0, maxLen);
}

export function hasMeaningfulName(raw: string): boolean {
  const letters = stripControlChars(raw).match(/\p{L}/gu);
  return Boolean(letters && letters.length >= 2);
}

export function hasMeaningfulText(raw: string, minChars = 4): boolean {
  const cleaned = stripControlChars(raw).trim().replaceAll(/\s+/g, " ");
  if (cleaned.length < minChars) {
    return false;
  }
  return /\p{L}|\p{N}/u.test(cleaned);
}

export function isValidEmailAddress(raw: string): boolean {
  const cleaned = raw.trim().toLowerCase();
  return (
    cleaned.length <= 120 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)
  );
}
