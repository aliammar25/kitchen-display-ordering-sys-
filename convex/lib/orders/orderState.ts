/**
 * Kitchen ticket state machine & Egypt VAT math (pure functions, unit + property tested).
 *
 * Key business rules:
 * - Menu prices in Egypt are VAT-inclusive (14%), so net subtotal = `total / 1.14`
 *   (`EGYPT_VAT_DIVISOR`) and tax = `total - net`.
 * - Ticket transitions follow `ALLOWED_KDS_TRANSITIONS` below — cancelled tickets can never
 *   be resurrected, while served tickets can be recalled back to `firing` if a plate needs remaking.
 */
import { isValidDinerId } from "../security/validation";

export type ServerOrderStatus =
  | "new"
  | "firing"
  | "ready"
  | "served"
  | "cancelled";

export const EGYPT_VAT_DIVISOR = 1.14;
export const MAX_TIP_PIASTERS = 200_000;

/**
 * Explicit KDS state-transition table:
 * - Forward cooking flow: new -> firing | ready | served, firing -> ready | served, ready -> served
 * - Controlled recall: served -> firing (or ready for legacy), never mutating cancelled
 *
 * The table is the SHARED manual-bump contract, so it never contains a
 * correction edge: "ready -> firing" is not a bump a cook can ask for. That
 * correction (un-ticking a line on a plate that was ticked off completely sends
 * the ticket back to the line) lives in deriveKdsStatusAfterToggle and is only
 * reachable through the line check-off path.
 */
const ALLOWED_KDS_TRANSITIONS: Record<
  Exclude<ServerOrderStatus, "cancelled">,
  ReadonlyArray<Exclude<ServerOrderStatus, "cancelled">>
> = {
  new: ["firing", "ready", "served"],
  firing: ["ready", "served"],
  ready: ["served"],
  served: ["firing", "ready"],
};

export function canTransitionKdsStatus(
  from: ServerOrderStatus,
  to: ServerOrderStatus,
): boolean {
  if (from === "cancelled" || to === "cancelled") {
    return false;
  }
  return ALLOWED_KDS_TRANSITIONS[from].includes(to);
}

/**
 * Status a ticket should hold after one line was ticked or unticked.
 *
 * - Every line ticked off means the plate is cooked: "ready", whatever the
 *   ticket started as.
 * - A line coming off the checklist means the plate is NOT done: a ticket that
 *   was "new" starts cooking ("firing") and a ticket that was "ready" goes
 *   back to the line ("firing").
 * - Any other ticket keeps its current status.
 *
 * The "ready -> firing" correction is deliberately NOT in the shared
 * transition table: it is a consequence of a checklist edit, never a manual
 * bump a client can ask for.
 */
export function deriveKdsStatusAfterToggle(
  current: ServerOrderStatus,
  allLinesChecked: boolean,
): ServerOrderStatus {
  if (allLinesChecked) {
    return "ready";
  }
  if (current === "new" || current === "ready") {
    return "firing";
  }
  return current;
}

export function canToggleOrderLine(
  paymentStatus: "unpaid" | "paid",
  status: ServerOrderStatus,
): boolean {
  return (
    paymentStatus === "paid" &&
    status !== "cancelled" &&
    status !== "served"
  );
}

/**
 * Egyptian VAT-inclusive breakdown for casual non-touristic restaurants:
 * Menu prices include 14% VAT (exact piaster conservation: subtotal + vat + tip === total).
 */
export function computeServerCheckBreakdown(
  menuTotalPiasters: number,
  tipPercent: 0 | 5 | 10,
  explicitTipPiasters?: number,
) {
  const safeMenuTotal = Math.max(0, Math.round(menuTotalPiasters));
  const subtotalPiasters = Math.round(safeMenuTotal / EGYPT_VAT_DIVISOR);
  const servicePiasters = 0;
  const vatPiasters = Math.max(0, safeMenuTotal - subtotalPiasters);
  const hasExplicitTip =
    typeof explicitTipPiasters === "number" &&
    Number.isFinite(explicitTipPiasters);
  const pctTipPiasters = Math.round((safeMenuTotal * tipPercent) / 100);
  const tipPiasters = hasExplicitTip
    ? Math.min(MAX_TIP_PIASTERS, Math.max(0, Math.round(explicitTipPiasters)))
    : pctTipPiasters;
  const resolvedTipPercent: 0 | 5 | 10 =
    hasExplicitTip && tipPiasters !== pctTipPiasters ? 0 : tipPercent;
  return {
    subtotalPiasters,
    servicePiasters,
    vatPiasters,
    tipPercent: resolvedTipPercent,
    tipPiasters,
    totalPiasters: safeMenuTotal + tipPiasters,
  };
}

export function splitEquallyServer(
  totalPiasters: number,
  count: number,
): Array<number> {
  const safeCount = Math.max(1, Math.floor(count));
  const base = Math.floor(totalPiasters / safeCount);
  const remainder = totalPiasters - base * safeCount;
  return Array.from({ length: safeCount }, (_, i) =>
    i < remainder ? base + 1 : base,
  );
}

/** One seated person who can be in an equal split. */
export interface SplitDiner {
  readonly id: string;
}

export type PickSplitPeopleResult<T extends SplitDiner> =
  | { readonly ok: true; readonly people: Array<T> }
  | { readonly ok: false; readonly reason: "split_people_changed" };

/**
 * The people in an equal split, in seat order. No chosen ids (an older phone)
 * means everyone seated. Chosen ids must be seated, unique, valid, capped,
 * include the payer, and number at least 2; anything else is refused so the
 * guest re-checks who's in the split instead of charging a stale table.
 */
export function pickSplitPeople<T extends SplitDiner>(
  diners: ReadonlyArray<T>,
  splitDinerIds: ReadonlyArray<string> | undefined,
  payerDinerId: string | undefined,
): PickSplitPeopleResult<T> {
  if (splitDinerIds === undefined) {
    return { ok: true, people: [...diners] };
  }
  const refused: PickSplitPeopleResult<T> = {
    ok: false,
    reason: "split_people_changed",
  };
  if (splitDinerIds.length < 2 || splitDinerIds.length > 12) {
    return refused;
  }
  if (new Set(splitDinerIds).size !== splitDinerIds.length) {
    return refused;
  }
  if (splitDinerIds.some((id) => !isValidDinerId(id))) {
    return refused;
  }
  if (
    payerDinerId !== undefined &&
    !splitDinerIds.includes(payerDinerId)
  ) {
    return refused;
  }
  const chosen = new Set(splitDinerIds);
  if (splitDinerIds.some((id) => !diners.some((diner) => diner.id === id))) {
    return refused;
  }
  return {
    ok: true,
    people: diners.filter((diner) => chosen.has(diner.id)),
  };
}

/** Share amounts aligned to `people` (seat order), payer first in the rounding. */
export function splitAmountsForPeople(
  totalPiasters: number,
  people: ReadonlyArray<SplitDiner>,
  payerDinerId: string | undefined,
): Array<number> {
  const shares = splitEquallyServer(totalPiasters, people.length);
  const payerIdx = payerDinerId
    ? people.findIndex((person) => person.id === payerDinerId)
    : -1;
  let otherCursor = payerIdx >= 0 ? 1 : 0;
  return people.map((_, idx) =>
    payerIdx >= 0 && idx === payerIdx
      ? (shares[0] ?? 0)
      : (shares[otherCursor++] ?? 0),
  );
}
