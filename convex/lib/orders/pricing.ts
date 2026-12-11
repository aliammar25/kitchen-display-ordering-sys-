/**
 * Authoritative server-side menu pricing engine.
 *
 * Security rule: NEVER trust prices sent from the browser!
 * Before placing an order or creating a Stripe PaymentIntent, the backend looks up every
 * `dishId`, required option, and extra directly from the `menuItems` database table here,
 * rejects archived or sold-out items, and computes the exact integer piaster total.
 */
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { DEFAULT_MENU_SEED } from "../menu/defaultMenuSeed";

export type PricingStation =
  | "cast-iron"
  | "stone-oven"
  | "oak-charcoal"
  | "bar";

export interface PricingModifierOption {
  readonly id: string;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly deltaPiasters: number;
}

export interface CatalogDishForPricing {
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly station: PricingStation;
  readonly pricePiasters: number;
  readonly soldOut: boolean;
  readonly isArchived: boolean;
  readonly requiredOptions: ReadonlyArray<PricingModifierOption>;
  readonly extras: ReadonlyArray<PricingModifierOption>;
}

export interface ClientOrderItemInput {
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly modifiersSummaryEn: string;
  readonly modifiersSummaryAr: string;
  readonly requiredOption?: PricingModifierOption;
  readonly extras?: ReadonlyArray<PricingModifierOption>;
  readonly note: string;
  readonly station: PricingStation;
  readonly lineTotalPiasters: number;
  readonly ownerName: string;
}

export interface PricedOrderItem {
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly modifiersSummaryEn: string;
  readonly modifiersSummaryAr: string;
  readonly requiredOption?: PricingModifierOption;
  readonly extras?: Array<PricingModifierOption>;
  readonly note: string;
  readonly station: PricingStation;
  readonly lineTotalPiasters: number;
  readonly ownerName: string;
}

export type ServerPricingResult =
  | {
      readonly ok: true;
      readonly pricedItems: Array<PricedOrderItem>;
      readonly menuTotalPiasters: number;
    }
  | {
      readonly ok: false;
      readonly reason: "empty_order" | "sold_out" | "invalid_item";
      readonly unavailableDishIds: Array<string>;
    };

export function buildDefaultMenuCatalogMap(): Map<string, CatalogDishForPricing> {
  const catalogMap = new Map<string, CatalogDishForPricing>();
  for (const dish of DEFAULT_MENU_SEED) {
    catalogMap.set(dish.dishId, {
      dishId: dish.dishId,
      nameEn: dish.nameEn,
      nameAr: dish.nameAr,
      station: dish.station,
      pricePiasters: dish.pricePiasters,
      soldOut: false,
      isArchived: false,
      requiredOptions: dish.requiredOptions,
      extras: dish.extras,
    });
  }
  return catalogMap;
}

export function priceOrderItemsAgainstCatalog(
  items: ReadonlyArray<ClientOrderItemInput>,
  catalogByDishId: ReadonlyMap<string, CatalogDishForPricing>,
): ServerPricingResult {
  if (items.length === 0 || items.length > 50) {
    return { ok: false, reason: "empty_order", unavailableDishIds: [] };
  }

  const unavailableDishIds: Array<string> = [];
  const invalidDishIds: Array<string> = [];
  const pricedItems: Array<PricedOrderItem> = [];

  for (const rawItem of items) {
    const dish = catalogByDishId.get(rawItem.dishId);
    if (!dish || dish.isArchived || dish.soldOut) {
      unavailableDishIds.push(rawItem.dishId);
      continue;
    }

    if (!Number.isFinite(rawItem.quantity) || rawItem.quantity < 1) {
      invalidDishIds.push(rawItem.dishId);
      continue;
    }
    const quantity = Math.min(25, Math.max(1, Math.round(rawItem.quantity)));

    let matchedRequired: PricingModifierOption | undefined;
    if (dish.requiredOptions.length > 0) {
      if (rawItem.requiredOption?.id) {
        matchedRequired = dish.requiredOptions.find(
          (opt) => opt.id === rawItem.requiredOption?.id,
        );
        if (!matchedRequired) {
          invalidDishIds.push(rawItem.dishId);
          continue;
        }
      } else {
        matchedRequired = dish.requiredOptions[0];
      }
    }

    const matchedExtras: Array<PricingModifierOption> = [];
    const seenExtraIds = new Set<string>();
    let hasInvalidExtra = false;
    for (const rawExtra of rawItem.extras ?? []) {
      if (seenExtraIds.has(rawExtra.id)) {
        continue;
      }
      const catalogExtra = dish.extras.find((opt) => opt.id === rawExtra.id);
      if (!catalogExtra) {
        hasInvalidExtra = true;
        break;
      }
      seenExtraIds.add(catalogExtra.id);
      matchedExtras.push(catalogExtra);
    }

    if (hasInvalidExtra) {
      invalidDishIds.push(rawItem.dishId);
      continue;
    }

    if (
      !Number.isFinite(dish.pricePiasters) ||
      dish.pricePiasters < 0 ||
      (matchedRequired && !Number.isFinite(matchedRequired.deltaPiasters)) ||
      matchedExtras.some((opt) => !Number.isFinite(opt.deltaPiasters))
    ) {
      invalidDishIds.push(rawItem.dishId);
      continue;
    }

    // Catalog deltas may be negative (e.g. a cheaper coffee style); only the
    // final unit price is clamped at zero. Client-supplied deltas are ignored
    // because matchedRequired/matchedExtras come from the catalog, not the client.
    const requiredDelta = Math.round(matchedRequired?.deltaPiasters ?? 0);
    const extrasDelta = matchedExtras.reduce(
      (sum, opt) => sum + Math.round(opt.deltaPiasters),
      0,
    );
    const unitPiasters = Math.max(
      0,
      Math.round(dish.pricePiasters) + requiredDelta + extrasDelta,
    );
    const lineTotalPiasters = Math.min(5_000_000, unitPiasters * quantity);
    if (
      !Number.isFinite(unitPiasters) ||
      !Number.isFinite(lineTotalPiasters) ||
      lineTotalPiasters < 0
    ) {
      invalidDishIds.push(rawItem.dishId);
      continue;
    }

    const summaryPartsEn = [
      matchedRequired?.labelEn,
      ...matchedExtras.map((e) => e.labelEn),
    ].filter((part): part is string => Boolean(part));
    const summaryPartsAr = [
      matchedRequired?.labelAr,
      ...matchedExtras.map((e) => e.labelAr),
    ].filter((part): part is string => Boolean(part));

    pricedItems.push({
      dishId: dish.dishId,
      nameEn: dish.nameEn.trim().slice(0, 100),
      nameAr: dish.nameAr.trim().slice(0, 100),
      quantity,
      modifiersSummaryEn: (
        summaryPartsEn.join(" · ") || rawItem.modifiersSummaryEn.trim()
      ).slice(0, 200),
      modifiersSummaryAr: (
        summaryPartsAr.join(" · ") || rawItem.modifiersSummaryAr.trim()
      ).slice(0, 200),
      requiredOption: matchedRequired,
      extras: matchedExtras,
      note: rawItem.note.trim().slice(0, 200),
      station: dish.station,
      lineTotalPiasters,
      ownerName: rawItem.ownerName.trim().slice(0, 40) || "Guest",
    });
  }

  if (unavailableDishIds.length > 0) {
    return {
      ok: false,
      reason: "sold_out",
      unavailableDishIds: [...new Set(unavailableDishIds)],
    };
  }
  if (invalidDishIds.length > 0) {
    return {
      ok: false,
      reason: "invalid_item",
      unavailableDishIds: [...new Set(invalidDishIds)],
    };
  }

  const menuTotalPiasters = pricedItems.reduce(
    (sum, item) => sum + item.lineTotalPiasters,
    0,
  );
  if (!Number.isFinite(menuTotalPiasters) || menuTotalPiasters < 0) {
    return {
      ok: false,
      reason: "invalid_item",
      unavailableDishIds: [],
    };
  }
  return {
    ok: true,
    pricedItems,
    menuTotalPiasters,
  };
}

export async function priceOrderItemsFromDb(
  ctx: QueryCtx | MutationCtx,
  items: ReadonlyArray<ClientOrderItemInput>,
): Promise<ServerPricingResult> {
  if (items.length === 0 || items.length > 50) {
    return { ok: false, reason: "empty_order", unavailableDishIds: [] };
  }

  const menuRows = await ctx.db.query("menuItems").take(250);

  // Authoritative path: price strictly from Convex menuItems table once seeded,
  // or fall back to canonical DEFAULT_MENU_SEED when menuItems has 0 rows (never trust client prices).
  if (menuRows.length > 0) {
    const catalogMap = new Map<string, CatalogDishForPricing>();
    for (const row of menuRows) {
      catalogMap.set(row.dishId, {
        dishId: row.dishId,
        nameEn: row.nameEn,
        nameAr: row.nameAr,
        station: row.station,
        pricePiasters: row.pricePiasters,
        soldOut: row.soldOut,
        isArchived: row.isArchived,
        requiredOptions: row.requiredOptions,
        extras: row.extras,
      });
    }
    return priceOrderItemsAgainstCatalog(items, catalogMap);
  }

  return priceOrderItemsAgainstCatalog(items, buildDefaultMenuCatalogMap());
}

/**
 * Checks only live sold-out / archived status for dishes on an already
 * server-priced `pendingCheckouts` snapshot so mid-checkout menu price edits
 * never trigger false-positive amount-mismatch refunds.
 */
export async function findUnavailableDishIdsFromDb(
  ctx: QueryCtx | MutationCtx,
  items: ReadonlyArray<ClientOrderItemInput>,
): Promise<Array<string>> {
  const menuRows = await ctx.db.query("menuItems").take(250);
  if (menuRows.length === 0) {
    return [];
  }

  const menuByDishId = new Map(menuRows.map((row) => [row.dishId, row]));
  const hits: Array<string> = [];
  for (const item of items) {
    const dish = menuByDishId.get(item.dishId);
    if (!dish || dish.soldOut || dish.isArchived) {
      hits.push(item.dishId);
    }
  }
  return [...new Set(hits)];
}

/** The price parts a bag line keeps from when it was added. */
interface BagLinePrices {
  readonly basePiasters: number;
  readonly requiredOption: PricingModifierOption;
  readonly extras: ReadonlyArray<PricingModifierOption>;
}

function withCurrentDelta(
  option: PricingModifierOption,
  catalog: ReadonlyArray<PricingModifierOption>,
): PricingModifierOption {
  const current = catalog.find((c) => c.id === option.id);
  return current ? { ...option, deltaPiasters: current.deltaPiasters } : option;
}

/**
 * A bag line priced at today's menu, so the bag shows what the order will charge.
 * Ids the menu no longer has keep their old price (sending them fails as dish_changed).
 */
export function withCurrentMenuPrices<T extends BagLinePrices>(
  line: T,
  dish: Pick<CatalogDishForPricing, "pricePiasters" | "requiredOptions" | "extras"> | null,
): T {
  if (!dish) {
    return line;
  }
  return {
    ...line,
    basePiasters: dish.pricePiasters,
    requiredOption: withCurrentDelta(line.requiredOption, dish.requiredOptions),
    extras: line.extras.map((extra) => withCurrentDelta(extra, dish.extras)),
  };
}

/** Every line of a table's bag at today's menu prices (one menu read per dish). */
export async function priceBagAtCurrentMenu<T extends BagLinePrices & { readonly dishId: string }>(
  ctx: QueryCtx,
  lines: ReadonlyArray<T>,
): Promise<Array<T>> {
  const dishes = new Map<string, Doc<"menuItems"> | null>();
  for (const dishId of new Set(lines.map((line) => line.dishId))) {
    dishes.set(
      dishId,
      await ctx.db.query("menuItems").withIndex("by_dish_id", (q) => q.eq("dishId", dishId)).first(),
    );
  }
  return lines.map((line) => withCurrentMenuPrices(line, dishes.get(line.dishId) ?? null));
}
