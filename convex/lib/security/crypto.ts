/**
 * Shared Web Crypto primitives for Convex mutations & HTTP actions.
 */
export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export function generateRandomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Cryptographically uniform 4-digit table PIN (1000..9999) via Web Crypto.
 */
export function generateSecure4DigitPin(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const value = 1000 + ((buf[0] ?? 0) % 9000);
  return String(value);
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateUnambiguousCode(prefix: string, length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (const byte of bytes) {
    suffix += CODE_ALPHABET[byte & 31]!;
  }
  return `${prefix}-${suffix}`;
}

/**
 * Generates an unambiguous 6-character uppercase alphanumeric booking code
 * (`KR-XXXXXX`, 32^6 = 1,073,741,824 keyspace; omits 0/O/1/I).
 */
export function generateReservationCode(): string {
  return generateUnambiguousCode("KR", 6);
}

/**
 * Generates an unambiguous 6-character uppercase alphanumeric order ticket code
 * (`KR-XXXXXX`, 32^6 = 1,073,741,824 keyspace; omits 0/O/1/I).
 */
export function generateOrderTicketCode(): string {
  return generateUnambiguousCode("KR", 6);
}
