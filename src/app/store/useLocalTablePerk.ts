/** Demo-mode table perk: settings in localStorage, visits keyed by table + PIN. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import type { KitchenOrder, PersistedState } from "@/domain/contracts";
import {
  buildComplimentaryLine,
  DEFAULT_TABLE_PERK_SETTINGS,
  MAX_TABLE_PERK_THRESHOLD_PIASTERS,
  MIN_TABLE_PERK_THRESHOLD_PIASTERS,
  perkMaxPerTable,
  perkQuantityForOrder,
  type TablePerkConfig,
  type TablePerkSettingsInput,
} from "@/domain/table-perk";

const STORAGE_KEY = "krave-local-table-perk";

function loadSettings(): TablePerkSettingsInput {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TablePerkSettingsInput>;
      if (
        typeof parsed.enabled === "boolean" &&
        typeof parsed.dishId === "string" &&
        typeof parsed.thresholdPiasters === "number"
      ) {
        return {
          enabled: parsed.enabled,
          dishId: parsed.dishId,
          thresholdPiasters: Math.min(
            MAX_TABLE_PERK_THRESHOLD_PIASTERS,
            Math.max(MIN_TABLE_PERK_THRESHOLD_PIASTERS, Math.round(parsed.thresholdPiasters) || 0),
          ),
          maxPerTable: perkMaxPerTable({
            ...DEFAULT_TABLE_PERK_SETTINGS,
            maxPerTable: parsed.maxPerTable,
          }),
        };
      }
    }
  } catch {
  }
  return DEFAULT_TABLE_PERK_SETTINGS;
}

/** Demo orders have no server session id, so a visit is keyed by table + PIN. */
export function localVisitKey(session: PersistedState["session"]): string | undefined {
  return session.isJoined && session.tableNumber
    ? `local:${session.tableNumber}:${session.pin}`
    : undefined;
}

export function useLocalTablePerk(params: {
  readonly dishes: ReadonlyArray<MenuDish>;
  readonly soldOutIds: ReadonlyArray<string>;
  readonly session: PersistedState["session"];
  readonly orders: ReadonlyArray<KitchenOrder>;
}) {
  const { dishes, soldOutIds, session, orders } = params;
  const [settings, setSettings] = useState<TablePerkSettingsInput>(loadSettings);

  const tablePerk = useMemo<TablePerkConfig>(() => {
    const dish = dishes.find((d) => d.id === settings.dishId);
    return {
      ...settings,
      dishNameEn: dish?.nameEn ?? null,
      dishNameAr: dish?.nameAr ?? null,
      available: Boolean(dish && !dish.isArchived && !soldOutIds.includes(dish.id)),
    };
  }, [dishes, soldOutIds, settings]);

  const visitKey = localVisitKey(session);
  const tableSessionOrders = useMemo(
    () => (visitKey ? orders.filter((order) => order.sessionId === visitKey) : []),
    [orders, visitKey],
  );

  const latest = useRef({ perk: tablePerk, dishes });
  useEffect(() => {
    latest.current = { perk: tablePerk, dishes };
  }, [dishes, tablePerk]);

  /** The free line to add to a new order, or nothing. Stable across renders. */
  const perkLinesFor = useCallback(
    (
      orderSession: PersistedState["session"],
      allOrders: ReadonlyArray<KitchenOrder>,
      orderMenuTotalPiasters: number,
    ): Array<KitchenOrder["items"][number]> => {
      const key = localVisitKey(orderSession);
      const { perk, dishes: currentDishes } = latest.current;
      const dish = currentDishes.find((d) => d.id === perk.dishId);
      if (!key || !dish) {
        return [];
      }
      const quantity = perkQuantityForOrder({
        perk,
        sessionOrders: allOrders.filter((order) => order.sessionId === key),
        orderMenuTotalPiasters,
      });
      return quantity > 0 ? [buildComplimentaryLine(dish, quantity)] : [];
    },
    [],
  );

  const setTablePerk = useCallback((next: TablePerkSettingsInput) => {
    setSettings(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
    }
  }, []);

  return { tablePerk, tableSessionOrders, perkLinesFor, setTablePerk };
}
