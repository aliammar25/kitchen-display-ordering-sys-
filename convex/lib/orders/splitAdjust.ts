/**
 * Taking one guest's dishes out of a "split equally" order that is still waiting for
 * payment, and working out what everyone else now owes or gets back.
 *
 * The rule a guest can say in one sentence: the bill without those dishes is paid by
 * the people still at the table. Unpaid shares split what is left; if everyone left has
 * already paid, one "rest of the bill" share is open to anyone; if they paid more than
 * the new bill, the difference goes back to them.
 */
import { computeServerCheckBreakdown, splitEquallyServer } from "./orderState";

export const REST_OF_BILL_DINER_ID = "rest-of-bill";

export interface AdjustableShare {
  readonly dinerId: string;
  readonly dinerName: string;
  readonly amountPiasters: number;
  readonly paid: boolean;
  readonly paidByName?: string;
  readonly paidChannel?: "instapay" | "apple-pay" | "card" | "cashier";
  readonly paidAtMs?: number;
  readonly stripePaymentIntentId?: string;
  readonly holdStatus?: "held" | "capturing" | "captured" | "released";
  readonly authorizedPiasters?: number;
  readonly captureAmountPiasters?: number;
  /** Given back (or reduced before capture) after dishes were taken out. */
  readonly refundPiasters?: number;
  readonly restOfBill?: boolean;
}

export interface AdjustableItem {
  readonly lineTotalPiasters: number;
  readonly ownerDinerId?: string;
  readonly sharedWithTable?: boolean;
  readonly complimentary?: boolean;
}

export interface ShareRefund {
  readonly shareIndex: number;
  readonly amountPiasters: number;
}

export type DinerRemovalPlan<TItem extends AdjustableItem> =
  | { readonly kind: "not_in_split" }
  | { readonly kind: "share_paid" }
  | { readonly kind: "cancel_order" }
  | {
      readonly kind: "adjusted";
      readonly items: Array<TItem>;
      readonly removedCount: number;
      readonly breakdown: ReturnType<typeof computeServerCheckBreakdown>;
      readonly shares: Array<AdjustableShare>;
      readonly refunds: Array<ShareRefund>;
      readonly fullyPaid: boolean;
    };

/** What a paid share still holds after any money already given back. */
export function heldPiasters(share: AdjustableShare): number {
  return share.paid ? Math.max(0, share.amountPiasters - (share.refundPiasters ?? 0)) : 0;
}

/** Splits `total` over `weights` in whole piasters, largest remainders first. */
function apportion(total: number, weights: ReadonlyArray<number>): Array<number> {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) {
    return weights.map(() => 0);
  }
  const raw = weights.map((w) => (total * w) / sum);
  const floors = raw.map(Math.floor);
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .toSorted((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (left <= 0) {
      break;
    }
    floors[i] = (floors[i] ?? 0) + 1;
    left -= 1;
  }
  return floors;
}

export function planDinerRemoval<TItem extends AdjustableItem>(params: {
  readonly shares: ReadonlyArray<AdjustableShare>;
  readonly items: ReadonlyArray<TItem>;
  readonly dinerId: string;
  readonly tipPercent: 0 | 5 | 10;
  readonly tipPiasters: number;
}): DinerRemovalPlan<TItem> {
  const own = params.shares.filter((s) => s.dinerId === params.dinerId && !s.restOfBill);
  if (own.length === 0) {
    return { kind: "not_in_split" };
  }
  // Their share is paid: the dishes are paid for, so they stay on the order.
  if (own.some((s) => s.paid)) {
    return { kind: "share_paid" };
  }

  const isTheirs = (item: TItem) =>
    item.ownerDinerId === params.dinerId && !item.sharedWithTable && !item.complimentary;
  const items = params.items.filter((item) => !isTheirs(item));
  if (!items.some((item) => !item.complimentary)) {
    return { kind: "cancel_order" };
  }
  // A free perk line is never billed, whatever price it carries.
  const menuTotal = items.reduce((sum, item) => sum + (item.complimentary ? 0 : item.lineTotalPiasters), 0);
  // A percentage tip follows the new bill; a typed-in amount stays what the guest chose.
  const breakdown = computeServerCheckBreakdown(
    menuTotal,
    params.tipPercent,
    params.tipPercent === 0 ? params.tipPiasters : undefined,
  );

  // Everyone still in the split owes an equal part of the new bill. Unpaid guests owe
  // exactly that; paid guests who are now short leave a "rest of the bill" share anyone
  // can pay, and paid guests who are now over get the difference back on their card.
  const kept = params.shares.filter((s) => s.dinerId !== params.dinerId && !(s.restOfBill && !s.paid));
  const people = kept.flatMap((s, i) => (s.restOfBill ? [] : [i]));
  const targets = splitEquallyServer(breakdown.totalPiasters, Math.max(1, people.length));
  const targetOf = new Map(people.map((idx, n) => [idx, targets[n] ?? 0]));

  let shares: Array<AdjustableShare> = kept.map((s, i) =>
    s.paid ? s : { ...s, amountPiasters: targetOf.get(i) ?? 0 },
  );
  const owedByUnpaid = shares.reduce((sum, s) => sum + (s.paid ? 0 : s.amountPiasters), 0);
  // 1. Every paid guest gets back what they hold above their new part, even when
  //    someone else is short: nobody quietly covers a tablemate.
  const personBack = shares.map((s, i) =>
    s.paid && !s.restOfBill ? Math.max(0, heldPiasters(s) - (targetOf.get(i) ?? 0)) : 0,
  );
  const held = shares.reduce((sum, s, i) => sum + heldPiasters(s) - (personBack[i] ?? 0), 0);
  const leftover = breakdown.totalPiasters - held - owedByUnpaid;
  // 2. Still over (paid "rest of the bill" shares now cover more than the shortfall):
  //    the extra goes back to those cards. Still short: one new rest-of-bill share.
  const restBack = leftover < 0
    ? apportion(-leftover, shares.map((s) => (s.paid && s.restOfBill ? heldPiasters(s) : 0)))
    : [];
  const refunds: Array<ShareRefund> = [];
  shares = shares.map((s, i) => {
    const amount = (personBack[i] ?? 0) + (restBack[i] ?? 0);
    if (amount > 0) {
      refunds.push({ shareIndex: i, amountPiasters: amount });
      return { ...s, refundPiasters: (s.refundPiasters ?? 0) + amount };
    }
    return s;
  });
  if (leftover > 0) {
    shares.push({
      dinerId: REST_OF_BILL_DINER_ID,
      dinerName: "Rest of the bill",
      amountPiasters: leftover,
      paid: false,
      restOfBill: true,
    });
  }

  return {
    kind: "adjusted",
    items,
    removedCount: params.items.length - items.length,
    breakdown,
    shares,
    refunds,
    fullyPaid: shares.every((s) => s.paid),
  };
}

/** How long a guest has to tap "Keep" before a tablemate's request to take a dish out goes through. */
export const KEEP_WINDOW_MS = 3 * 60 * 1000;

/**
 * What a new request to take dishes out meets, for a bag line and a waiting order alike:
 * nothing (`"fresh"`), a Keep answer that stands (`"just_kept"`), a live ask
 * (`"already_asked"`), or an ask that ran out before its job ran (`"expired"`).
 */
export function evaluateRemovalAsk(
  previous: { readonly deadlineMs: number; readonly keptAtMs?: number } | undefined,
  nowMs: number,
): "fresh" | "already_asked" | "just_kept" | "expired" {
  if (!previous) {
    return "fresh";
  }
  if (previous.keptAtMs !== undefined) {
    return "just_kept";
  }
  return previous.deadlineMs > nowMs ? "already_asked" : "expired";
}

/**
 * Same check on a waiting split order, where one `dishRemoval` slot serves the
 * whole order: a Keep stands for the diner who answered it, without blocking a
 * later ask about a different diner.
 */
export function evaluateOrderRemovalAsk(
  previous:
    | {
        readonly targetDinerId: string;
        readonly deadlineMs: number;
        readonly keptAtMs?: number;
      }
    | undefined,
  targetDinerId: string,
  nowMs: number,
): "fresh" | "already_asked" | "just_kept" | "expired" {
  const ask = evaluateRemovalAsk(previous, nowMs);
  if (ask === "just_kept" && previous?.targetDinerId !== targetDinerId) {
    return "fresh";
  }
  return ask;
}
