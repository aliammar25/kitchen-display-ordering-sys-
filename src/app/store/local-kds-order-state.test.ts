/** Pure kitchen-ticket state helpers for the offline (local) store. */
import { describe, expect, it } from "vitest";
import type { KitchenOrder, KitchenOrderItem } from "@/domain/contracts";
import {
  applyKdsServedRevert,
  applyKdsStatusAdvance,
  pickLatestServedOrder,
} from "./local-kds-order-state";

const line = (dishId: string, station: "cast-iron" | "bar"): KitchenOrderItem => ({
  dishId,
  nameEn: dishId.toUpperCase(),
  nameAr: dishId.toUpperCase(),
  quantity: 1,
  modifiersSummaryEn: "",
  modifiersSummaryAr: "",
  note: "",
  station,
  lineTotalPiasters: 250,
  ownerName: "G",
  checkedOff: false,
});

const ticket = (): KitchenOrder => ({
  id: "KR-1",
  tableNumber: "T1",
  guestName: "Guest",
  status: "firing",
  createdAtMs: 1000,
  totalPiasters: 500,
  paymentMethod: "full",
  items: [line("a", "cast-iron"), line("b", "bar")],
});

describe("offline kitchen ticket state", () => {
  it("checks every line off when a plate is served", () => {
    const served = applyKdsStatusAdvance(ticket(), "served");
    expect(served.status).toBe("served");
    expect(served.items.every((item) => item.checkedOff)).toBe(true);
  });

  it("leaves the lines alone on a ticket that is not served", () => {
    const ready = applyKdsStatusAdvance(ticket(), "ready");
    expect(ready.items.every((item) => item.checkedOff)).toBe(false);
  });

  it("reopens a served plate with every line unchecked", () => {
    const served = applyKdsStatusAdvance(ticket(), "served");
    const reopened = applyKdsServedRevert(served);
    expect(reopened.status).toBe("firing");
    expect(reopened.items.every((item) => !item.checkedOff)).toBe(true);
  });

  it("recalls the globally latest served ticket by served time, not creation time", () => {
    const olderCreatedButLatestServed: KitchenOrder = {
      ...ticket(),
      id: "KR-OLD",
      status: "served",
      createdAtMs: 100,
      bumpedAtMs: 900,
    };
    const newerCreatedButEarlierServed: KitchenOrder = {
      ...ticket(),
      id: "KR-NEW",
      status: "served",
      createdAtMs: 800,
      bumpedAtMs: 850,
    };

    expect(
      pickLatestServedOrder([
        olderCreatedButLatestServed,
        newerCreatedButEarlierServed,
      ])?.id,
    ).toBe("KR-OLD");
  });
});
