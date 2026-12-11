import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import {
  findAuthSessionByToken,
  hashAuthSessionToken,
  tagAuthSessionTokenHash,
} from "./authSessionTokens";

interface SessionIndexQuery {
  withIndex(
    index: string,
    range: (builder: { eq: (name: "token", value: string) => void }) => void,
  ): SessionIndexQuery;
  unique(): Promise<Doc<"authSessions"> | null>;
}

function createSessionLookup(rows: ReadonlyArray<Doc<"authSessions">>) {
  const queriedIndexes: Array<string> = [];
  const queriedValues: Array<string> = [];
  const partialCtx = {
    db: {
      query: () => {
        let value = "";
        const query: SessionIndexQuery = {
          withIndex: (index, range) => {
            queriedIndexes.push(index);
            range({
              eq: (_name, nextValue) => {
                value = nextValue;
              },
            });
            return query;
          },
          unique: async () => {
            queriedValues.push(value);
            return rows.find((row) => row.token === value) ?? null;
          },
        };
        return query;
      },
    },
  };
  // The lookup only touches db.query; this fake omits the rest of Convex QueryCtx.
  // @ts-expect-error This fake implements only db.query, which the helper uses.
  const ctx = partialCtx as QueryCtx;

  return { ctx, queriedIndexes, queriedValues };
}

function makeSession(token: string): Doc<"authSessions"> {
  return {
    _id: "authSessions:test" as Id<"authSessions">,
    _creationTime: 1,
    memberId: "members:test" as Id<"members">,
    createdAtMs: 1,
    expiresAtMs: 10_000,
    token,
  };
}

describe("auth session token storage", () => {
  it("looks up new sessions through their tagged hash", async () => {
    const rawToken = "new-opaque-session-token";
    const storedToken = tagAuthSessionTokenHash(
      await hashAuthSessionToken(rawToken),
    );
    const row = makeSession(storedToken);
    const { ctx, queriedIndexes, queriedValues } = createSessionLookup([row]);

    await expect(findAuthSessionByToken(ctx, rawToken)).resolves.toBe(row);
    expect(queriedIndexes).toEqual(["by_token"]);
    expect(queriedValues).toEqual([storedToken]);
  });

  it("does not accept a stored digest as a bearer token", async () => {
    const storedToken = tagAuthSessionTokenHash(
      await hashAuthSessionToken("new-opaque-session-token"),
    );
    const row = makeSession(storedToken);
    const { ctx, queriedIndexes, queriedValues } = createSessionLookup([row]);

    await expect(findAuthSessionByToken(ctx, storedToken)).resolves.toBeNull();
    expect(queriedIndexes).toEqual(["by_token"]);
    expect(queriedValues).toEqual([
      tagAuthSessionTokenHash(await hashAuthSessionToken(storedToken)),
    ]);
  });

  it("keeps pre-hash plaintext sessions valid until their expiry", async () => {
    const rawToken = "a".repeat(64);
    const row = makeSession(rawToken);
    const { ctx, queriedIndexes, queriedValues } = createSessionLookup([row]);

    await expect(findAuthSessionByToken(ctx, rawToken)).resolves.toBe(row);
    expect(queriedIndexes).toEqual(["by_token", "by_token"]);
    expect(queriedValues).toEqual([
      tagAuthSessionTokenHash(await hashAuthSessionToken(rawToken)),
      rawToken,
    ]);
  });
});
