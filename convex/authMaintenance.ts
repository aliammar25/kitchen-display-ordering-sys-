/** Nightly clean-up of sign-in rows that can no longer be used. */
import { internalMutation } from "./_generated/server";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DELETES_PER_TABLE = 500;

export const sweepExpiredAuthRowsInternal = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const olderThanADay = now - DAY_MS;
    let deleted = 0;

    // Codes and links live for minutes; a day later nothing can use them.
    const challenges = await ctx.db
      .query("authChallenges")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", olderThanADay))
      .take(MAX_DELETES_PER_TABLE);
    for (const row of challenges) {
      if (row.expiresAtMs < now) {
        await ctx.db.delete("authChallenges", row._id);
        deleted += 1;
      }
    }

    const limits = await ctx.db
      .query("authRateLimits")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", olderThanADay))
      .take(MAX_DELETES_PER_TABLE);
    for (const row of limits) {
      if (row.windowStartMs < olderThanADay && (row.lockedUntilMs ?? 0) < now) {
        await ctx.db.delete("authRateLimits", row._id);
        deleted += 1;
      }
    }

    const sessions = await ctx.db
      .query("authSessions")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", olderThanADay))
      .take(MAX_DELETES_PER_TABLE);
    for (const row of sessions) {
      if (row.expiresAtMs < now) {
        await ctx.db.delete("authSessions", row._id);
        deleted += 1;
      }
    }

    return { deleted };
  },
});
