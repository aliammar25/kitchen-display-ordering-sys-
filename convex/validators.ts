/**
 * Single source of truth for Convex runtime validators (`v.union(...)`, `v.object(...)`).
 *
 * Convex validates every argument coming from the browser against these schemas at runtime,
 * preventing malformed payloads from reaching the database. Shared between `convex/schema.ts`
 * and endpoint files (`orders.ts`, `reservations.ts`, `tables.ts`, `menuItems.ts`).
 */
import { v } from "convex/values";

export const memberRoleValidator = v.union(
  v.literal("customer"),
  v.literal("kitchen"),
  v.literal("floor"),
  v.literal("cashier"),
  v.literal("admin"),
);

export const dishTagValidator = v.union(
  v.literal("signature"),
  v.literal("spicy"),
  v.literal("charcoal"),
  v.literal("vegetarian"),
  v.literal("keto"),
  v.literal("high-protein"),
  v.literal("gluten-free"),
  v.literal("sharing"),
);

export const dishStationValidator = v.union(
  v.literal("cast-iron"),
  v.literal("stone-oven"),
  v.literal("oak-charcoal"),
  v.literal("bar"),
);

export const dishCategoryValidator = v.union(
  v.literal("smash-burgers"),
  v.literal("stone-deck-pizza"),
  v.literal("charcoal-grill-bowls"),
  v.literal("sides-sharing"),
  v.literal("drinks-hot-pies"),
  v.literal("hot-drinks"),
  v.literal("desserts"),
);

export const modifierOptionValidator = v.object({
  id: v.string(),
  labelEn: v.string(),
  labelAr: v.string(),
  deltaPiasters: v.number(),
});

export const paymentChannelValidator = v.union(
  v.literal("instapay"),
  v.literal("apple-pay"),
  v.literal("card"),
  v.literal("cashier"),
);

export const paymentMethodValidator = v.union(
  v.literal("split"),
  v.literal("full"),
  v.literal("mine"),
);

export const orderStatusValidator = v.union(
  v.literal("new"),
  v.literal("firing"),
  v.literal("ready"),
  v.literal("served"),
  v.literal("cancelled"),
);

export const orderRefundStatusValidator = v.union(
  v.literal("none"),
  v.literal("pending"),
  v.literal("succeeded"),
  v.literal("failed"),
  v.literal("manual_cashier"),
);

export const orderCancellationCodeValidator = v.union(
  v.literal("kitchen_timeout"),
  v.literal("service_close"),
  v.literal("unpaid_timeout"),
  v.literal("table_closed"),
  v.literal("staff_void"),
  v.literal("guest_cancelled"),
  v.literal("sold_out"),
);

export const tipPercentValidator = v.union(
  v.literal(0),
  v.literal(5),
  v.literal(10),
);

export const orderItemInputValidator = v.object({
  cartItemId: v.optional(v.string()),
  dishId: v.string(),
  nameEn: v.string(),
  nameAr: v.string(),
  quantity: v.number(),
  modifiersSummaryEn: v.string(),
  modifiersSummaryAr: v.string(),
  requiredOption: v.optional(modifierOptionValidator),
  extras: v.optional(v.array(modifierOptionValidator)),
  note: v.string(),
  station: dishStationValidator,
  lineTotalPiasters: v.number(),
  ownerName: v.string(),
});

export const orderLineValidator = v.object({
  dishId: v.string(),
  nameEn: v.string(),
  nameAr: v.string(),
  quantity: v.number(),
  modifiersSummaryEn: v.string(),
  modifiersSummaryAr: v.string(),
  requiredOption: v.optional(modifierOptionValidator),
  extras: v.optional(v.array(modifierOptionValidator)),
  note: v.string(),
  station: dishStationValidator,
  lineTotalPiasters: v.number(),
  ownerName: v.string(),
  checkedOff: v.boolean(),
  complimentary: v.optional(v.boolean()),
  ownerDinerId: v.optional(v.string()),
  sharedWithTable: v.optional(v.boolean()),
});

export const splitShareHoldStatusValidator = v.union(
  v.literal("held"),
  v.literal("capturing"),
  v.literal("captured"),
  v.literal("released"),
);

export const orderCaptureStateValidator = v.union(
  v.literal("capturing"),
  v.literal("captured"),
);

export const pendingCheckoutStatusValidator = v.union(
  v.literal("pending"),
  v.literal("authorized"),
  v.literal("capturing"),
  v.literal("fulfilled"),
  v.literal("hold_released"),
  v.literal("failed"),
  v.literal("canceled"),
  v.literal("needs_refund"),
  v.literal("refunded"),
);

export const cartCheckoutClaimValidator = v.object({
  pendingCheckoutId: v.id("pendingCheckouts"),
  dinerId: v.string(),
  expiresAtMs: v.number(),
});

export const splitShareValidator = v.object({
  dinerId: v.string(),
  dinerName: v.string(),
  amountPiasters: v.number(),
  paid: v.boolean(),
  paidByName: v.optional(v.string()),
  paidChannel: v.optional(paymentChannelValidator),
  paidAtMs: v.optional(v.number()),
  stripePaymentIntentId: v.optional(v.string()),
  // Manual-capture hold lifecycle on split shares (legacy captured shares omit this).
  holdStatus: v.optional(splitShareHoldStatusValidator),
  authorizedPiasters: v.optional(v.number()),
  captureAmountPiasters: v.optional(v.number()),
  // Reduced/refunded after a guest's dishes came out of the split.
  refundPiasters: v.optional(v.number()),
  // The "rest of the bill" share anyone at the table may pay.
  restOfBill: v.optional(v.boolean()),
});

export const removalRequestValidator = v.object({
  requestedByDinerId: v.string(),
  requestedByName: v.string(),
  requestedAtMs: v.number(),
  deadlineMs: v.number(),
  // Set when the owner tapped "Keep": nobody can ask again for a while.
  keptAtMs: v.optional(v.number()),
});

export const dishRemovalValidator = v.object({
  targetDinerId: v.string(),
  targetName: v.string(),
  ...removalRequestValidator.fields,
});

export const splitShareSnapshotValidator = v.object({
  dinerId: v.string(),
  dinerName: v.string(),
  amountPiasters: v.number(),
});

export const tableZoneValidator = v.union(
  v.literal("indoor"),
  v.literal("patio"),
  v.literal("chef-counter"),
  v.literal("private"),
);

export const seatingPreferenceValidator = v.union(
  v.literal("any"),
  v.literal("indoor"),
  v.literal("patio"),
  v.literal("chef-counter"),
  v.literal("private"),
);

export const reservationOccasionValidator = v.union(
  v.literal("none"),
  v.literal("birthday"),
  v.literal("anniversary"),
  v.literal("family"),
  v.literal("business"),
  v.literal("date"),
);

export const reservationStatusValidator = v.union(
  v.literal("confirmed"),
  v.literal("seated"),
  v.literal("completed"),
  v.literal("cancelled"),
  v.literal("no_show"),
);
