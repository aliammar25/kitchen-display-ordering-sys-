import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { sha256Hex } from "../security/crypto";

const HASHED_SESSION_TOKEN_PREFIX = "sha256:";
const LEGACY_SESSION_TOKEN_PATTERN = /^[a-f\d]{64}$/i;

export async function hashAuthSessionToken(token: string): Promise<string> {
  return sha256Hex(token);
}

export function tagAuthSessionTokenHash(tokenHash: string): string {
  return `${HASHED_SESSION_TOKEN_PREFIX}${tokenHash}`;
}

export async function findAuthSessionByToken(
  ctx: QueryCtx | MutationCtx,
  rawToken: string,
): Promise<Doc<"authSessions"> | null> {
  const token = rawToken.trim();
  if (!token) {
    return null;
  }

  const taggedTokenHash = tagAuthSessionTokenHash(
    await hashAuthSessionToken(token),
  );
  const hashedSession = await ctx.db
    .query("authSessions")
    .withIndex("by_token", (q) => q.eq("token", taggedTokenHash))
    .unique();
  if (hashedSession) {
    return hashedSession;
  }

  // Only the historical 32-byte random-token format may use plaintext lookup.
  // Tagged database digests are never valid bearer tokens.
  if (!LEGACY_SESSION_TOKEN_PATTERN.test(token)) {
    return null;
  }

  // Keep existing sessions valid until their 30-day expiry during rollout.
  return ctx.db
    .query("authSessions")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
}
