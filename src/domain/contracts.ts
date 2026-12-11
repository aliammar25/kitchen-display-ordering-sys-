/** Shared frontend domain types (orders, split checks, tables, reservations, members) plus pure Egypt VAT & order-filtering helpers. */
import type { DishStation } from "@/data/catalog/menu-catalog";
import type {
  ReservationOccasion,
  ReservationStatus,
  SeatingPreference,
  TableZone,
} from "@/domain/reservation-engine";

export type {
  ReservationOccasion,
  ReservationStatus,
  SeatingPreference,
  TableZone,
};

export type TipPercent = 0 | 5 | 10;

export type KdsOrderStatus = "new" | "firing" | "ready" | "served" | "cancelled";

export type OrderRefundStatus = "none" | "pending" | "succeeded" | "failed" | "manual_cashier";

export type OrderCancellationCode =
  | "kitchen_timeout"
  | "service_close"
  | "unpaid_timeout"
  | "table_closed"
  | "staff_void"
  | "guest_cancelled"
  | "sold_out";

export interface OrderSplitShare {
  readonly dinerId: string;
  readonly dinerName: string;
  readonly amountPiasters: number;
  readonly paid: boolean;
  readonly paidByName?: string;
  readonly paidChannel?: PaymentChannel;
  readonly paidAtMs?: number;
  readonly stripePaymentIntentId?: string;
  /** Manual-capture hold status on split card shares (legacy captured shares omit this). */
  readonly holdStatus?: "held" | "capturing" | "captured" | "released";
  readonly authorizedPiasters?: number;
  readonly captureAmountPiasters?: number;
  /** Given back (or reduced before capture) after a guest's dishes came out of the split. */
  readonly refundPiasters?: number;
  /** "Rest of the bill": anyone at the table may pay it. */
  readonly restOfBill?: boolean;
}

/** A tablemate asked to take this out; the owner can keep it until deadlineMs. */
export interface RemovalRequest {
  readonly requestedByDinerId: string;
  readonly requestedByName: string;
  readonly requestedAtMs: number;
  readonly deadlineMs: number;
  /** The owner tapped "Keep": the request is over and cannot be repeated for a while. */
  readonly keptAtMs?: number;
}

export interface DishRemovalRequest extends RemovalRequest {
  readonly targetDinerId: string;
  readonly targetName: string;
}

export type PaymentChannel = "instapay" | "apple-pay" | "card" | "cashier";

export type PaymentMethod = "split" | "full" | "mine";

export type BackendMode = "local" | "convex";

export interface CartModifierSelection {
  readonly id: string;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly deltaPiasters: number;
}

export interface SharedCartItem {
  readonly lineId: string;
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
  readonly quantity: number;
  readonly ownerDinerId: string;
  readonly ownerName: string;
  readonly ownerAvatarId: number;
  readonly sharedWithTable?: boolean;
  readonly removalRequest?: RemovalRequest;
}

export interface KdsOrderItemSummary {
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly modifiersSummaryEn: string;
  readonly modifiersSummaryAr: string;
  readonly note: string;
  readonly station: DishStation;
  readonly lineTotalPiasters: number;
  readonly ownerName: string;
  readonly ownerDinerId?: string;
  readonly sharedWithTable?: boolean;
  readonly checkedOff?: boolean;
  /** Free table perk line added when the table reaches the perk threshold. */
  readonly complimentary?: boolean;
  readonly requiredOption?: CartModifierSelection;
  readonly extras?: ReadonlyArray<CartModifierSelection>;
}

export type KitchenOrderItem = KdsOrderItemSummary;

export interface KitchenOrder {
  readonly id: string;
  readonly sessionId?: string;
  readonly memberId?: string;
  readonly tableNumber: string;
  readonly guestName: string;
  readonly status: KdsOrderStatus;
  readonly createdAtMs: number;
  readonly totalPiasters: number;
  readonly subtotalPiasters?: number;
  readonly servicePiasters?: number;
  readonly vatPiasters?: number;
  readonly tipPercent?: TipPercent;
  readonly tipPiasters?: number;
  readonly allergyAlert?: string;
  readonly bumpedAtMs?: number;
  readonly recalledAtMs?: number;
  readonly paymentMethod: PaymentMethod;
  readonly paymentStatus?: "unpaid" | "paid";
  readonly paidChannel?: PaymentChannel;
  readonly paidSharePiasters?: number;
  readonly paidAtMs?: number;
  readonly splitShares?: ReadonlyArray<OrderSplitShare>;
  /** Cancelled at this time if not fully paid by then. */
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
  readonly placedByMe?: boolean;
  readonly items: ReadonlyArray<KdsOrderItemSummary>;
}

export type AvatarStyle = "face" | "initials";

export interface TableDiner {
  readonly id: string;
  readonly name: string;
  readonly avatarId: number;
  readonly avatarStyle?: AvatarStyle;
  readonly avatarImageUrl?: string;
  readonly memberId?: string;
  /** Saved allergy/diet note of a signed-in guest; the kitchen sees it on tickets with their dishes. */
  readonly dietaryNote?: string;
  readonly isYou: boolean;
  /** Server view: has dishes, orders, a bill share or a payment in progress. */
  readonly seatInUse?: boolean;
}

export interface FloorTableInfo {
  readonly number: string;
  readonly seats: number;
  readonly shape: "round" | "booth";
  readonly zone: TableZone;
  readonly x: number;
  readonly y: number;
  readonly adjacentTo: ReadonlyArray<string>;
  readonly occupied: boolean;
  readonly reserved?: boolean;
  readonly reservedStatus?: "confirmed" | "seated";
  readonly reservedUntilLabel?: string;
  readonly openedAtMs?: number;
  /** Soft "being cleared" deadline; opening the table never blocks on it. */
  readonly clearingUntilMs?: number;
  readonly clearing?: boolean;
  readonly readyAtMs?: number;
  /** Finish-by (booking start - 20 min) for a later booking today. */
  readonly finishByMs?: number;
  readonly bookingStartMs?: number;
  /** Too close to the next booking for a walk-in to sit. */
  readonly walkInBlocked?: boolean;
  readonly activePin?: string;
  readonly activeDiners: ReadonlyArray<TableDiner>;
}

export interface TableSessionState {
  readonly isJoined: boolean;
  readonly tableNumber: string;
  readonly pin: string;
  readonly guestName: string;
  readonly guestAvatarId: number;
  readonly diners: ReadonlyArray<TableDiner>;
}

export type MemberGender = "male" | "female" | "prefer-not-to-say";

export type MemberRole = "customer" | "kitchen" | "floor" | "cashier" | "admin";

export interface UserAccount {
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
  readonly role: MemberRole;
  readonly joinedAtIso: string;
}

export interface SlotSuggestionItem {
  readonly time: string;
  readonly timeAr: string;
  readonly offsetMinutes: number;
  readonly zone: TableZone;
  readonly matchedPreference: boolean;
}

export interface TableReservation {
  readonly id: string;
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

export interface PersistedState {
  readonly session: TableSessionState;
  readonly cart: Array<SharedCartItem>;
  readonly soldOutIds: Array<string>;
  readonly favoriteDishIds: Array<string>;
  readonly orders: Array<KitchenOrder>;
  readonly account: UserAccount | null;
  readonly reservations: Array<TableReservation>;
  readonly waitlistEmail: string | null;
}

export interface AddToCartInput {
  readonly dishId: string;
  readonly requiredOption: CartModifierSelection;
  readonly extras: ReadonlyArray<CartModifierSelection>;
  readonly note: string;
  readonly quantity: number;
  readonly ownerName?: string;
  readonly sharedWithTable?: boolean;
}

export interface JoinTableResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly reason?:
    | "invalid_pin"
    | "table_full"
    | "rate_limited"
    | "table_reserved"
    | "session_ended"
    | "diner_id_conflict";
  readonly retryAfterSec?: number;
  readonly attemptsRemaining?: number;
  readonly lockoutTier?: number;
  readonly tableThrottled?: boolean;
  readonly reservedUntilLabel?: string;
}

export type AuthPortal = "customer" | "staff";

export type AuthErrorCode =
  | "already_signed_in_via_link"
  | "already_used"
  | "expired"
  | "too_many_attempts"
  | "invalid_code"
  | "staff_access_denied"
  | "rate_limited";

export type AuthActionResult =
  | { readonly ok: true; readonly account: UserAccount }
  | {
      readonly ok: false;
      readonly errorEn: string;
      readonly errorAr: string;
      readonly errorCode?: AuthErrorCode;
    };

export type ReservationActionResult =
  | {
      readonly ok: true;
      readonly reservation: TableReservation;
      readonly matchedPreference?: boolean;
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

export interface StripeInvoiceActionResult {
  readonly ok: boolean;
  readonly invoiceId?: string;
  readonly hostedInvoiceUrl?: string;
  readonly invoicePdfUrl?: string;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export type EmailCodeRequestResult =
  | {
      readonly ok: true;
      readonly delivery: "email";
      readonly expiresInMinutes: number;
    }
  | {
      readonly ok: false;
      readonly errorEn: string;
      readonly errorAr: string;
    };

export interface AccountPreferencesPatch {
  readonly name?: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly phone?: string;
  readonly gender?: MemberGender | "";
  readonly birthday?: string;
  readonly avatarId?: number;
  readonly avatarStyle?: AvatarStyle;
  readonly avatarImageUrl?: string;
  readonly dietaryNote?: string;
}

export type ProfileUpdateResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly errorEn: string; readonly errorAr: string };

export interface PaidNowInput {
  readonly channel: PaymentChannel;
  readonly sharePiasters: number;
  readonly tipPercent?: TipPercent;
  readonly tipPiasters?: number;
}

export interface FireOrderOptions {
  readonly tipPercent?: TipPercent;
  readonly tipPiasters?: number;
  readonly allergyAlert?: string;
  readonly targetDinerId?: string;
  readonly targetDinerName?: string;
  /** "My items": friends whose dishes the payer covers too (their lines are ordered as well). */
  readonly coverDinerIds?: ReadonlyArray<string>;
  readonly splitDinerIds?: ReadonlyArray<string>; /** Equal split: only these seated people get a share. */
}

export interface CreateReservationInput {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly date: string;
  readonly time: string;
  readonly guests: number;
  readonly occasion?: ReservationOccasion;
  readonly seatingZone?: SeatingPreference;
  readonly specialRequest?: string;
  readonly locale?: "en" | "ar";
  readonly turnstileToken?: string;
}

export interface CheckBreakdownPiasters {
  readonly subtotalPiasters: number;
  readonly servicePiasters: number;
  readonly vatPiasters: number;
  readonly tipPercent: TipPercent;
  readonly tipPiasters: number;
  readonly totalPiasters: number;
}

export function computeCheckBreakdownPiasters(
  menuTotalPiasters: number,
  tipPercent: TipPercent = 0,
  explicitTipPiasters?: number,
): CheckBreakdownPiasters {
  const safeMenuTotal = Math.max(0, Math.round(menuTotalPiasters));
  const subtotalPiasters = Math.round(safeMenuTotal / 1.14);
  const servicePiasters = 0;
  const vatPiasters = Math.max(0, safeMenuTotal - subtotalPiasters);
  const hasExplicitTip =
    typeof explicitTipPiasters === "number" &&
    Number.isFinite(explicitTipPiasters);
  const pctTipPiasters = Math.round((safeMenuTotal * tipPercent) / 100);
  const tipPiasters = hasExplicitTip
    ? Math.min(200_000, Math.max(0, Math.round(explicitTipPiasters)))
    : pctTipPiasters;
  const resolvedTipPercent: TipPercent =
    hasExplicitTip && tipPiasters !== pctTipPiasters ? 0 : tipPercent;
  const totalPiasters = safeMenuTotal + tipPiasters;

  return {
    subtotalPiasters,
    servicePiasters,
    vatPiasters,
    tipPercent: resolvedTipPercent,
    tipPiasters,
    totalPiasters,
  };
}

export interface MyOrdersFilterContext {
  readonly memberId?: string;
  readonly isJoined: boolean;
  readonly activeSessionId?: string | null;
  readonly tableNumber: string;
  readonly includeCancelled?: boolean;
}

export function selectMyOrders(
  orders: ReadonlyArray<KitchenOrder>,
  ctx: MyOrdersFilterContext,
): Array<KitchenOrder> {
  const includeCancelled = ctx.includeCancelled ?? true;
  return orders.filter((order) => {
    if (!includeCancelled && order.status === "cancelled") {
      return false;
    }
    if (order.placedByMe) {
      return true;
    }
    if (ctx.memberId && order.memberId === ctx.memberId) {
      return true;
    }
    if (ctx.isJoined) {
      return ctx.activeSessionId
        ? order.sessionId === ctx.activeSessionId
        : order.tableNumber === ctx.tableNumber;
    }
    return false;
  });
}
