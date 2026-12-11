/**
 * What a captured "pay the rest" card payment (flow cashier_hold_upgrade) settles
 * on its order, read from the PaymentIntent the same way whoever sees it first:
 * the succeeded webhook or the reconcile that runs when the webhook is late.
 */
interface IntentLike {
  readonly id: string;
  readonly amount?: number;
  readonly amount_received?: number;
  readonly metadata?: Record<string, string | undefined> | null;
}

export function orderPaidArgsFromIntent(pi: IntentLike, ticketCode: string) {
  const rawTip = Number(pi.metadata?.tipPercent ?? 0);
  const tipPercent: 0 | 5 | 10 = rawTip === 10 ? 10 : rawTip === 5 ? 5 : 0;
  const rawTipPiasters = pi.metadata?.tipPiasters?.trim();
  const parsedTipPiasters =
    rawTipPiasters !== undefined && rawTipPiasters !== "" ? Number(rawTipPiasters) : undefined;
  const tipPiasters =
    parsedTipPiasters !== undefined && Number.isFinite(parsedTipPiasters) && parsedTipPiasters >= 0
      ? Math.round(parsedTipPiasters)
      : undefined;
  const rawSplitIds = pi.metadata?.splitShareDinerIds?.trim();
  const splitShareDinerIds = rawSplitIds
    ? rawSplitIds.split(",").map((id) => id.trim()).filter(Boolean)
    : undefined;
  return {
    ticketCode,
    stripePaymentIntentId: pi.id,
    tipPercent,
    tipPiasters,
    paidSharePiasters: pi.amount_received ?? pi.amount ?? 0,
    splitShareDinerIds,
    payerName: pi.metadata?.payerName?.trim() || undefined,
  };
}
