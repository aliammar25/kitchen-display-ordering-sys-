/** Shared TypeScript shapes for data coming back from Convex or local demo storage. */
import type { FloorDinerDoc } from "@/data/api/floor-diner";
import type {
  DishCategoryId,
  DishStation,
  DishTag,
  ModifierOption,
} from "@/data/catalog/menu-catalog";
import type {
  AvatarStyle,
  CartModifierSelection,
  KdsOrderStatus,
  MemberGender,
  MemberRole,
  OrderCancellationCode,
  OrderRefundStatus,
  DishRemovalRequest,
  OrderSplitShare,
  RemovalRequest,
  PaymentMethod,
  ReservationOccasion,
  ReservationStatus,
  SeatingPreference,
  SlotSuggestionItem,
  TableZone,
  TipPercent,
} from "@/domain/contracts";

export type {
  AdminOrdersPayload,
  CashierOrdersPayload,
  CheckoutReturnStatusAuth,
  CheckoutReturnStatusDoc,
  DishReviewDoc,
  DishReviewListDoc,
  DishReviewSummaryDoc,
  FinalizeStripePaymentResult,
  IdentityMismatchBookingDoc,
  IdentityMismatchDetailsDoc,
  IdentityMismatchOtherDoc,
  OrderLookupAuth,
  SessionAuthMutationResult,
  StripeInvoiceResult,
  StripePaymentIntentResult,
  VerifyEmailCodeMutationResult,
} from "@/data/api/endpoint-types";

export interface FloorTableDoc {
  readonly number: string;
  readonly seats: number;
  readonly shape: "round" | "booth";
  readonly zone: TableZone;
  readonly x: number;
  readonly y: number;
  readonly adjacentTo: ReadonlyArray<string>;
  readonly occupied: boolean;
  /** Live session id (staff only); passed back to guard a stale close dialog. */
  readonly activeSessionId?: string;
  readonly reserved?: boolean;
  readonly reservedStatus?: "confirmed" | "seated";
  readonly reservedUntilLabel?: string;
  readonly openedAtMs?: number;
  /** Soft "being cleared" deadline; opening the table never blocks on it. */
  readonly clearingUntilMs?: number;
  readonly clearing?: boolean;
  readonly readyAtMs?: number;
  /** Finish-by (next booking start - 20 min), when a booking follows today. */
  readonly finishByMs?: number;
  readonly bookingStartMs?: number;
  /** The guest whose booking holds or next needs this table (staff floor only). */
  readonly bookingName?: string;
  readonly bookingGuests?: number;
  readonly bookingSpecialRequest?: string;
  /** Too close to the next booking for a walk-in to sit. */
  readonly walkInBlocked?: boolean;
  /** Seats the cashier added for this visit (already counted in `seats`). */
  readonly extraSeats?: number;
  /** A seated party's clock (occupied tables only). */
  readonly visit?: {
    /** When the table frees itself; null while food is cooking. */
    readonly releaseAtMs: number | null;
    readonly releaseMode: "no_order" | "after_meal" | null;
    readonly lastServedAtMs: number | null;
    /** Someone tapped "We've all left": the table frees then unless a tablemate answers. */
    readonly leavingReleaseAtMs: number | null;
  };
  readonly activeDiners: ReadonlyArray<FloorDinerDoc>;
}

export interface ActiveTableSessionDoc {
  readonly session: {
    readonly _id: string;
    readonly tableNumber: string;
    readonly pin: string;
    readonly status: "active" | "closed";
    readonly reservationCode?: string;
    readonly diners: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly avatarId: number;
      readonly avatarStyle?: AvatarStyle;
      readonly avatarImageUrl?: string;
      readonly dietaryNote?: string;
      readonly isYou?: boolean;
      /** Has dishes, orders, a bill share or a payment in progress at this table. */
      readonly seatInUse?: boolean;
    }>;
    readonly openedAtMs: number;
    /** A tablemate said "We've all left": the table frees at releaseAtMs unless someone answers. */
    readonly leavingRequest?: { readonly releaseAtMs: number; readonly byName: string; readonly byYou?: boolean } | null;
    /** Another party's booking for this table starting within 45 minutes, as a Cairo time label. */
    readonly upcomingBookingLabel?: string | null;
    /** Visit release clock; null while a paid order is cooking. */
    readonly releaseAtMs?: number | null;
    readonly releaseMode?: "no_order" | "after_meal" | null;
    readonly extensionAvailable?: boolean;
    /** Next booking's finish-by (start - 20 min), if any. */
    readonly finishByMs?: number | null;
    readonly bookingStartMs?: number | null;
    readonly clearingUntilMs?: number;
  };
  readonly items: ReadonlyArray<{
    readonly _id: string;
    readonly dishId: string;
    readonly dishSlug: string;
    readonly nameEn: string;
    readonly nameAr: string;
    readonly image: string;
    readonly station: DishStation;
    readonly basePiasters: number;
    readonly requiredOption: CartModifierSelection;
    readonly extras: ReadonlyArray<CartModifierSelection>;
    readonly note: string;
    readonly sharedWithTable: boolean;
    readonly quantity: number;
    readonly ownerDinerId: string;
    readonly ownerName: string;
    readonly ownerAvatarId: number;
    readonly removalRequest?: RemovalRequest;
  }>;
}

export interface OrderItemInput {
  readonly cartItemId?: string;
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly modifiersSummaryEn: string;
  readonly modifiersSummaryAr: string;
  readonly requiredOption?: CartModifierSelection;
  readonly extras?: ReadonlyArray<CartModifierSelection>;
  readonly note: string;
  readonly station: DishStation;
  readonly lineTotalPiasters: number;
  readonly ownerName: string;
}

export interface OrderDoc {
  readonly _id: string;
  readonly ticketCode: string;
  readonly sessionId?: string;
  readonly memberId?: string;
  readonly tableNumber: string;
  readonly guestName: string;
  readonly status: KdsOrderStatus;
  readonly allergyAlert?: string;
  readonly subtotalPiasters: number;
  readonly servicePiasters: number;
  readonly vatPiasters: number;
  readonly tipPercent: TipPercent;
  readonly tipPiasters: number;
  readonly totalPiasters: number;
  readonly paymentMethod: PaymentMethod;
  readonly paymentStatus: "unpaid" | "paid";
  readonly paidChannel?: "instapay" | "apple-pay" | "card" | "cashier";
  readonly paidSharePiasters?: number;
  readonly paidAtMs?: number;
  readonly splitShares?: ReadonlyArray<OrderSplitShare>;
  readonly payByMs?: number;
  readonly dishRemoval?: DishRemovalRequest;
  readonly cancelledAtMs?: number;
  readonly cancelledReason?: string;
  readonly cancellationCode?: OrderCancellationCode;
  readonly refundStatus?: OrderRefundStatus;
  readonly refundAmountPiasters?: number;
  readonly refundId?: string;
  readonly refundedPiasters?: number;
  readonly refundedAtMs?: number;
  readonly refundError?: string;
  readonly stripePaymentIntentId?: string;
  readonly doubleCollectionAlert?: boolean;
  readonly doubleCollectionPaymentIntentId?: string;
  readonly doubleCollectionRefundId?: string;
  readonly stripeReceiptUrl?: string;
  readonly stripeInvoiceId?: string;
  readonly stripeInvoiceUrl?: string;
  readonly stripeInvoicePdfUrl?: string;
  readonly createdAtMs: number;
  readonly bumpedAtMs?: number;
  readonly recalledAtMs?: number;
  readonly items: ReadonlyArray<{
    readonly dishId: string;
    readonly nameEn: string;
    readonly nameAr: string;
    readonly quantity: number;
    readonly modifiersSummaryEn: string;
    readonly modifiersSummaryAr: string;
    readonly requiredOption?: CartModifierSelection;
    readonly extras?: ReadonlyArray<CartModifierSelection>;
    readonly note: string;
    readonly station: DishStation;
    readonly lineTotalPiasters: number;
    readonly ownerName: string;
    readonly ownerDinerId?: string;
    readonly sharedWithTable?: boolean;
    readonly checkedOff: boolean;
    readonly complimentary?: boolean;
  }>;
}

export interface MemberDoc {
  readonly id: string;
  readonly name: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email: string;
  readonly phone?: string;
  readonly gender?: MemberGender;
  readonly birthday?: string;
  readonly avatarId: number;
  readonly avatarStyle?: AvatarStyle;
  readonly avatarImageUrl?: string;
  readonly dietaryNote: string;
  readonly favoriteDishIds: ReadonlyArray<string>;
  readonly role: MemberRole;
  readonly joinedAtIso: string;
}

export interface ReservationDoc {
  readonly _id: string;
  readonly code: string;
  readonly name: string;
  readonly phone: string;
  readonly email?: string;
  readonly date: string;
  readonly time: string;
  readonly guests: number;
  readonly status?: ReservationStatus;
  readonly assignedTableNumbers?: ReadonlyArray<string>;
  readonly assignedZone?: TableZone;
  readonly seatingZone?: SeatingPreference;
  readonly occasion?: ReservationOccasion;
  readonly specialRequest?: string;
  readonly startMs?: number;
  readonly endMs?: number;
  readonly graceExpiresAtMs?: number;
  readonly seatingDurationMinutes?: number;
  readonly manageToken?: string;
  readonly createdAtMs: number;
}

export interface MenuItemDoc {
  readonly _id: string;
  readonly id: string;
  readonly slug: string;
  readonly category: DishCategoryId;
  readonly station: DishStation;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly descEn: string;
  readonly descAr: string;
  readonly pricePiasters: number;
  readonly kcal: number;
  readonly specEn: string;
  readonly specAr: string;
  readonly image: string;
  readonly imageUrl: string;
  readonly imageStorageId?: string;
  readonly tags: ReadonlyArray<DishTag>;
  readonly allergensEn: ReadonlyArray<string>;
  readonly allergensAr: ReadonlyArray<string>;
  readonly requiredLabelEn: string;
  readonly requiredLabelAr: string;
  readonly requiredOptions: ReadonlyArray<ModifierOption>;
  readonly extras: ReadonlyArray<ModifierOption>;
  readonly soldOut: boolean;
  readonly isArchived: boolean;
  readonly sortOrder: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface StaffMemberSummary {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: MemberRole;
  readonly isOwner?: boolean;
  /** Server-issued crew-pass code; never computed on the client. */
  readonly passCode?: string;
  readonly disabled: boolean;
  readonly invitePendingClaim?: boolean;
  readonly invitedRole?: MemberRole;
  readonly invitedAtMs?: number;
  readonly avatarId: number;
  readonly avatarStyle: AvatarStyle;
  readonly avatarImageUrl?: string;
  readonly joinedAtMs: number;
  readonly roleUpdatedAtMs?: number;
}

export interface AuditLogEntry {
  readonly id: string;
  readonly actorName: string;
  readonly actorRole: MemberRole;
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly summary: string;
  readonly createdAtMs: number;
}

export interface StaffTableAlertDoc {
  readonly tableNumber: string;
  readonly severity: "amber" | "red";
  readonly kind: "should_finish" | "ask_to_finish";
  readonly reservationId: string;
  readonly bookingStartMs: number;
  readonly finishByMs: number;
  readonly bookingStartLabel: string;
  readonly bookingName: string;
  readonly bookingGuests: number;
  readonly bookingSpecialRequest?: string;
  readonly bookingPhone: string;
}

export interface ClearingTableDoc {
  readonly tableNumber: string;
  readonly readyAtMs: number;
}

export type ExtendTableVisitResult =
  | { readonly ok: true; readonly releaseAtMs: number; readonly extensionUsedAtMs: number }
  | {
      readonly ok: false;
      readonly reason:
        | "session_closed"
        | "not_seated"
        | "order_open"
        | "not_after_meal"
        | "extension_used"
        | "past_finish_by";
    };

export interface StaffReservationDoc {
  readonly _id: string;
  readonly code: string;
  readonly name: string;
  readonly phone: string;
  readonly email?: string;
  readonly date: string;
  readonly time: string;
  readonly guests: number;
  readonly status: ReservationStatus;
  readonly assignedTableNumbers?: ReadonlyArray<string>;
  readonly assignedZone?: TableZone;
  readonly seatingZone?: SeatingPreference;
  readonly occasion?: ReservationOccasion;
  readonly specialRequest?: string;
  readonly startMs?: number;
  readonly endMs?: number;
  readonly graceExpiresAtMs?: number;
  readonly seatingDurationMinutes?: number;
  readonly identityMismatchFlag?: boolean;
  readonly priorNoShowCount?: number;
  readonly repeatedNoShowFlag?: boolean;
  readonly createdAtMs: number;
  readonly updatedAtMs?: number;
}

export type UpdateReservationStatusResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly errorCode?: string;
      readonly errorEn?: string;
      readonly errorAr?: string;
    };

export interface SlotAvailabilityDoc {
  readonly available: boolean;
  readonly durationMinutes: number;
  readonly assignedZone?: TableZone;
  readonly matchedPreference?: boolean;
  readonly tableCount?: number;
  readonly suggestions: ReadonlyArray<SlotSuggestionItem>;
}

export interface ManageReservationDoc {
  readonly code: string;
  readonly name: string;
  readonly phone: string;
  readonly email?: string;
  readonly date: string;
  readonly time: string;
  readonly guests: number;
  readonly status: ReservationStatus;
  readonly assignedTableNumbers: ReadonlyArray<string>;
  readonly assignedZone: TableZone;
  readonly seatingZone: SeatingPreference;
  readonly occasion: ReservationOccasion;
  readonly specialRequest: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly graceExpiresAtMs: number;
  readonly seatingDurationMinutes: number;
  readonly canEdit: boolean;
  readonly canCancel: boolean;
  readonly createdAtMs: number;
  readonly updatedAtMs?: number;
}

export type CreateReservationMutationResult =
  | {
      readonly ok: true;
      readonly code: string;
      readonly manageToken: string;
      readonly assignedTableNumbers: ReadonlyArray<string>;
      readonly assignedZone: TableZone;
      readonly matchedPreference: boolean;
      readonly startMs: number;
      readonly endMs: number;
      readonly graceExpiresAtMs: number;
      readonly seatingDurationMinutes: number;
      readonly occasion: ReservationOccasion;
      readonly seatingZone: SeatingPreference;
      readonly specialRequest: string;
      readonly createdAtMs: number;
    }
  | {
      readonly ok: false;
      readonly errorCode?: string;
      readonly existingCode?: string;
      readonly pausedUntilMs?: number;
      readonly suggestions?: ReadonlyArray<SlotSuggestionItem>;
      readonly errorEn: string;
      readonly errorAr: string;
    };

export type UpdateReservationByTokenResult =
  | {
      readonly ok: true;
      readonly code: string;
      readonly date: string;
      readonly time: string;
      readonly guests: number;
      readonly assignedTableNumbers: ReadonlyArray<string>;
      readonly assignedZone: TableZone;
      readonly matchedPreference: boolean;
      readonly seatingDurationMinutes: number;
      readonly graceExpiresAtMs: number;
    }
  | {
      readonly ok: false;
      readonly errorCode?: string;
      readonly existingCode?: string;
      readonly suggestions?: ReadonlyArray<SlotSuggestionItem>;
      readonly errorEn: string;
      readonly errorAr: string;
    };

export type CancelReservationByTokenResult =
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly errorEn: string; readonly errorAr: string };

export type DishMutationPayload = {
  readonly slug: string;
  readonly category: DishCategoryId;
  readonly station: DishStation;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly descEn: string;
  readonly descAr: string;
  readonly pricePiasters: number;
  readonly kcal: number;
  readonly specEn: string;
  readonly specAr: string;
  readonly imageUrl: string;
  readonly imageStorageId?: string;
  readonly tags: ReadonlyArray<DishTag>;
  readonly allergensEn: ReadonlyArray<string>;
  readonly allergensAr: ReadonlyArray<string>;
  readonly requiredLabelEn: string;
  readonly requiredLabelAr: string;
  readonly requiredOptions: ReadonlyArray<ModifierOption>;
  readonly extras: ReadonlyArray<ModifierOption>;
  readonly soldOut?: boolean;
  readonly sortOrder?: number;
};
