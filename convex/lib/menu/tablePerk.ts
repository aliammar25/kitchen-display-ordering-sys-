/**
 * Complimentary table perk: one free dish for every threshold the table's
 * running total reaches, up to `maxPerTable` per table session.
 *
 * The admin picks the dish, the threshold and the cap in Menu Manager (stored in
 * the `tablePerkSettings` singleton). When an order is paid, the server works out
 * how many free dishes the table's paid spend has earned, subtracts the ones already
 * given, and adds the difference to that order (`grantTablePerkIfPaid`).
 *
 * Nothing is stored per table: what was given is derived from the session's
 * non-cancelled orders. Paid spend counts across all of them, so splitting one big
 * order into small ones never earns more than ordering it at once.
 */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";

export const DEFAULT_TABLE_PERK_DISH_ID = "sparkling-karkadeh-mint";
export const DEFAULT_TABLE_PERK_THRESHOLD_PIASTERS = 65_000;
export const MIN_TABLE_PERK_THRESHOLD_PIASTERS = 10_000;
export const MAX_TABLE_PERK_THRESHOLD_PIASTERS = 2_000_000;
export const DEFAULT_TABLE_PERK_MAX_PER_TABLE = 1;
export const MAX_TABLE_PERK_MAX_PER_TABLE = 10;

export const TABLE_PERK_SUMMARY_EN = "Complimentary · table perk";
export const TABLE_PERK_SUMMARY_AR = "هدية للترابيزة";

export interface TablePerkSettings {
  readonly enabled: boolean;
  readonly dishId: string;
  readonly thresholdPiasters: number;
  readonly maxPerTable: number;
}

interface PerkOrderSnapshot {
  readonly status: string;
  readonly paymentStatus?: string;
  readonly totalPiasters: number;
  readonly tipPiasters: number;
  readonly servicePiasters?: number;
  readonly items: ReadonlyArray<{
    readonly complimentary?: boolean;
    readonly quantity?: number;
  }>;
}

interface PerkDishSnapshot {
  readonly soldOut: boolean;
  readonly isArchived: boolean;
}

export function clampPerkThreshold(piasters: number): number {
  if (!Number.isFinite(piasters)) {
    return DEFAULT_TABLE_PERK_THRESHOLD_PIASTERS;
  }
  return Math.min(
    MAX_TABLE_PERK_THRESHOLD_PIASTERS,
    Math.max(MIN_TABLE_PERK_THRESHOLD_PIASTERS, Math.round(piasters)),
  );
}

export function clampPerkMaxPerTable(count: number | undefined): number {
  if (count === undefined || !Number.isFinite(count)) {
    return DEFAULT_TABLE_PERK_MAX_PER_TABLE;
  }
  return Math.min(MAX_TABLE_PERK_MAX_PER_TABLE, Math.max(1, Math.round(count)));
}

/**
 * Food and drink value of an order (what counts toward the perk): the total
 * without tip or any service charge. Menu prices already include VAT.
 */
export function orderMenuValuePiasters(order: PerkOrderSnapshot): number {
  return Math.max(
    0,
    order.totalPiasters - order.tipPiasters - (order.servicePiasters ?? 0),
  );
}

/** Free perk dishes already given to the table on its non-cancelled orders. */
export function grantedPerkCount(
  orders: ReadonlyArray<PerkOrderSnapshot>,
): number {
  return orders
    .filter((order) => order.status !== "cancelled")
    .flatMap((order) => order.items)
    .filter((item) => item.complimentary === true)
    .reduce((sum, item) => sum + Math.max(1, item.quantity ?? 1), 0);
}

/**
 * Pure decision: how many free perk dishes the order being created adds.
 * `sessionOrders` are the orders already placed in this table session.
 */
export function perkQuantityToGrant(params: {
  readonly settings: TablePerkSettings;
  readonly dish: PerkDishSnapshot | null;
  readonly sessionOrders: ReadonlyArray<PerkOrderSnapshot>;
  readonly orderMenuTotalPiasters: number;
}): number {
  const { settings, dish } = params;
  if (!settings.enabled || !dish || dish.soldOut || dish.isArchived) {
    return 0;
  }
  // Only paid orders count: an unpaid hold can still be cancelled after the perk is given.
  const priorTotal = params.sessionOrders
    .filter((order) => order.status !== "cancelled" && order.paymentStatus === "paid")
    .reduce((sum, order) => sum + orderMenuValuePiasters(order), 0);
  const tableTotal = priorTotal + Math.max(0, params.orderMenuTotalPiasters);
  const earned = Math.min(
    clampPerkMaxPerTable(settings.maxPerTable),
    Math.floor(tableTotal / settings.thresholdPiasters),
  );
  return Math.max(0, earned - grantedPerkCount(params.sessionOrders));
}

export async function readTablePerkSettings(
  ctx: QueryCtx | MutationCtx,
): Promise<TablePerkSettings> {
  const row = await ctx.db.query("tablePerkSettings").first();
  if (!row) {
    return {
      enabled: true,
      dishId: DEFAULT_TABLE_PERK_DISH_ID,
      thresholdPiasters: DEFAULT_TABLE_PERK_THRESHOLD_PIASTERS,
      maxPerTable: DEFAULT_TABLE_PERK_MAX_PER_TABLE,
    };
  }
  return {
    enabled: row.enabled,
    dishId: row.dishId,
    thresholdPiasters: clampPerkThreshold(row.thresholdPiasters),
    maxPerTable: clampPerkMaxPerTable(row.maxPerTable),
  };
}

async function findMenuItem(
  ctx: QueryCtx | MutationCtx,
  dishId: string,
): Promise<Doc<"menuItems"> | null> {
  return ctx.db
    .query("menuItems")
    .withIndex("by_dish_id", (q) => q.eq("dishId", dishId))
    // first(), not unique(): a duplicate dish row must never block every order.
    .first();
}

/** Public view of the perk for the guest bag and the admin card. */
export async function readTablePerkForClient(ctx: QueryCtx) {
  const settings = await readTablePerkSettings(ctx);
  const dish = await findMenuItem(ctx, settings.dishId);
  return {
    enabled: settings.enabled,
    dishId: settings.dishId,
    thresholdPiasters: settings.thresholdPiasters,
    maxPerTable: settings.maxPerTable,
    dishNameEn: dish?.nameEn ?? null,
    dishNameAr: dish?.nameAr ?? null,
    available: Boolean(dish && !dish.soldOut && !dish.isArchived),
  };
}

/**
 * Run whenever an order may have just become paid: when the table's paid spend now
 * crosses the next threshold, this order gets the free dish as a 0 EGP line marked
 * `complimentary`, so it reaches the kitchen, the receipt and reports. Unpaid orders
 * never count, and mutations run one at a time, so two payments can't both earn it.
 */
export async function grantTablePerkIfPaid(
  ctx: MutationCtx,
  orderId: Id<"orders">,
): Promise<void> {
  const order = await ctx.db.get("orders", orderId);
  if (
    !order?.sessionId ||
    order.paymentStatus !== "paid" ||
    order.status === "cancelled" ||
    order.items.some((item) => item.complimentary === true)
  ) {
    return;
  }
  const settings = await readTablePerkSettings(ctx);
  if (!settings.enabled) {
    return;
  }
  const dish = await findMenuItem(ctx, settings.dishId);
  const otherOrders = (
    await ctx.db
      .query("orders")
      .withIndex("by_session", (q) => q.eq("sessionId", order.sessionId))
      .collect()
  ).filter((other) => other._id !== order._id);
  const quantity = perkQuantityToGrant({
    settings,
    dish,
    sessionOrders: otherOrders,
    orderMenuTotalPiasters: orderMenuValuePiasters(order),
  });
  if (quantity <= 0 || !dish) {
    return;
  }
  await ctx.db.patch("orders", order._id, {
    items: [
      ...order.items,
      {
        dishId: dish.dishId,
        nameEn: dish.nameEn,
        nameAr: dish.nameAr,
        quantity,
        modifiersSummaryEn: TABLE_PERK_SUMMARY_EN,
        modifiersSummaryAr: TABLE_PERK_SUMMARY_AR,
        note: "",
        station: dish.station,
        lineTotalPiasters: 0,
        ownerName: "Table",
        complimentary: true,
        checkedOff: false,
      },
    ],
  });
}
