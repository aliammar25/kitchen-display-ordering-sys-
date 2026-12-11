/** Identity check for a bag line: same dish, option, extras, note, and sharing. */
import type { SharedCartItem } from "@/domain/contracts";

export interface CartLineMatchKey {
  readonly ownerDinerId: string;
  readonly dishId: string;
  readonly requiredOptionId: string;
  readonly extrasIds: ReadonlyArray<string>;
  readonly note: string;
  readonly sharedWithTable: boolean;
}

export function idListSignature(ids: ReadonlyArray<string>): string {
  return ids.toSorted().join(",");
}

export function extrasIdSignature(
  extras: ReadonlyArray<{ readonly id: string }>,
): string {
  return idListSignature(extras.map((extra) => extra.id));
}

export function cartLineMatches(
  line: SharedCartItem,
  key: CartLineMatchKey,
): boolean {
  return (
    line.ownerDinerId === key.ownerDinerId &&
    line.dishId === key.dishId &&
    line.requiredOption.id === key.requiredOptionId &&
    extrasIdSignature(line.extras) === idListSignature(key.extrasIds) &&
    line.note.trim() === key.note &&
    Boolean(line.sharedWithTable) === key.sharedWithTable
  );
}
