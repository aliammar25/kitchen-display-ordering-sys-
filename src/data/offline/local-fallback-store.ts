/** Offline / browser-only demo storage (`localStorage`). */
import type { BackendMode, FloorTableInfo, PersistedState } from "@/domain/contracts";
import { MAADI_FLOOR_TABLES } from "@/domain/reservation-engine";

export interface KraveRepository {
  readonly mode: BackendMode;
  readonly isRemoteConfigured: boolean;
  readonly loadState: () => PersistedState;
  readonly saveState: (state: PersistedState) => void;
}

export const STORAGE_KEY = "krave-flamelink-state-v5";

const LEGACY_KEYS: ReadonlyArray<string> = [
  "krave-flamelink-state-v1",
  "krave-flamelink-state-v2",
  "krave-flamelink-state-v3",
  "krave-flamelink-state-v4",
];

export const FLOOR_TABLES: ReadonlyArray<FloorTableInfo> =
  MAADI_FLOOR_TABLES.map((table) => ({
    number: table.number,
    seats: table.seats,
    shape: table.shape,
    zone: table.zone,
    x: table.x,
    y: table.y,
    adjacentTo: table.adjacentTo,
    occupied: false,
    reserved: false,
    activeDiners: [],
  }));

function createInitialState(): PersistedState {
  return {
    session: {
      isJoined: false,
      tableNumber: "",
      pin: "",
      guestName: "",
      guestAvatarId: 0,
      diners: [],
    },
    cart: [],
    soldOutIds: [],
    favoriteDishIds: [],
    account: null,
    reservations: [],
    waitlistEmail: null,
    orders: [],
  };
}

export function createLocalFallbackRepository(): KraveRepository {
  return {
    mode: "local",
    isRemoteConfigured: false,
    loadState: (): PersistedState => {
      try {
        for (const oldKey of LEGACY_KEYS) {
          window.localStorage.removeItem(oldKey);
        }
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          return createInitialState();
        }
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        const fallback = createInitialState();

        return {
          session: parsed.session ?? fallback.session,
          cart: Array.isArray(parsed.cart) ? parsed.cart : fallback.cart,
          soldOutIds: Array.isArray(parsed.soldOutIds)
            ? parsed.soldOutIds
            : fallback.soldOutIds,
          favoriteDishIds: Array.isArray(parsed.favoriteDishIds)
            ? parsed.favoriteDishIds
            : fallback.favoriteDishIds,
          orders: Array.isArray(parsed.orders) ? parsed.orders : fallback.orders,
          account: parsed.account
            ? { ...parsed.account, role: parsed.account.role ?? "customer" }
            : null,
          reservations: Array.isArray(parsed.reservations)
            ? parsed.reservations
            : fallback.reservations,
          waitlistEmail:
            typeof parsed.waitlistEmail === "string"
              ? parsed.waitlistEmail
              : null,
        };
      } catch {
        return createInitialState();
      }
    },
    saveState: (state: PersistedState): void => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
      }
    },
  };
}
