/** Complimentary table perk: one free dish for every admin-set spend the table's running total reaches during a visit, up to a per-table cap. */
import type { KitchenOrder, KitchenOrderItem } from "@/domain/contracts";

export interface TablePerkSettingsInput {
  readonly enabled: boolean;
  readonly dishId: string;
  readonly thresholdPiasters: number;
  /** Most free dishes one table visit can earn. Older servers omit it: treat as 1. */
  readonly maxPerTable?: number;
}

export interface TablePerkConfig extends TablePerkSettingsInput {
  readonly dishNameEn: string | null;
  readonly dishNameAr: string | null;
  /** False when the perk dish is sold out or archived: nothing is promised. */
  readonly available: boolean;
}

export const DEFAULT_TABLE_PERK_SETTINGS: TablePerkSettingsInput = {
  enabled: true,
  dishId: "sparkling-karkadeh-mint",
  thresholdPiasters: 65_000,
  maxPerTable: 1,
};

export const MIN_TABLE_PERK_THRESHOLD_PIASTERS = 10_000;
export const MAX_TABLE_PERK_THRESHOLD_PIASTERS = 2_000_000;
export const MAX_TABLE_PERK_MAX_PER_TABLE = 10;

export const TABLE_PERK_SUMMARY_EN = "Complimentary · table perk";
export const TABLE_PERK_SUMMARY_AR = "هدية للترابيزة";

export type TablePerkStatus =
  | { readonly kind: "hidden" }
  | { readonly kind: "granted"; readonly ticketCode: string }
  | { readonly kind: "earned"; readonly quantity: number }
  | {
      readonly kind: "progress";
      readonly remainingPiasters: number;
      readonly ratio: number;
      /** Free dishes the table already has, so the bag can say "another". */
      readonly grantedCount: number;
    };

type PerkOrder = Pick<
  KitchenOrder,
  "id" | "status" | "totalPiasters" | "tipPiasters" | "servicePiasters" | "paymentStatus"
> & {
  readonly items: ReadonlyArray<Pick<KitchenOrderItem, "complimentary" | "quantity">>;
};

function liveOrders<T extends PerkOrder>(orders: ReadonlyArray<T>): Array<T> {
  return orders.filter((order) => order.status !== "cancelled");
}

/** Food and drink value of an order, before tip. */
export function orderMenuValuePiasters(order: PerkOrder): number {
  return Math.max(
    0,
    order.totalPiasters - (order.tipPiasters ?? 0) - (order.servicePiasters ?? 0),
  );
}

export function findPerkOrder<T extends PerkOrder>(
  orders: ReadonlyArray<T>,
): T | undefined {
  return liveOrders(orders).findLast((order) =>
    order.items.some((item) => item.complimentary === true),
  );
}

export function perkMaxPerTable(perk: TablePerkSettingsInput): number {
  const max = perk.maxPerTable ?? 1;
  return Number.isFinite(max)
    ? Math.min(MAX_TABLE_PERK_MAX_PER_TABLE, Math.max(1, Math.round(max)))
    : 1;
}

/** Free perk dishes already on the table's non-cancelled orders. */
export function grantedPerkCount(orders: ReadonlyArray<PerkOrder>): number {
  return liveOrders(orders)
    .flatMap((order) => order.items)
    .filter((item) => item.complimentary === true)
    .reduce((sum, item) => sum + Math.max(1, item.quantity), 0);
}

/** As on the server: only paid orders count, since an unpaid hold can still be cancelled. */
function priorSpend(orders: ReadonlyArray<PerkOrder>): number {
  return liveOrders(orders).filter((order) => order.paymentStatus === "paid").reduce(
    (sum, order) => sum + orderMenuValuePiasters(order),
    0,
  );
}

function earnedCount(perk: TablePerkSettingsInput, spend: number): number {
  return Math.min(perkMaxPerTable(perk), Math.floor(spend / perk.thresholdPiasters));
}

/** Same rule the server applies when an order is paid: how many free dishes it adds. */
export function perkQuantityForOrder(params: {
  readonly perk: TablePerkConfig | null;
  readonly sessionOrders: ReadonlyArray<PerkOrder>;
  readonly orderMenuTotalPiasters: number;
}): number {
  const { perk } = params;
  if (!perk || !perk.enabled || !perk.available) {
    return 0;
  }
  const spend = priorSpend(params.sessionOrders) + Math.max(0, params.orderMenuTotalPiasters);
  return Math.max(0, earnedCount(perk, spend) - grantedPerkCount(params.sessionOrders));
}

/** What the guest bag shows: progress, "included with this order", or already sent. */
export function getTablePerkStatus(params: {
  readonly perk: TablePerkConfig | null;
  readonly sessionOrders: ReadonlyArray<PerkOrder>;
  readonly bagTotalPiasters: number;
}): TablePerkStatus {
  const { perk } = params;
  if (!perk || !perk.enabled) {
    return { kind: "hidden" };
  }
  const grantedCount = grantedPerkCount(params.sessionOrders);
  const lastPerkOrder = findPerkOrder(params.sessionOrders);
  const allGiven = grantedCount >= perkMaxPerTable(perk);
  if (lastPerkOrder && (allGiven || !perk.available || !perk.dishNameEn)) {
    return { kind: "granted", ticketCode: lastPerkOrder.id };
  }
  if (!perk.available || !perk.dishNameEn) {
    return { kind: "hidden" };
  }
  const reached = priorSpend(params.sessionOrders) + Math.max(0, params.bagTotalPiasters);
  const quantity = Math.max(0, earnedCount(perk, reached) - grantedCount);
  if (quantity > 0) {
    return { kind: "earned", quantity };
  }
  const levelsDone = Math.max(grantedCount, earnedCount(perk, reached));
  const nextAt = (levelsDone + 1) * perk.thresholdPiasters;
  return {
    kind: "progress",
    remainingPiasters: Math.max(1, nextAt - reached),
    ratio: Math.min(
      1,
      Math.max(0, (reached - levelsDone * perk.thresholdPiasters) / perk.thresholdPiasters),
    ),
    grantedCount,
  };
}

export function buildComplimentaryLine(
  dish: {
    readonly id: string;
    readonly nameEn: string;
    readonly nameAr: string;
    readonly station: KitchenOrderItem["station"];
  },
  quantity = 1,
): KitchenOrderItem {
  return {
    dishId: dish.id,
    nameEn: dish.nameEn,
    nameAr: dish.nameAr,
    quantity,
    modifiersSummaryEn: TABLE_PERK_SUMMARY_EN,
    modifiersSummaryAr: TABLE_PERK_SUMMARY_AR,
    note: "",
    station: dish.station,
    lineTotalPiasters: 0,
    ownerName: "Table",
    checkedOff: false,
    complimentary: true,
  };
}

export type TablePerkValidation =
  | { readonly ok: true }
  | { readonly ok: false; readonly errorEn: string; readonly errorAr: string };

/** Same checks the server runs before saving the perk. */
export function validateTablePerkSettings(
  settings: TablePerkSettingsInput,
  dishes: ReadonlyArray<{ readonly id: string; readonly isArchived?: boolean }>,
): TablePerkValidation {
  const dish = dishes.find((d) => d.id === settings.dishId);
  if (!dish || dish.isArchived) {
    return {
      ok: false,
      errorEn: "Pick a dish that is on the menu.",
      errorAr: "اختار طبق موجود في المنيو.",
    };
  }
  const threshold = Math.round(settings.thresholdPiasters);
  if (
    !Number.isFinite(threshold) ||
    threshold < MIN_TABLE_PERK_THRESHOLD_PIASTERS ||
    threshold > MAX_TABLE_PERK_THRESHOLD_PIASTERS
  ) {
    return {
      ok: false,
      errorEn: "Set a spend between 100 and 20,000 EGP.",
      errorAr: "حدد مبلغ بين 100 و 20,000 جنيه.",
    };
  }
  const max = settings.maxPerTable ?? 1;
  if (!Number.isInteger(max) || max < 1 || max > MAX_TABLE_PERK_MAX_PER_TABLE) {
    return {
      ok: false,
      errorEn: `Allow between 1 and ${MAX_TABLE_PERK_MAX_PER_TABLE} free dishes per table.`,
      errorAr: `حدد من 1 لـ ${MAX_TABLE_PERK_MAX_PER_TABLE} أطباق مجانية للترابيزة.`,
    };
  }
  return { ok: true };
}
