/** Pure kitchen-ticket state helpers for the offline (local) store. */
import type { KitchenOrder, KdsOrderStatus } from "@/domain/contracts";
import {
  canTransitionKdsStatus,
  deriveKdsStatusAfterCheck,
  pickLatestServedOrder,
} from "@/features/kds/kds-helpers";

export { pickLatestServedOrder };

export function applyKdsStatusAdvance(
  order: KitchenOrder,
  nextStatus: KdsOrderStatus,
): KitchenOrder {
  if (!canTransitionKdsStatus(order.status, nextStatus)) {
    return order;
  }
  return {
    ...order,
    status: nextStatus,
    bumpedAtMs: nextStatus === "served" ? Date.now() : order.bumpedAtMs,
    items:
      nextStatus === "served"
        ? order.items.map((item) => ({ ...item, checkedOff: true }))
        : order.items,
  };
}

export function applyKdsLineToggle(
  order: KitchenOrder,
  lineIndex: number,
): KitchenOrder {
  const items = order.items.map((item, idx) =>
    idx === lineIndex ? { ...item, checkedOff: !item.checkedOff } : item,
  );
  const allLinesChecked =
    items.length > 0 && items.every((item) => item.checkedOff);
  return {
    ...order,
    items,
    status: deriveKdsStatusAfterCheck(order.status, allLinesChecked),
  };
}

/** Reverts one served ticket back onto the line, with every line unchecked. */
export function applyKdsServedRevert(order: KitchenOrder): KitchenOrder {
  if (order.status !== "served") {
    return order;
  }
  return {
    ...order,
    status: "firing",
    bumpedAtMs: undefined,
    recalledAtMs: Date.now(),
    items: order.items.map((item) => ({ ...item, checkedOff: false })),
  };
}
