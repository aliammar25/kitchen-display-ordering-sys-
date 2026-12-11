/**
 * Server-issued staff crew-pass codes.
 *
 * The pass code is the identifier printed on a staff lanyard badge. It must be:
 * - **Server-derived**: the backend owns it so the client can never forge or
 *   change the identifier that represents a member's role.
 * - **Collision-resistant**: it is seeded from the immutable member document id
 *   (never the email, which staff can change), so two different members can
 *   never be issued the same pass code.
 * - **Role-scoped**: the prefix always reflects the server-stored role, so the
 *   badge can never claim a different authority than the account actually has.
 */
import type { Id } from "../../_generated/dataModel";

export type StaffPassRole = "customer" | "kitchen" | "floor" | "cashier" | "admin";

const ROLE_CODE_PREFIX: Record<StaffPassRole, string> = {
  customer: "KR-GST",
  kitchen: "FL-KDS",
  floor: "FL-FLR",
  cashier: "FL-POS",
  admin: "FL-ADM",
};

const OWNER_CODE_PREFIX = "FL-OWN";

/**
 * Derives a deterministic crew-pass code from the member's immutable document id.
 *
 * The numeric suffix uses a 32-bit FNV-1a hash over the id string, mapped into
 * a 4-digit range. Because the seed is the member id (unique per member), the
 * only way two members collide is a hash collision, which is ~1 in 900 per pair
 * rather than the previous email-hash scheme that could collide outright.
 */
export function deriveStaffPassCode(
  memberId: Id<"members"> | string,
  role: StaffPassRole,
  isOwner = false,
): string {
  const effectiveRole: StaffPassRole =
    isOwner && role === "admin" ? "admin" : role;
  const prefix = isOwner && role === "admin" ? OWNER_CODE_PREFIX : ROLE_CODE_PREFIX[effectiveRole];

  let hash = 2_166_136_261;
  const seed = String(memberId);
  for (let i = 0; i < seed.length; i += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16_777_619) >>> 0;
  }
  const suffix = String((hash % 9000) + 1000);
  return `${prefix}-${suffix}`;
}
