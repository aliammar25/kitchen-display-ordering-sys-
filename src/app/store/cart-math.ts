/** Shared cart math & item ownership helpers (plus the main `KraveStoreContext` handle). */
import { createContext } from "react";
import type { KraveStoreContextValue } from "@/app/store/types";
import type {
  SharedCartItem,
  TableSessionState,
  UserAccount,
} from "@/domain/contracts";

export const KraveStoreContext = createContext<KraveStoreContextValue | null>(
  null,
);

export function computeCartItemUnitPiasters(item: SharedCartItem): number {
  const extrasSum = item.extras.reduce(
    (sum, extra) => sum + extra.deltaPiasters,
    0,
  );
  return Math.max(
    0,
    item.basePiasters + item.requiredOption.deltaPiasters + extrasSum,
  );
}

export function computeCartItemLinePiasters(item: SharedCartItem): number {
  return computeCartItemUnitPiasters(item) * item.quantity;
}

export function isCartItemOwnedByCurrentDiner(
  item: SharedCartItem,
  session: TableSessionState,
  account: UserAccount | null,
): boolean {
  if (!session.isJoined) {
    return true;
  }
  const youDiner = session.diners.find((d) => d.isYou);
  if (youDiner && item.ownerDinerId) {
    return item.ownerDinerId === youDiner.id;
  }
  const activeName = (
    session.guestName ||
    account?.name ||
    "Guest"
  ).toLowerCase();
  return item.ownerName.toLowerCase() === activeName;
}

export function generatePin(): string {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return String(1000 + (value % 9000));
}
