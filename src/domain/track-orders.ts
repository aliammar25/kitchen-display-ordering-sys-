/** Track orders. */
import type { KitchenOrder } from "@/domain/contracts";

export const FINISHED_ORDER_FEATURE_MS = 3 * 60 * 60 * 1000;

/** How many past orders the tracker lists under the main card. */
export const PAST_ORDERS_LIMIT = 6;

export function isFinishedOrder(order: KitchenOrder): boolean {
  return order.status === "served" || order.status === "cancelled";
}

/** When the order stopped moving: cancelled, served, or (as a fallback) placed. */
export function orderFinishedAtMs(order: KitchenOrder): number {
  return order.cancelledAtMs ?? order.bumpedAtMs ?? order.createdAtMs;
}

export interface TrackedOrderGroups {
  readonly primary: KitchenOrder | undefined;
  readonly otherActive: ReadonlyArray<KitchenOrder>;
  readonly past: ReadonlyArray<KitchenOrder>;
}

export function groupTrackedOrders(
  orders: ReadonlyArray<KitchenOrder>,
  nowMs: number,
): TrackedOrderGroups {
  const active = orders.filter((order) => !isFinishedOrder(order));
  const finished = orders
    .filter(isFinishedOrder)
    .toSorted((a, b) => orderFinishedAtMs(b) - orderFinishedAtMs(a));
  const recentlyFinished = finished.find(
    (order) => nowMs - orderFinishedAtMs(order) < FINISHED_ORDER_FEATURE_MS,
  );
  const primary = active[0] ?? recentlyFinished;
  return {
    primary,
    otherActive: active.filter((order) => order !== primary),
    past: finished
      .filter((order) => order !== primary)
      .slice(0, PAST_ORDERS_LIMIT),
  };
}
