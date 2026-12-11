/** Tests for Track orders. */
import { describe, expect, it } from "vitest";
import type { KitchenOrder } from "@/domain/contracts";
import {
  FINISHED_ORDER_FEATURE_MS,
  PAST_ORDERS_LIMIT,
  groupTrackedOrders,
} from "@/domain/track-orders";

const NOW = Date.UTC(2026, 11, 12, 18, 0, 0);
const HOUR = 60 * 60 * 1000;

function order(id: string, patch: Partial<KitchenOrder>): KitchenOrder {
  return {
    id,
    tableNumber: "1",
    guestName: "Guest",
    status: "new",
    createdAtMs: NOW - HOUR,
    totalPiasters: 33_000,
    paymentMethod: "full",
    items: [],
    ...patch,
  };
}

describe("groupTrackedOrders", () => {
  it("does not feature an order cancelled days ago", () => {
    const old = order("KR-OLD", {
      status: "cancelled",
      createdAtMs: NOW - 8 * 24 * HOUR,
      cancelledAtMs: NOW - 8 * 24 * HOUR,
    });
    const groups = groupTrackedOrders([old], NOW);
    expect(groups.primary).toBeUndefined();
    expect(groups.past).toEqual([old]);
  });

  it("features an order cancelled within the last few hours", () => {
    const recent = order("KR-NEW", {
      status: "cancelled",
      cancelledAtMs: NOW - HOUR,
    });
    const groups = groupTrackedOrders([recent], NOW);
    expect(groups.primary).toBe(recent);
    expect(groups.past).toEqual([]);
  });

  it("stops featuring a finished order once the window has passed", () => {
    const served = order("KR-SRV", {
      status: "served",
      bumpedAtMs: NOW - FINISHED_ORDER_FEATURE_MS - 1,
    });
    expect(groupTrackedOrders([served], NOW).primary).toBeUndefined();
  });

  it("prefers an order still in progress over a recent finished one", () => {
    const served = order("KR-SRV", {
      status: "served",
      bumpedAtMs: NOW - 60_000,
    });
    const firing = order("KR-FIRE", { status: "firing" });
    const second = order("KR-NEW2", { status: "new" });
    const groups = groupTrackedOrders([served, firing, second], NOW);
    expect(groups.primary).toBe(firing);
    expect(groups.otherActive).toEqual([second]);
    expect(groups.past).toEqual([served]);
  });

  it("lists past orders newest first and caps the list", () => {
    const past = Array.from({ length: PAST_ORDERS_LIMIT + 2 }, (_, index) =>
      order(`KR-${index}`, {
        status: "served",
        bumpedAtMs: NOW - (index + 5) * 24 * HOUR,
      }),
    );
    const groups = groupTrackedOrders(past.toReversed(), NOW);
    expect(groups.past).toHaveLength(PAST_ORDERS_LIMIT);
    expect(groups.past[0]?.id).toBe("KR-0");
  });
});
