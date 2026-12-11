/**
 * Dishes on a "pay at the counter" order whose owner already left the table.
 *
 * The rule (owner, 2026-12-13): if the dish's owner is still seated when payment
 * happens, the order goes normally. If they left before payment, whoever pays is
 * asked once per dish — keep it (and pay for it; the line keeps who chose it) or
 * remove it (gone at once). Waiting split orders are handled elsewhere and are
 * never touched here.
 *
 * The same list also carries a dish that sold out after the order was sent:
 * the kitchen cannot make it, so it must come off before payment either way.
 * That one is asked about whoever picked it, seated or not, owned or not.
 */
import { computeServerCheckBreakdown } from "../orders/orderState";

export interface LeftGuestItemSource {
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly lineTotalPiasters: number;
  readonly ownerName: string;
  readonly ownerDinerId?: string;
  readonly sharedWithTable?: boolean;
  readonly complimentary?: boolean;
}

export interface LeftGuestItem {
  /** Position in the order's items array; stable for one remove call. */
  readonly index: number;
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly lineTotalPiasters: number;
  readonly ownerName: string;
  /** Empty when the line has no owner; the remove call echoes this back. */
  readonly ownerDinerId: string;
  /** Why the cashier is asked: the owner left, or the kitchen can no longer make it. */
  readonly reason: "left" | "sold_out";
}

/** The slice of an order these rules read. */
export interface CounterOrderSlice {
  readonly status: string;
  readonly paymentStatus: string;
  readonly payByMs?: number;
  readonly splitShares?: ReadonlyArray<unknown>;
}

/**
 * A pay-at-counter hold still waiting at the cashier: new, unpaid, a pay-by
 * deadline (that is what makes it a counter order), and not a split order.
 */
export function isUnpaidCounterOrder(order: CounterOrderSlice): boolean {
  return (
    order.status === "new" &&
    order.paymentStatus === "unpaid" &&
    order.payByMs !== undefined &&
    (order.splitShares?.length ?? 0) === 0
  );
}

export interface InFlightCardPaymentSlice {
  readonly captureState?: "capturing" | "captured";
  readonly capturingPaymentIntentId?: string;
  readonly splitShares?: ReadonlyArray<{
    readonly paid: boolean;
    readonly holdStatus?: string;
  }>;
}

/**
 * True while a card hold on this order is actively capturing or already held
 * on a split share. An unconfirmed `pendingStripePaymentIntentId` (guest opened
 * and closed the card sheet) is not in flight — Remove cancels it for free.
 */
export function hasInFlightCardPayment(order: InFlightCardPaymentSlice): boolean {
  if (
    order.captureState === "capturing" ||
    Boolean(order.capturingPaymentIntentId)
  ) {
    return true;
  }
  return Boolean(
    order.splitShares?.some(
      (s) => s.paid && (s.holdStatus === "held" || s.holdStatus === "capturing"),
    ),
  );
}

const PENDING_HOLD_TERMINAL_OUTCOMES: ReadonlySet<string> = new Set([
  "payment_canceled",
  "order_hold_released",
  "canceled",
  "cancel_already_terminal",
]);

/**
 * True when Stripe already notified us that this pending PaymentIntent reached
 * `requires_capture` (scheduled for settlement in 2s) and it has not yet been
 * released or canceled.
 */
export function isPendingIntentAuthorizedInEvents(
  events: ReadonlyArray<{ readonly eventType: string; readonly outcome: string }>,
): boolean {
  let sawAuthorized = false;
  for (const ev of events) {
    if (PENDING_HOLD_TERMINAL_OUTCOMES.has(ev.outcome)) {
      return false;
    }
    if (
      ev.eventType === "payment_intent.amount_capturable_updated" &&
      ev.outcome === "order_hold_scheduled"
    ) {
      sawAuthorized = true;
    }
  }
  return sawAuthorized;
}

/**
 * A dish counts as a left guest's when it has an owner who is no longer seated.
 * A dish shared with the whole table belongs to the table, not to the one who
 * picked it, and a free perk dish is never billed — neither is asked about.
 */
export function isLeftGuestItem(
  item: LeftGuestItemSource,
  seatedDinerIds: ReadonlySet<string>,
): boolean {
  return (
    item.ownerDinerId !== undefined &&
    item.ownerDinerId !== "" &&
    !seatedDinerIds.has(item.ownerDinerId) &&
    !item.sharedWithTable &&
    !item.complimentary
  );
}

/**
 * A dish the kitchen can no longer make, whoever picked it and whether they are
 * still seated. A free perk dish is never billed or asked about, sold out or not.
 */
export function isSoldOutItem(
  item: LeftGuestItemSource,
  soldOutDishIds: ReadonlyArray<string> | ReadonlySet<string>,
): boolean {
  return !item.complimentary && new Set(soldOutDishIds).has(item.dishId);
}

export function findLeftGuestItems<TItem extends LeftGuestItemSource>(
  items: ReadonlyArray<TItem>,
  seatedDinerIds: ReadonlyArray<string> | ReadonlySet<string>,
  soldOutDishIds?: ReadonlyArray<string> | ReadonlySet<string>,
): Array<LeftGuestItem> {
  const seated = new Set(seatedDinerIds);
  const soldOut = new Set(soldOutDishIds);
  const listed: Array<LeftGuestItem> = [];
  items.forEach((item, index) => {
    const ownerDinerId = item.ownerDinerId ?? "";
    // Sold out wins over left: the kitchen cannot make it either way round.
    const reason = isSoldOutItem(item, soldOut)
      ? "sold_out"
      : ownerDinerId && isLeftGuestItem(item, seated)
        ? "left"
        : null;
    if (reason) {
      listed.push({
        index,
        dishId: item.dishId,
        nameEn: item.nameEn,
        nameAr: item.nameAr,
        quantity: item.quantity,
        lineTotalPiasters: item.lineTotalPiasters,
        ownerName: item.ownerName,
        ownerDinerId,
        reason,
      });
    }
  });
  return listed;
}

export type RemoveLeftGuestItemPlan<TItem extends LeftGuestItemSource> =
  | {
      readonly ok: false;
      readonly reason: "index_out_of_range" | "item_mismatch" | "not_left_guest";
    }
  | {
      readonly ok: true;
      readonly removedIndex: number;
      readonly removedItem: TItem;
      readonly remainingItems: Array<TItem>;
      readonly breakdown: ReturnType<typeof computeServerCheckBreakdown>;
      readonly cancelOrder: boolean;
    };

/**
 * Plans taking one left guest's dish off a counter order. The expected dish and
 * owner must still match the line at that index, so removing the wrong dish
 * because the screen was stale is refused instead of guessed at.
 *
 * Totals are recomputed the same way a split order recomputes after a removal
 * and the way placing the order priced them: a percentage tip follows the new
 * bill, a typed-in tip amount (tipPercent 0) stays what the guest chose.
 */
export function planRemoveLeftGuestItem<TItem extends LeftGuestItemSource>(params: {
  readonly items: ReadonlyArray<TItem>;
  readonly itemIndex: number;
  readonly expectedDishId: string;
  /** The owner the screen showed; "" for a line with no owner. */
  readonly expectedOwnerDinerId: string;
  /** Optional line/bill fingerprint from the cashier screen to reject shifted twin retries. */
  readonly expectedQuantity?: number;
  readonly expectedLineTotalPiasters?: number;
  readonly expectedItemCount?: number;
  readonly seatedDinerIds: ReadonlyArray<string> | ReadonlySet<string>;
  readonly soldOutDishIds?: ReadonlyArray<string> | ReadonlySet<string>;
  readonly tipPercent: 0 | 5 | 10;
  readonly tipPiasters: number;
}): RemoveLeftGuestItemPlan<TItem> {
  if (
    params.expectedItemCount !== undefined &&
    params.items.length !== params.expectedItemCount
  ) {
    return { ok: false, reason: "item_mismatch" };
  }
  const { itemIndex } = params;
  if (
    !Number.isInteger(itemIndex) ||
    itemIndex < 0 ||
    itemIndex >= params.items.length
  ) {
    return { ok: false, reason: "index_out_of_range" };
  }
  const removedItem = params.items[itemIndex] as TItem;
  // An unowned line carries no owner; the client echoes "" for it.
  if (
    removedItem.dishId !== params.expectedDishId ||
    (removedItem.ownerDinerId ?? "") !== params.expectedOwnerDinerId ||
    (params.expectedQuantity !== undefined &&
      removedItem.quantity !== params.expectedQuantity) ||
    (params.expectedLineTotalPiasters !== undefined &&
      removedItem.lineTotalPiasters !== params.expectedLineTotalPiasters)
  ) {
    return { ok: false, reason: "item_mismatch" };
  }
  if (
    !isSoldOutItem(removedItem, params.soldOutDishIds ?? []) &&
    !isLeftGuestItem(removedItem, new Set(params.seatedDinerIds))
  ) {
    return { ok: false, reason: "not_left_guest" };
  }

  const remainingItems = params.items.filter((_, index) => index !== itemIndex);
  // A free perk line is never billed, whatever price it carries.
  const menuTotal = remainingItems.reduce(
    (sum, item) => sum + (item.complimentary ? 0 : item.lineTotalPiasters),
    0,
  );
  const breakdown = computeServerCheckBreakdown(
    menuTotal,
    params.tipPercent,
    params.tipPercent === 0 ? params.tipPiasters : undefined,
  );

  return {
    ok: true,
    removedIndex: itemIndex,
    removedItem,
    remainingItems,
    breakdown,
    cancelOrder: remainingItems.length === 0,
  };
}
