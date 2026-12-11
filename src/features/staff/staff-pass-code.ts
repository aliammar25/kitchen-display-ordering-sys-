/** Client-side crew-pass code derivation for the OFFLINE (local backend) mode. */
import type { MemberRole } from "@/domain/contracts";

const ROLE_CODE_PREFIX: Record<MemberRole, string> = {
  customer: "KR-GST",
  kitchen: "FL-KDS",
  floor: "FL-FLR",
  cashier: "FL-POS",
  admin: "FL-ADM",
};

const OWNER_CODE_PREFIX = "FL-OWN";

export function deriveStaffPassCode(
  memberId: string,
  role: MemberRole,
  isOwner = false,
): string {
  const prefix =
    isOwner && role === "admin" ? OWNER_CODE_PREFIX : ROLE_CODE_PREFIX[role];

  let hash = 2_166_136_261;
  for (let i = 0; i < memberId.length; i += 1) {
    hash = Math.imul(hash ^ memberId.charCodeAt(i), 16_777_619) >>> 0;
  }
  const suffix = String((hash % 9000) + 1000);
  return `${prefix}-${suffix}`;
}
