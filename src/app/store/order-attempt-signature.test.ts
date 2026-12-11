/** Tests for Order attempt signature. */
import { describe, expect, it } from "vitest";
import { buildOrderAttemptSignature } from "./order-attempt-signature";

function item(overrides: Partial<Parameters<typeof buildOrderAttemptSignature>[0]["items"][number]> = {}) {
  return {
    dishId: "dish-1",
    quantity: 2,
    lineTotalPiasters: 18_000,
    note: "extra crispy",
    requiredOption: { id: "opt-large" },
    extras: [{ id: "extra-cheese" }],
    ...overrides,
  };
}

function inputs(items: Array<ReturnType<typeof item>>) {
  return {
    tableNumber: "T7",
    sessionId: "session-1",
    paymentMethod: "cash",
    channel: "cashier",
    tipPercent: 10,
    tipPiasters: 0,
    items,
  };
}

describe("buildOrderAttemptSignature", () => {
  it("keeps the same signature for an identical retry after a network timeout", () => {
    expect(buildOrderAttemptSignature(inputs([item()]))).toBe(
      buildOrderAttemptSignature(inputs([item()])),
    );
  });

  it("changes the signature when a required option changes", () => {
    const swapped = buildOrderAttemptSignature(
      inputs([item({ requiredOption: { id: "opt-small" } })]),
    );
    expect(swapped).not.toBe(buildOrderAttemptSignature(inputs([item()])));
  });

  it("changes the signature when an extra is added, removed, or reordered", () => {
    const withExtra = buildOrderAttemptSignature(
      inputs([item({ extras: [{ id: "extra-cheese" }, { id: "extra-fries" }] })]),
    );
    expect(withExtra).not.toBe(buildOrderAttemptSignature(inputs([item()])));

    const reordered = buildOrderAttemptSignature(
      inputs([item({ extras: [{ id: "extra-fries" }, { id: "extra-cheese" }] })]),
    );
    expect(reordered).toBe(withExtra);
  });

  it("changes the signature when quantity, note, or line total changes", () => {
    const base = buildOrderAttemptSignature(inputs([item()]));
    expect(buildOrderAttemptSignature(inputs([item({ quantity: 3 })]))).not.toBe(base);
    expect(buildOrderAttemptSignature(inputs([item({ note: "" })]))).not.toBe(base);
    expect(
      buildOrderAttemptSignature(inputs([item({ lineTotalPiasters: 27_000 })])),
    ).not.toBe(base);
  });

  it("treats extras order as irrelevant but keeps other items distinct", () => {
    const a = inputs([item({ dishId: "dish-a" }), item({ dishId: "dish-b" })]);
    const b = inputs([item({ dishId: "dish-b" }), item({ dishId: "dish-a" })]);
    expect(buildOrderAttemptSignature(a)).not.toBe(buildOrderAttemptSignature(b));
  });

  it("includes table, session, payment, channel, and tip in the signature", () => {
    const base = buildOrderAttemptSignature(inputs([item()]));
    expect(
      buildOrderAttemptSignature({ ...inputs([item()]), tableNumber: "T8" }),
    ).not.toBe(base);
    expect(
      buildOrderAttemptSignature({ ...inputs([item()]), sessionId: "session-2" }),
    ).not.toBe(base);
    expect(
      buildOrderAttemptSignature({ ...inputs([item()]), paymentMethod: "card" }),
    ).not.toBe(base);
    expect(
      buildOrderAttemptSignature({ ...inputs([item()]), channel: "instapay" }),
    ).not.toBe(base);
    expect(
      buildOrderAttemptSignature({ ...inputs([item()]), tipPercent: 12 }),
    ).not.toBe(base);
    expect(
      buildOrderAttemptSignature({ ...inputs([item()]), tipPiasters: 500 }),
    ).not.toBe(base);
  });
});

describe("bag line ids", () => {
  it("a re-added identical dish (new line id) is a new attempt", () => {
    const base = inputs([item()]);
    expect(buildOrderAttemptSignature({ ...base, lineIds: ["a"] })).not.toBe(
      buildOrderAttemptSignature({ ...base, lineIds: ["b"] }),
    );
  });
});
