/**
 * Convex database schema — defines every table, field type, and index.
 *
 * How the core tables fit together:
 * - Floor & co-dining: `tables` -> `tableSessions` (4-digit PIN + active diners) -> `cartItems` (live shared table cart).
 * - Kitchen & billing: `orders` (kitchen tickets + payment/split state) -> `pendingCheckouts` & `stripeEvents` (idempotent Stripe card capture).
 * - Bookings & menu: `reservations` & `waitlist` (Turnstile-protected public forms), `menuItems` (live catalog & stock), `dishReviews`.
 * - Accounts & security: `members` (roles: customer/kitchen/floor/cashier/admin), `authSessions` (session-token hashes; legacy plaintext rows expire), `authChallenges` (6-digit email OTPs), `authRateLimits`, `auditLogs`.
 */
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  cartCheckoutClaimValidator,
  dishCategoryValidator,
  dishStationValidator,
  dishTagValidator,
  memberRoleValidator,
  modifierOptionValidator,
  orderCancellationCodeValidator,
  orderCaptureStateValidator,
  orderItemInputValidator,
  orderLineValidator,
  orderRefundStatusValidator,
  orderStatusValidator,
  paymentChannelValidator,
  paymentMethodValidator,
  pendingCheckoutStatusValidator,
  dishRemovalValidator,
  removalRequestValidator,
  reservationOccasionValidator,
  reservationStatusValidator,
  seatingPreferenceValidator,
  splitShareSnapshotValidator,
  splitShareValidator,
  tableZoneValidator,
  tipPercentValidator,
} from "./validators";

export default defineSchema({
  tables: defineTable({
    number: v.string(),
    seats: v.number(),
    shape: v.union(v.literal("round"), v.literal("booth")),
    zone: v.optional(tableZoneValidator),
    x: v.optional(v.number()),
    y: v.optional(v.number()),
    adjacentTo: v.optional(v.array(v.string())),
    activeSessionId: v.optional(v.id("tableSessions")),
    clearingUntilMs: v.optional(v.number()),
    movedSessionId: v.optional(v.id("tableSessions")), // party staff moved away: phones follow
  }).index("by_number", ["number"]),

  tableSessions: defineTable({
    tableNumber: v.string(),
    pin: v.string(),
    status: v.union(v.literal("active"), v.literal("closed")),
    reservationId: v.optional(v.id("reservations")),
    reservationCode: v.optional(v.string()),
    diners: v.array(
      v.object({
        id: v.string(),
        dinerToken: v.optional(v.string()),
        name: v.string(),
        avatarId: v.number(),
        avatarStyle: v.optional(
          v.union(v.literal("face"), v.literal("initials")),
        ),
        avatarImageUrl: v.optional(v.string()),
        memberId: v.optional(v.id("members")),
        dietaryNote: v.optional(v.string()),
        /** When this seat was taken (or took a new identity): it owns orders placed after. */
        joinedAtMs: v.optional(v.number()),
      }),
    ),
    pinFailures: v.optional(
      v.array(
        v.object({
          dinerId: v.string(),
          count: v.number(),
          lockoutTier: v.optional(v.number()),
          lockedUntilMs: v.optional(v.number()),
        }),
      ),
    ),
    globalPinFailCount: v.optional(v.number()),
    globalPinFailWindowStartMs: v.optional(v.number()),
    globalPinLockedUntilMs: v.optional(v.number()),
    openedAtMs: v.number(),
    /** Legacy: no longer written or read; kept so older rows still validate. */
    lastActivityAtMs: v.optional(v.number()),
    // "We've all left": when it was said and by whom; cleared by any activity.
    leavingRequestedAtMs: v.optional(v.number()),
    staffHoldUntilMs: v.optional(v.number()), // floor staff kept it for a party yet to order
    leavingRequestedByName: v.optional(v.string()),
    leavingRequestedByDinerId: v.optional(v.string()),
    closedAtMs: v.optional(v.number()),
    /** Seats the cashier added for this visit on top of the table's own seats. */
    extraSeats: v.optional(v.number()),
    /** Legacy single extension (before guests could ask twice); read via sessionExtensions. */
    extensionUsedAtMs: v.optional(v.number()),
    /** When each "+15 minutes" was asked this visit (at most MAX_EXTENSIONS). */
    extensionsUsedAtMs: v.optional(v.array(v.number())),
  })
    .index("by_table_and_status", ["tableNumber", "status"])
    .index("by_status", ["status"])
    .index("by_reservation", ["reservationId"]),

  cartItems: defineTable({
    sessionId: v.id("tableSessions"),
    dishId: v.string(),
    dishSlug: v.string(),
    nameEn: v.string(),
    nameAr: v.string(),
    image: v.string(),
    station: dishStationValidator,
    basePiasters: v.number(),
    requiredOption: modifierOptionValidator,
    extras: v.array(modifierOptionValidator),
    note: v.string(),
    sharedWithTable: v.boolean(),
    quantity: v.number(),
    ownerDinerId: v.string(),
    ownerName: v.string(),
    ownerAvatarId: v.number(),
    updatedAtMs: v.number(),
    // A tablemate asked to take this line out; the owner has until deadlineMs to keep it.
    removalRequest: v.optional(removalRequestValidator),
    // Active checkout claim so another tablemate cannot double-pay these dishes.
    checkoutClaim: v.optional(cartCheckoutClaimValidator),
  })
    .index("by_session", ["sessionId"])
    .index("by_session_and_owner", ["sessionId", "ownerDinerId"]),

  orders: defineTable({
    ticketCode: v.string(),
    idempotencyKey: v.optional(v.string()),
    trackingToken: v.optional(v.string()),
    sessionId: v.optional(v.id("tableSessions")),
    memberId: v.optional(v.id("members")),
    dinerId: v.optional(v.string()),
    // "Pay mine" order placed for another guest at the table.
    targetDinerId: v.optional(v.string()),
    tableNumber: v.string(),
    guestName: v.string(),
    status: orderStatusValidator,
    allergyAlert: v.optional(v.string()),
    subtotalPiasters: v.number(),
    servicePiasters: v.number(),
    vatPiasters: v.number(),
    tipPercent: tipPercentValidator,
    tipPiasters: v.number(),
    totalPiasters: v.number(),
    paymentMethod: paymentMethodValidator,
    paymentStatus: v.union(v.literal("unpaid"), v.literal("paid")),
    paidChannel: v.optional(paymentChannelValidator),
    paidSharePiasters: v.optional(v.number()),
    paidAtMs: v.optional(v.number()),
    splitShares: v.optional(v.array(splitShareValidator)),
    stripePaymentIntentId: v.optional(v.string()),
    pendingStripePaymentIntentId: v.optional(v.string()),
    processedStripePaymentIntentIds: v.optional(v.array(v.string())),
    captureState: v.optional(orderCaptureStateValidator),
    captureStartedAtMs: v.optional(v.number()),
    capturingPaymentIntentId: v.optional(v.string()),
    pendingTipPercent: v.optional(tipPercentValidator),
    pendingTipPiasters: v.optional(v.number()),
    doubleCollectionAlert: v.optional(v.boolean()),
    doubleCollectionPaymentIntentId: v.optional(v.string()),
    doubleCollectionRefundId: v.optional(v.string()),
    stripeReceiptUrl: v.optional(v.string()),
    stripeInvoiceId: v.optional(v.string()),
    stripeInvoiceUrl: v.optional(v.string()),
    stripeInvoicePdfUrl: v.optional(v.string()),
    items: v.array(orderLineValidator),
    createdAtMs: v.number(),
    bumpedAtMs: v.optional(v.number()),
    // Set when a plate is recalled off the pass and put back on the line.
    // The rail keys a recalled ticket by this moment, so it is treated as
    // new work again instead of jumping back to its old queue position.
    recalledAtMs: v.optional(v.number()),
    // An unpaid order is cancelled at this time (split shares or pay at the counter).
    payByMs: v.optional(v.number()),
    // A tablemate asked to take this guest's dishes out of the split.
    dishRemoval: v.optional(dishRemovalValidator),
    cancelledAtMs: v.optional(v.number()),
    cancelledReason: v.optional(v.string()),
    cancellationCode: v.optional(orderCancellationCodeValidator),
    refundStatus: v.optional(orderRefundStatusValidator),
    refundId: v.optional(v.string()),
    refundIds: v.optional(v.array(v.string())),
    expectedRefundCount: v.optional(v.number()),
    refundedPiasters: v.optional(v.number()),
    refundedAtMs: v.optional(v.number()),
    refundError: v.optional(v.string()),
    cancellationEmailSentAtMs: v.optional(v.number()),
    cashierConfirmedByMemberId: v.optional(v.id("members")),
    cashierConfirmedByName: v.optional(v.string()),
    cancelledByMemberId: v.optional(v.id("members")),
  })
    .index("by_payment_and_status", ["paymentStatus", "status"])
    .index("by_payment_status_bumped_at", [
      "paymentStatus",
      "status",
      "bumpedAtMs",
      "createdAtMs",
    ])
    .index("by_paid_at", ["paymentStatus", "paidAtMs"])
    .index("by_session", ["sessionId"])
    .index("by_table_and_status", ["tableNumber", "status"])
    .index("by_member", ["memberId"])
    .index("by_ticket_code", ["ticketCode"])
    .index("by_idempotency_key", ["idempotencyKey"])
    .index("by_stripe_payment_intent", ["stripePaymentIntentId"]),

  menuItems: defineTable({
    dishId: v.string(),
    slug: v.string(),
    category: dishCategoryValidator,
    station: dishStationValidator,
    nameEn: v.string(),
    nameAr: v.string(),
    descEn: v.string(),
    descAr: v.string(),
    pricePiasters: v.number(),
    kcal: v.number(),
    specEn: v.string(),
    specAr: v.string(),
    imageUrl: v.string(),
    imageStorageId: v.optional(v.id("_storage")),
    tags: v.array(dishTagValidator),
    allergensEn: v.array(v.string()),
    allergensAr: v.array(v.string()),
    requiredLabelEn: v.string(),
    requiredLabelAr: v.string(),
    requiredOptions: v.array(modifierOptionValidator),
    extras: v.array(modifierOptionValidator),
    soldOut: v.boolean(),
    isArchived: v.boolean(),
    sortOrder: v.number(),
    ratingSum: v.optional(v.number()),
    ratingCount: v.optional(v.number()),
    featuredReviewId: v.optional(v.id("dishReviews")),
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
    updatedByMemberId: v.optional(v.id("members")),
  })
    .index("by_dish_id", ["dishId"])
    .index("by_slug", ["slug"])
    .index("by_category_and_sort", ["category", "sortOrder"])
    .index("by_archived_and_sort", ["isArchived", "sortOrder"]),

  // Singleton: the complimentary table perk an admin configures in Menu Manager.
  tablePerkSettings: defineTable({
    enabled: v.boolean(),
    dishId: v.string(),
    thresholdPiasters: v.number(),
    /** Most free dishes one table visit can earn (one per threshold reached). */
    maxPerTable: v.optional(v.number()),
    updatedAtMs: v.number(),
    updatedByMemberId: v.optional(v.id("members")),
  }),

  auditLogs: defineTable({
    actorMemberId: v.optional(v.id("members")),
    actorName: v.string(),
    actorRole: memberRoleValidator,
    action: v.string(),
    targetType: v.string(),
    targetId: v.string(),
    summary: v.string(),
    createdAtMs: v.number(),
  }).index("by_created", ["createdAtMs"]),

  // Deprecated: retained for production migration safety; dish availability lives exclusively on menuItems.soldOut.
  menuStock: defineTable({
    dishId: v.string(),
    category: dishCategoryValidator,
    soldOut: v.boolean(),
    updatedAtMs: v.number(),
  }).index("by_dish", ["dishId"]),

  members: defineTable({
    email: v.string(),
    name: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    phone: v.optional(v.string()),
    gender: v.optional(
      v.union(
        v.literal("male"),
        v.literal("female"),
        v.literal("prefer-not-to-say"),
      ),
    ),
    birthday: v.optional(v.string()),
    authProvider: v.optional(v.union(v.literal("google"), v.literal("email"))),
    googleSub: v.optional(v.string()),
    avatarId: v.number(),
    avatarStyle: v.optional(v.union(v.literal("face"), v.literal("initials"))),
    avatarImageUrl: v.optional(v.string()),
    dietaryNote: v.string(),
    favoriteDishIds: v.array(v.string()),
    role: v.optional(memberRoleValidator),
    disabled: v.optional(v.boolean()),
    deletedAtMs: v.optional(v.number()),
    roleUpdatedAtMs: v.optional(v.number()),
    roleUpdatedByMemberId: v.optional(v.id("members")),
    invitedByMemberId: v.optional(v.id("members")),
    invitePendingClaim: v.optional(v.boolean()),
    invitedRole: v.optional(memberRoleValidator),
    invitedAtMs: v.optional(v.number()),
    noShowCount: v.optional(v.number()),
    lastNoShowAtMs: v.optional(v.number()),
    joinedAtMs: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_role", ["role"]),

  authChallenges: defineTable({
    email: v.string(),
    codeHash: v.string(),
    codeSalt: v.string(),
    magicToken: v.string(),
    name: v.optional(v.string()),
    attempts: v.number(),
    createdAtMs: v.number(),
    expiresAtMs: v.number(),
    consumedAtMs: v.optional(v.number()),
    consumedVia: v.optional(
      v.union(
        v.literal("magic_link"),
        v.literal("otp_code"),
        v.literal("superseded"),
      ),
    ),
  })
    .index("by_email", ["email"])
    .index("by_magic_token", ["magicToken"]),

  authSessions: defineTable({
    token: v.string(),
    memberId: v.id("members"),
    createdAtMs: v.number(),
    expiresAtMs: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_member", ["memberId"]),

  authRateLimits: defineTable({
    key: v.string(),
    count: v.number(),
    windowStartMs: v.number(),
    lockedUntilMs: v.optional(v.number()),
    updatedAtMs: v.number(),
  }).index("by_key", ["key"]),

  reservations: defineTable({
    code: v.string(),
    memberId: v.optional(v.id("members")),
    name: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    date: v.string(),
    time: v.string(),
    guests: v.number(),
    assignedTableNumbers: v.optional(v.array(v.string())),
    assignedZone: v.optional(tableZoneValidator),
    startMs: v.optional(v.number()),
    endMs: v.optional(v.number()),
    graceExpiresAtMs: v.optional(v.number()),
    seatingDurationMinutes: v.optional(v.number()),
    manageToken: v.optional(v.string()),
    occasion: v.optional(reservationOccasionValidator),
    seatingZone: v.optional(seatingPreferenceValidator),
    specialRequest: v.optional(v.string()),
    identityMismatchFlag: v.optional(v.boolean()),
    priorNoShowCount: v.optional(v.number()),
    repeatedNoShowFlag: v.optional(v.boolean()),
    // Lapsed while someone sat at the booked table: no strike, and no booking pause.
    noShowExcused: v.optional(v.boolean()),
    locale: v.optional(v.union(v.literal("en"), v.literal("ar"))),
    releaseJobId: v.optional(v.id("_scheduled_functions")),
    reminderJobId: v.optional(v.id("_scheduled_functions")),
    status: reservationStatusValidator,
    updatedByMemberId: v.optional(v.id("members")),
    updatedAtMs: v.optional(v.number()),
    createdAtMs: v.number(),
  })
    .index("by_date_and_time", ["date", "time"])
    .index("by_date", ["date"])
    .index("by_status_and_date", ["status", "date"])
    .index("by_status_and_start", ["status", "startMs"])
    .index("by_member", ["memberId"])
    .index("by_phone", ["phone"])
    .index("by_email", ["email"])
    .index("by_manage_token", ["manageToken"])
    .index("by_code", ["code"]),

  waitlist: defineTable({
    email: v.string(),
    createdAtMs: v.number(),
  }).index("by_email", ["email"]),

  dishReviews: defineTable({
    dishId: v.string(),
    authorName: v.string(),
    authorNameAr: v.optional(v.string()),
    authorAvatarId: v.number(),
    authorAvatarStyle: v.optional(
      v.union(v.literal("face"), v.literal("initials")),
    ),
    authorAvatarImageUrl: v.optional(v.string()),
    authorMemberId: v.optional(v.id("members")),
    authorDinerId: v.optional(v.string()),
    rating: v.number(),
    comment: v.string(),
    commentAr: v.optional(v.string()),
    verifiedOrder: v.boolean(),
    createdAtMs: v.number(),
    updatedAtMs: v.optional(v.number()),
  })
    .index("by_dish", ["dishId", "createdAtMs"])
    .index("by_created", ["createdAtMs"])
    .index("by_author_member", ["authorMemberId"])
    .index("by_author_and_dish", ["authorMemberId", "dishId"]),

  consumedStripeIntents: defineTable({
    paymentIntentId: v.string(),
    ticketCode: v.string(),
    flow: v.string(),
    amountPiasters: v.number(),
    consumedAtMs: v.number(),
  }).index("by_payment_intent", ["paymentIntentId"]),

  pendingCheckouts: defineTable({
    stripePaymentIntentId: v.string(),
    clientSecretHash: v.optional(v.string()),
    status: pendingCheckoutStatusValidator,
    tableNumber: v.string(),
    sessionId: v.optional(v.id("tableSessions")),
    memberId: v.optional(v.id("members")),
    dinerId: v.optional(v.string()),
    targetDinerId: v.optional(v.string()),
    guestName: v.string(),
    allergyAlert: v.optional(v.string()),
    paymentMethod: paymentMethodValidator,
    tipPercent: tipPercentValidator,
    subtotalPiasters: v.optional(v.number()),
    servicePiasters: v.optional(v.number()),
    vatPiasters: v.optional(v.number()),
    tipPiasters: v.number(),
    expectedChargePiasters: v.number(),
    totalPiasters: v.number(),
    splitDinerIds: v.optional(v.array(v.string())),
    splitSharesSnapshot: v.optional(v.array(splitShareSnapshotValidator)),
    claimedCartItemIds: v.optional(v.array(v.id("cartItems"))),
    items: v.array(orderItemInputValidator),
    ticketCode: v.optional(v.string()),
    trackingToken: v.optional(v.string()),
    orderId: v.optional(v.id("orders")),
    stripeReceiptUrl: v.optional(v.string()),
    failureReason: v.optional(v.string()),
    refundId: v.optional(v.string()),
    refundStatus: v.optional(v.string()),
    authorizedAtMs: v.optional(v.number()),
    authorizedAmountPiasters: v.optional(v.number()),
    captureStartedAtMs: v.optional(v.number()),
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_payment_intent", ["stripePaymentIntentId"])
    .index("by_status", ["status", "updatedAtMs"])
    .index("by_session_and_status", ["sessionId", "status"]),

  stripeEvents: defineTable({
    stripeEventId: v.optional(v.string()),
    eventType: v.string(),
    paymentIntentId: v.optional(v.string()),
    flow: v.optional(v.string()),
    ticketCode: v.optional(v.string()),
    outcome: v.string(),
    errorDetail: v.optional(v.string()),
    createdAtMs: v.number(),
  })
    .index("by_created", ["createdAtMs"])
    .index("by_payment_intent", ["paymentIntentId"]),
});
