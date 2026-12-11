/** One seat's entry in the floor table doc. */
import type { AvatarStyle } from "@/domain/contracts";

export interface FloorDinerDoc {
  readonly slot: number;
  readonly name: string;
  readonly avatarId: number;
  readonly avatarStyle?: AvatarStyle;
  readonly avatarImageUrl?: string;
  /** When this seat was taken (staff identities only); tells same-name guests apart. */
  readonly joinedAtMs?: number;
  /** Dishes still in the shared bag owned by this seat (staff identities only). */
  readonly bagDishes?: number;
  /** Dishes of this seat found on placed orders (staff identities only). */
  readonly orderDishes?: number;
  /** Placed, non-cancelled orders touching this seat (staff identities only). */
  readonly orderCount?: number;
}
