/** Station metadata, all-day batch aggregation, bump timing math, and Web Audio chime. */
import type { KdsOrderStatus, KitchenOrder } from "@/app/store/store-context";
import type { DishStation } from "@/data/catalog/menu-catalog";
import { containsAllergyKeyword } from "@/domain/allergies";

export const WARNING_MS = 6 * 60_000;
export const OVERDUE_MS = 12 * 60_000;
export const MAX_DISPLAY_MINS = 25;

export function selectActiveOrdersForChime(
  addedOrders: ReadonlyArray<KitchenOrder>,
  loadMoreStartedAtMs: number | null,
): Array<KitchenOrder> {
  return loadMoreStartedAtMs === null
    ? [...addedOrders]
    : addedOrders.filter(
        (order) =>
          (order.paidAtMs ?? order.createdAtMs) >= loadMoreStartedAtMs,
      );
}

export interface StationMeta {
  readonly en: string;
  readonly ar: string;
  readonly shortEn: string;
  readonly shortAr: string;
  readonly dot: string;
}

export const STATION_META: Record<DishStation | "all", StationMeta> = {
  all: {
    en: "Expo",
    ar: "الكل",
    shortEn: "EXPO",
    shortAr: "الكل",
    dot: "bg-zinc-200",
  },
  "cast-iron": {
    en: "Cast-Iron",
    ar: "الجريل",
    shortEn: "Cast-Iron",
    shortAr: "الجريل",
    dot: "bg-primary",
  },
  "stone-oven": {
    en: "Oven",
    ar: "الفرن",
    shortEn: "Oven",
    shortAr: "الفرن",
    dot: "bg-primary/70",
  },
  "oak-charcoal": {
    en: "Charcoal",
    ar: "الفحم",
    shortEn: "Charcoal",
    shortAr: "الفحم",
    dot: "bg-status-ready",
  },
  bar: {
    en: "Bar",
    ar: "البار",
    shortEn: "Bar",
    shortAr: "البار",
    dot: "bg-zinc-400",
  },
};

export const KDS_STATIONS: ReadonlyArray<DishStation | "all"> = [
  "all",
  "cast-iron",
  "stone-oven",
  "oak-charcoal",
  "bar",
];

export function compareKdsRailOrders(
  a: KitchenOrder,
  b: KitchenOrder,
): number {
  const aIsRecalled = typeof a.recalledAtMs === "number";
  const bIsRecalled = typeof b.recalledAtMs === "number";
  if (aIsRecalled !== bIsRecalled) {
    return aIsRecalled ? 1 : -1;
  }
  if (aIsRecalled && bIsRecalled) {
    return (a.recalledAtMs ?? 0) - (b.recalledAtMs ?? 0);
  }
  return kitchenStartMs(a) - kitchenStartMs(b);
}

/** When the kitchen clock starts: at payment (a split can wait for its last share). */
export function kitchenStartMs(order: KitchenOrder): number {
  return order.paidAtMs ?? order.createdAtMs;
}

export type KitchenWaitAlert = "none" | "late_15" | "late_30";

export type KitchenWaitAlertSlice = Pick<
  KitchenOrder,
  "status" | "paymentStatus" | "createdAtMs" | "paidAtMs"
>;

/** Paid ticket still untouched: nudged at 15 and 30 minutes from payment. */
export function kitchenWaitAlert(
  order: KitchenWaitAlertSlice,
  nowMs: number,
): KitchenWaitAlert {
  if (order.status !== "new" || order.paymentStatus !== "paid") {
    return "none";
  }
  const waitedMs = nowMs - (order.paidAtMs ?? order.createdAtMs);
  if (waitedMs >= 30 * 60_000) {
    return "late_30";
  }
  return waitedMs >= 15 * 60_000 ? "late_15" : "none";
}

export function compareKdsServedOrders(
  a: KitchenOrder,
  b: KitchenOrder,
): number {
  return (
    (b.bumpedAtMs ?? b.createdAtMs) -
    (a.bumpedAtMs ?? a.createdAtMs)
  );
}

export function pickLatestServedOrder(
  orders: ReadonlyArray<KitchenOrder>,
): KitchenOrder | null {
  return (
    orders
      .filter((order) => order.status === "served")
      .toSorted(compareKdsServedOrders)[0] ?? null
  );
}

export function formatTableTag(tableNumber: string, isAr: boolean): string {
  if (tableNumber === "Counter") {
    return isAr ? "كاونتر" : "CTR";
  }
  return isAr ? `ت${tableNumber}` : `T${tableNumber}`;
}

export function formatElapsed(createdAtMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins >= MAX_DISPLAY_MINS) {
    return `${MAX_DISPLAY_MINS}:00+`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatWallClock(nowMs: number): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Cairo",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(nowMs));
  } catch {
    return "";
  }
}

export function computeAvgBumpMs(
  servedOrders: ReadonlyArray<KitchenOrder>,
): number | null {
  let total = 0;
  let count = 0;
  for (const order of servedOrders) {
    const startMs = kitchenStartMs(order);
    if (
      typeof order.bumpedAtMs === "number" &&
      order.bumpedAtMs > startMs
    ) {
      total += Math.min(60 * 60_000, order.bumpedAtMs - startMs);
      count += 1;
    }
  }
  return count > 0 ? Math.round(total / count) : null;
}

export function formatShortDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function extractTicketAllergyBanner(order: KitchenOrder): string | null {
  const parts: Array<string> = [];
  const pushUniqueSegment = (raw: string, requireKeyword: boolean) => {
    for (const seg of raw.split(/[·,،|]+/)) {
      const cleaned = seg.trim();
      if (!cleaned) {
        continue;
      }
      if (requireKeyword && !containsAllergyKeyword(cleaned)) {
        continue;
      }
      const lower = cleaned.toLowerCase();
      if (!parts.some((existing) => existing.toLowerCase() === lower)) {
        parts.push(cleaned);
      }
    }
  };

  if (order.allergyAlert?.trim()) {
    pushUniqueSegment(order.allergyAlert, false);
  }
  for (const item of order.items) {
    const trimmed = item.note.trim();
    if (trimmed && containsAllergyKeyword(trimmed)) {
      pushUniqueSegment(trimmed, true);
    }
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function cleanLineNote(
  rawNote: string,
  allergyBanner: string | null,
): string | null {
  const trimmed = rawNote.trim();
  if (!trimmed) {
    return null;
  }
  const allergySet = new Set(
    (allergyBanner ?? "")
      .split(/[·,،|]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  const kept = trimmed
    .split(/[·|]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !allergySet.has(s.toLowerCase()));
  return kept.length > 0 ? kept.join(" · ") : null;
}

export function cleanModifierParts(
  dishName: string,
  rawModifiers: string,
): ReadonlyArray<string> {
  const normalizedDish = dishName.trim().toLowerCase();
  return rawModifiers
    .split(" · ")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower === normalizedDish) {
        return "";
      }
      if (normalizedDish.length >= 4 && lower.startsWith(normalizedDish)) {
        const remainder = part
          .slice(dishName.trim().length)
          .trim()
          .replace(/^[(\-–—:]+/, "")
          .replace(/\)+$/, "")
          .trim();
        return remainder;
      }
      return part;
    })
    .filter(Boolean);
}

export function getNextAction(
  status: KdsOrderStatus,
  isAr: boolean,
  allChecked: boolean,
): {
  readonly next: KdsOrderStatus;
  readonly label: string;
  readonly btnCls: string;
} | null {
  if (status === "new") {
    return allChecked
      ? {
          next: "served",
          label: isAr ? "تم التسليم" : "Bump Done",
          btnCls:
            "bg-status-ready text-white hover:bg-status-ready/90 ring-2 ring-status-ready/40",
        }
      : {
          next: "firing",
          label: isAr ? "بدء التحضير" : "Fire",
          btnCls: "bg-zinc-900 text-white hover:bg-zinc-800",
        };
  }
  if (status === "firing") {
    return {
      next: "served",
      label: isAr ? "تم التسليم" : "Bump Done",
      btnCls: allChecked
        ? "bg-status-ready text-white hover:bg-status-ready/90 ring-2 ring-status-ready/40"
        : "bg-status-ready text-white hover:bg-status-ready/90",
    };
  }
  if (status === "ready") {
    return {
      next: "served",
      label: isAr ? "تم التسليم" : "Bump Done",
      btnCls: "bg-status-ready text-white hover:bg-status-ready/90",
    };
  }
  return null;
}

export interface AllDayDishSummary {
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly station: DishStation;
  readonly quantity: number;
}

export function computeAllDayBatch(
  orders: ReadonlyArray<KitchenOrder>,
  stationFilter: DishStation | "all",
): ReadonlyArray<AllDayDishSummary> {
  const map = new Map<string, AllDayDishSummary>();
  for (const order of orders) {
    if (order.status !== "new" && order.status !== "firing") {
      continue;
    }
    for (const item of order.items) {
      if (item.checkedOff) {
        continue;
      }
      if (stationFilter !== "all" && item.station !== stationFilter) {
        continue;
      }
      const existing = map.get(item.dishId);
      if (existing) {
        map.set(item.dishId, {
          ...existing,
          quantity: existing.quantity + item.quantity,
        });
      } else {
        map.set(item.dishId, {
          dishId: item.dishId,
          nameEn: item.nameEn,
          nameAr: item.nameAr,
          station: item.station,
          quantity: item.quantity,
        });
      }
    }
  }
  return [...map.values()].toSorted((a, b) => b.quantity - a.quantity);
}

let sharedPassAudioCtx: AudioContext | null = null;

export const KDS_STATUS_TRANSITIONS: Record<
  KdsOrderStatus,
  ReadonlyArray<KdsOrderStatus>
> = {
  new: ["firing", "ready", "served"],
  firing: ["ready", "served"],
  ready: ["served"],
  served: ["firing", "ready"],
  cancelled: [],
};

export function canTransitionKdsStatus(
  from: KdsOrderStatus,
  to: KdsOrderStatus,
): boolean {
  if (from === "cancelled" || to === "cancelled") {
    return false;
  }
  return KDS_STATUS_TRANSITIONS[from].includes(to);
}

export function deriveKdsStatusAfterCheck(
  current: KdsOrderStatus,
  allLinesChecked: boolean,
): KdsOrderStatus {
  if (allLinesChecked) {
    return "ready";
  }
  if (current === "new" || current === "ready") {
    return "firing";
  }
  return current;
}

export function playPassChime() {
  try {
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) {
      return;
    }
    if (!sharedPassAudioCtx || sharedPassAudioCtx.state === "closed") {
      sharedPassAudioCtx = new AudioCtx();
    }
    if (sharedPassAudioCtx.state === "suspended") {
      void sharedPassAudioCtx.resume();
    }
    const ctx = sharedPassAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
  }
}
