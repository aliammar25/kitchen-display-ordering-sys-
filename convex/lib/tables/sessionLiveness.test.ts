import { describe, expect, it } from "vitest";
import type { Doc } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { isSessionLive } from "./tableHelpers";

// 8:00 PM Cairo, venue open.
const now = Date.parse("2026-12-12T20:00:00+02:00");
const MINUTE_MS = 60 * 1000;

function tableQuery(rows: ReadonlyArray<object>) {
  return {
    withIndex: () => ({
      async *[Symbol.asyncIterator]() {
        yield* rows;
      },
      first: async () => rows[0] ?? null,
      take: async () => [...rows],
      order: () => ({ take: async () => [...rows] }),
    }),
  };
}

interface FakeOpts {
  readonly paid?: boolean;
  readonly servedAtMs?: number;
  readonly reservations?: ReadonlyArray<object>;
}

function fakeCtx(
  orderStatuses: ReadonlyArray<string>,
  opts: FakeOpts = {},
): QueryCtx {
  const orders = orderStatuses.map((status) => ({
    status,
    paymentStatus: opts.paid === false ? "unpaid" : "paid",
    createdAtMs: opts.servedAtMs ?? 0,
    bumpedAtMs: opts.servedAtMs,
  }));
  const partial = {
    db: {
      query: (table: string) =>
        tableQuery(
          table === "orders" ? orders : table === "reservations" ? (opts.reservations ?? []) : [],
        ),
    },
  };
  // @ts-expect-error This fake omits the rest of the Convex QueryCtx surface.
  const ctx: QueryCtx = partial;
  return ctx;
}

function session(overrides: Partial<Doc<"tableSessions">>): Doc<"tableSessions"> {
  const partial = {
    _id: "s1",
    status: "active" as const,
    tableNumber: "5",
    openedAtMs: now - 10 * MINUTE_MS,
    diners: [],
    ...overrides,
  };
  // @ts-expect-error This fake omits fields the liveness check never reads.
  const doc: Doc<"tableSessions"> = partial;
  return doc;
}

describe("isSessionLive", () => {
  it("is live for an active session in use tonight", async () => {
    expect(await isSessionLive(fakeCtx([]), session({}), now)).toBe(true);
  });

  it("is not live for a closed session or a missing one", async () => {
    expect(await isSessionLive(fakeCtx([]), session({ status: "closed" }), now)).toBe(false);
    expect(await isSessionLive(fakeCtx([]), null, now)).toBe(false);
  });

  it("frees a no-order visit 30 minutes after opening", async () => {
    const quiet = session({
      openedAtMs: now - 40 * MINUTE_MS,
    });
    expect(await isSessionLive(fakeCtx([]), quiet, now)).toBe(false);
  });

  it("frees a served visit 40 minutes after the last plate", async () => {
    const quiet = session({
      openedAtMs: now - 3 * 60 * MINUTE_MS,
    });
    const servedLongAgo = fakeCtx(["served"], { servedAtMs: now - 50 * MINUTE_MS });
    expect(await isSessionLive(servedLongAgo, quiet, now)).toBe(false);
  });

  it("stays live on a recently served plate even with no recent tap", async () => {
    const quiet = session({
      openedAtMs: now - 2 * 60 * MINUTE_MS,
    });
    const servedRecently = fakeCtx(["served"], { servedAtMs: now - 10 * MINUTE_MS });
    expect(await isSessionLive(servedRecently, quiet, now)).toBe(true);
  });

  it("an extension holds the table past the after-meal release", async () => {
    const quiet = session({
      openedAtMs: now - 3 * 60 * MINUTE_MS,
      extensionsUsedAtMs: [now - 20 * MINUTE_MS],
    });
    const served = fakeCtx(["served"], { servedAtMs: now - 50 * MINUTE_MS });
    expect(await isSessionLive(served, quiet, now)).toBe(true);
  });

  it("stays live while a paid order is still cooking, however old the visit is", async () => {
    const idle = session({
      openedAtMs: now - 5 * 60 * MINUTE_MS,
    });
    expect(await isSessionLive(fakeCtx(["firing"]), idle, now)).toBe(true);
    expect(await isSessionLive(fakeCtx(["ready"]), idle, now)).toBe(true);
    expect(await isSessionLive(fakeCtx(["new"]), idle, now)).toBe(true);
  });

  it("an unpaid new order does not pause the no-order clock", async () => {
    const quiet = session({
      openedAtMs: now - 40 * MINUTE_MS,
    });
    expect(
      await isSessionLive(fakeCtx(["new"], { paid: false }), quiet, now),
    ).toBe(false);
  });

  it("keeps an eating table live past a later booking finish-by", async () => {
    const quiet = session({
      openedAtMs: now - 2 * 60 * MINUTE_MS,
    });
    // Served 30 min ago: release is in 10 min. The booking at +15 min has a finish-by
    // 5 min ago, but that only raises a staff alert; it never ends the visit early.
    const ctx = fakeCtx(["served"], {
      servedAtMs: now - 30 * MINUTE_MS,
      reservations: [
        {
          _id: "r1",
          startMs: now + 15 * MINUTE_MS,
          graceExpiresAtMs: now + 35 * MINUTE_MS,
          assignedTableNumbers: ["5"],
          name: "Nour",
          phone: "01000000000",
          code: "ABCD",
        },
      ],
    });
    expect(await isSessionLive(ctx, quiet, now)).toBe(true);
  });

  it("is not live for yesterday's session", async () => {
    const yesterday = session({ openedAtMs: now - 24 * 60 * 60 * 1000 });
    expect(await isSessionLive(fakeCtx([]), yesterday, now)).toBe(false);
  });
});
