/** Builds the retry signature that keys an order attempt's idempotency key. */

export interface OrderAttemptItem {
  readonly dishId: string;
  readonly quantity: number;
  readonly lineTotalPiasters: number;
  readonly note: string;
  readonly requiredOption: { readonly id: string };
  readonly extras: ReadonlyArray<{ readonly id: string }>;
}

export interface OrderAttemptInputs {
  readonly tableNumber: string;
  readonly sessionId: string;
  readonly paymentMethod: string;
  readonly channel: string;
  readonly tipPercent: number;
  readonly tipPiasters: number;
  readonly items: ReadonlyArray<OrderAttemptItem>;
  /** Bag line ids: the same dish added again after a sent order is a new line, so a new order. */
  readonly lineIds?: ReadonlyArray<string>;
}

export function buildOrderAttemptSignature(inputs: OrderAttemptInputs): string {
  return JSON.stringify({
    table: inputs.tableNumber,
    sessionId: inputs.sessionId,
    paymentMethod: inputs.paymentMethod,
    channel: inputs.channel,
    tipPercent: inputs.tipPercent,
    tipPiasters: inputs.tipPiasters,
    lineIds: inputs.lineIds ?? [],
    items: inputs.items.map((item) => [
      item.dishId,
      item.requiredOption.id,
      item.extras.map((extra) => extra.id).toSorted().join(","),
      item.quantity,
      item.lineTotalPiasters,
      item.note,
    ]),
  });
}
