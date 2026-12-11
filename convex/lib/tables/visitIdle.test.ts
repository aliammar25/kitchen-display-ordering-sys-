import { describe, expect, it } from "vitest";
import type { QueryCtx } from "../../_generated/server";
import {
  AFTER_MEAL_MS,
  CLEARING_MS,
  computeVisitRelease,
  EXTENSION_MS,
  isExtensionAvailable,
  isWalkInAllowed,
  loadVisitIdleFacts,
  NO_ORDER_MS,
  WALK_IN_MIN_MS,
} from "./visitIdle";

const MINUTE_MS = 60 * 1000;
const openedAtMs = Date.parse("2026-12-13T19:00:00+02:00");

function ordersQuery(rows: ReadonlyArray<object>) {
  return {
    withIndex: () => ({
      async *[Symbol.asyncIterator]() {
        yield* rows;
      },
      first: async () => rows[0] ?? null,
      order: () => ({ take: async () => [...rows] }),
    }),
  };
}

function fakeCtx(orders: ReadonlyArray<object>): QueryCtx {
  const partial = {
    db: { query: (table: string) => ordersQuery(table === "orders" ? orders : []) },
  };
  // @ts-expect-error This fake omits the rest of the Convex QueryCtx surface.
  const ctx: QueryCtx = partial;
  return ctx;
}

describe("visit release clocks", () => {
  it("frees a no-order visit 30 minutes after opening", () => {
    expect(
      computeVisitRelease({
        openedAtMs,
        hasBlockingOpenOrder: false,
        lastServedAtMs: null,
      }),
    ).toEqual({ releaseAtMs: openedAtMs + NO_ORDER_MS, releaseMode: "no_order" });
  });

  it("keeps a no-order visit as long as staff held it, and drops the hold once food is served", () => {
    const staffHoldUntilMs = openedAtMs + NO_ORDER_MS + EXTENSION_MS;
    expect(
      computeVisitRelease({ openedAtMs, staffHoldUntilMs, hasBlockingOpenOrder: false, lastServedAtMs: null }),
    ).toEqual({ releaseAtMs: staffHoldUntilMs, releaseMode: "no_order" });
    // A hold shorter than the normal 30 minutes never cuts the visit short.
    expect(
      computeVisitRelease({ openedAtMs, staffHoldUntilMs: openedAtMs, hasBlockingOpenOrder: false, lastServedAtMs: null }),
    ).toEqual({ releaseAtMs: openedAtMs + NO_ORDER_MS, releaseMode: "no_order" });
    const servedAtMs = openedAtMs + 50 * MINUTE_MS;
    expect(
      computeVisitRelease({ openedAtMs, staffHoldUntilMs, hasBlockingOpenOrder: false, lastServedAtMs: servedAtMs }),
    ).toEqual({ releaseAtMs: servedAtMs + AFTER_MEAL_MS, releaseMode: "after_meal" });
  });

  it("frees a served visit 40 minutes after the last plate, +15 with the extension", () => {
    const servedAtMs = openedAtMs + 45 * MINUTE_MS;
    expect(
      computeVisitRelease({
        openedAtMs,
        hasBlockingOpenOrder: false,
        lastServedAtMs: servedAtMs,
      }),
    ).toEqual({ releaseAtMs: servedAtMs + AFTER_MEAL_MS, releaseMode: "after_meal" });
    expect(
      computeVisitRelease({
        openedAtMs,
        extensionsUsedAtMs: [servedAtMs + 10 * MINUTE_MS],
        hasBlockingOpenOrder: false,
        lastServedAtMs: servedAtMs,
      })?.releaseAtMs,
    ).toBe(servedAtMs + AFTER_MEAL_MS + EXTENSION_MS);
  });

  it("never releases while a paid order is still cooking", () => {
    expect(
      computeVisitRelease({
        openedAtMs,
        hasBlockingOpenOrder: true,
        lastServedAtMs: openedAtMs,
      }),
    ).toBeNull();
  });

  it("adds the extension only to the round it was asked after", () => {
    const servedAtMs = openedAtMs + 50 * MINUTE_MS;
    expect(
      computeVisitRelease({
        openedAtMs,
        hasBlockingOpenOrder: false,
        lastServedAtMs: servedAtMs,
        extensionsUsedAtMs: [servedAtMs + 35 * MINUTE_MS],
      }),
    ).toEqual({ releaseAtMs: servedAtMs + AFTER_MEAL_MS + EXTENSION_MS, releaseMode: "after_meal" });
    expect(
      computeVisitRelease({
        openedAtMs,
        hasBlockingOpenOrder: false,
        lastServedAtMs: servedAtMs,
        extensionsUsedAtMs: [servedAtMs - MINUTE_MS],
      }),
    ).toEqual({ releaseAtMs: servedAtMs + AFTER_MEAL_MS, releaseMode: "after_meal" });
  });

  it("stacks two extensions asked in the same round", () => {
    const servedAtMs = openedAtMs + 50 * MINUTE_MS;
    expect(
      computeVisitRelease({
        openedAtMs,
        hasBlockingOpenOrder: false,
        lastServedAtMs: servedAtMs,
        extensionsUsedAtMs: [servedAtMs + 32 * MINUTE_MS, servedAtMs + 48 * MINUTE_MS],
      })?.releaseAtMs,
    ).toBe(servedAtMs + AFTER_MEAL_MS + 2 * EXTENSION_MS);
  });

  it("offers up to two extensions a visit, after-meal only, and only within the finish-by", () => {
    const servedAtMs = openedAtMs + 30 * MINUTE_MS;
    expect(
      isExtensionAvailable({ lastServedAtMs: servedAtMs, hasBlockingOpenOrder: false }),
    ).toBe(true);
    expect(
      isExtensionAvailable({
        lastServedAtMs: servedAtMs,
        hasBlockingOpenOrder: false,
        extensionsUsedAtMs: [servedAtMs],
      }),
    ).toBe(true);
    expect(
      isExtensionAvailable({
        lastServedAtMs: servedAtMs,
        hasBlockingOpenOrder: false,
        extensionsUsedAtMs: [servedAtMs, servedAtMs + MINUTE_MS],
      }),
    ).toBe(false);
    // The second extension must also end before the next booking's finish-by.
    expect(
      isExtensionAvailable({
        lastServedAtMs: servedAtMs,
        hasBlockingOpenOrder: false,
        extensionsUsedAtMs: [servedAtMs],
        finishByMs: servedAtMs + AFTER_MEAL_MS + EXTENSION_MS,
      }),
    ).toBe(false);
    expect(
      isExtensionAvailable({
        lastServedAtMs: servedAtMs,
        hasBlockingOpenOrder: false,
        finishByMs: servedAtMs + AFTER_MEAL_MS,
      }),
    ).toBe(false);
    expect(
      isExtensionAvailable({ lastServedAtMs: null, hasBlockingOpenOrder: false }),
    ).toBe(false);
  });

  it("allows a walk-in only with at least 45 minutes before the finish-by", () => {
    const finishByMs = openedAtMs + 120 * MINUTE_MS;
    expect(isWalkInAllowed({ now: finishByMs - WALK_IN_MIN_MS, finishByMs })).toBe(true);
    expect(isWalkInAllowed({ now: finishByMs - WALK_IN_MIN_MS + 1, finishByMs })).toBe(false);
    expect(WALK_IN_MIN_MS).toBe(45 * MINUTE_MS);
  });

  it("sets clearing to ten minutes", () => {
    expect(CLEARING_MS).toBe(10 * MINUTE_MS);
  });
});

describe("loadVisitIdleFacts", () => {
  it("an unpaid new order does not pause the no-order clock unless it is mid-capture", async () => {
    const facts = await loadVisitIdleFacts(
      fakeCtx([
        { status: "new", paymentStatus: "unpaid", createdAtMs: openedAtMs },
      ]),
      "s1" as never,
    );
    expect(facts.hasBlockingOpenOrder).toBe(false);
    expect(facts.lastServedAtMs).toBeNull();

    const capturingFacts = await loadVisitIdleFacts(
      fakeCtx([
        {
          status: "new",
          paymentStatus: "unpaid",
          captureState: "capturing",
          createdAtMs: openedAtMs,
        },
      ]),
      "s1" as never,
    );
    expect(capturingFacts.hasBlockingOpenOrder).toBe(true);
  });

  it("paid new, firing and ready orders block release", async () => {
    for (const status of ["new", "firing", "ready"]) {
      const facts = await loadVisitIdleFacts(
        fakeCtx([{ status, paymentStatus: "paid", createdAtMs: openedAtMs }]),
        "s1" as never,
      );
      expect(facts.hasBlockingOpenOrder).toBe(true);
    }
  });

  it("all-cancelled orders fall back to the no-order clock", async () => {
    const facts = await loadVisitIdleFacts(
      fakeCtx([
        {
          status: "cancelled",
          paymentStatus: "paid",
          createdAtMs: openedAtMs,
          bumpedAtMs: openedAtMs + 5 * MINUTE_MS,
        },
      ]),
      "s1" as never,
    );
    expect(facts.hasBlockingOpenOrder).toBe(false);
    expect(facts.lastServedAtMs).toBeNull();
  });

  it("takes the latest served plate as the after-meal anchor", async () => {
    const facts = await loadVisitIdleFacts(
      fakeCtx([
        {
          status: "served",
          paymentStatus: "paid",
          createdAtMs: openedAtMs,
          bumpedAtMs: openedAtMs + 20 * MINUTE_MS,
        },
        {
          status: "served",
          paymentStatus: "paid",
          createdAtMs: openedAtMs + 30 * MINUTE_MS,
          bumpedAtMs: openedAtMs + 50 * MINUTE_MS,
        },
      ]),
      "s1" as never,
    );
    expect(facts.lastServedAtMs).toBe(openedAtMs + 50 * MINUTE_MS);
  });
});

describe("computeVisitRelease with an order waiting for payment", () => {
  const opened = Date.parse("2026-12-13T19:00:00+02:00");
  const min = 60 * 1000;
  it("keeps the table while the order waits, then gives a short reorder grace", () => {
    // Placed at minute 28 to pay at the counter: not freed at minute 30.
    expect(
      computeVisitRelease({ openedAtMs: opened, hasBlockingOpenOrder: false, lastServedAtMs: null, holdUntilMs: opened + 48 * min })
        ?.releaseAtMs,
    ).toBe(opened + 48 * min);
    // An early hold never shortens the normal 30 minutes.
    expect(
      computeVisitRelease({ openedAtMs: opened, hasBlockingOpenOrder: false, lastServedAtMs: null, holdUntilMs: opened + 15 * min })
        ?.releaseAtMs,
    ).toBe(opened + 30 * min);
  });
});
