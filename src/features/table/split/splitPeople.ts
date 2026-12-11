/** Who is in an equal split: seats in use by default, the payer always in. */
import type { TableDiner } from "@/domain/contracts";

/** Ghost seats (nobody using them) start unticked; the payer is always ticked. */
export function defaultSplitDinerIds(
  diners: ReadonlyArray<TableDiner>,
  payerDinerId: string,
): Array<string> {
  return diners.flatMap((diner) =>
    diner.id === payerDinerId || diner.seatInUse === true ? [diner.id] : [],
  );
}

/** Toggle one person in or out of the split; the payer cannot untick themselves. */
export function toggleSplitDinerId(
  selectedIds: ReadonlyArray<string>,
  dinerId: string,
  payerDinerId: string,
): Array<string> {
  if (dinerId === payerDinerId) {
    return selectedIds.includes(payerDinerId)
      ? [...selectedIds]
      : [...selectedIds, payerDinerId];
  }
  return selectedIds.includes(dinerId)
    ? selectedIds.filter((id) => id !== dinerId)
    : [...selectedIds, dinerId];
}
