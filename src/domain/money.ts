/** Currency helpers, all money in Krave is stored as integer piasters (1 EGP = 100 piasters). */

export function splitEquallyPiasters(
  totalPiasters: number,
  dinerCount: number,
): Array<number> {
  if (!Number.isInteger(totalPiasters) || totalPiasters < 0) {
    throw new RangeError("totalPiasters must be a non-negative integer");
  }
  if (!Number.isInteger(dinerCount) || dinerCount < 1) {
    throw new RangeError("dinerCount must be a positive integer");
  }

  const baseShare = Math.floor(totalPiasters / dinerCount);
  const remainder = totalPiasters % dinerCount;

  return Array.from({ length: dinerCount }, (_, index) =>
    index < remainder ? baseShare + 1 : baseShare,
  );
}

const EGP_WHOLE_FORMATTER = new Intl.NumberFormat("en-EG", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const EGP_DECIMAL_FORMATTER = new Intl.NumberFormat("en-EG", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatEgp(
  piasters: number,
  locale: "en" | "ar" = "en",
): string {
  const safePiasters = Number.isFinite(piasters) ? Math.round(piasters) : 0;
  const egp = safePiasters / 100;
  const formatted = (
    safePiasters % 100 === 0 ? EGP_WHOLE_FORMATTER : EGP_DECIMAL_FORMATTER
  ).format(egp);

  return locale === "ar" ? `${formatted} ج.م` : `${formatted} EGP`;
}

/** Order line price label: "Free" for the complimentary table perk line. */
export function formatOrderLinePrice(
  item: { readonly lineTotalPiasters: number; readonly complimentary?: boolean },
  locale: "en" | "ar" = "en",
): string {
  if (item.complimentary) {
    return locale === "ar" ? "هدية" : "Free";
  }
  return formatEgp(item.lineTotalPiasters, locale);
}

export function amountStillDuePiasters(order: {
  readonly totalPiasters: number;
  readonly splitShares?: ReadonlyArray<{
    readonly paid: boolean;
    readonly amountPiasters: number;
    readonly refundPiasters?: number;
  }>;
}): number {
  const held = (order.splitShares ?? []).reduce(
    (sum, share) => sum + (share.paid ? Math.max(0, share.amountPiasters - (share.refundPiasters ?? 0)) : 0),
    0,
  );
  return Math.max(0, order.totalPiasters - held);
}
