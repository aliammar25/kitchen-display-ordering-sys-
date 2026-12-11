/** TypeScript response shapes for Stripe payments, dish reviews, auth verification, and staff dashboards. */
import type {
  AuthErrorCode,
  AvatarStyle,
  ReservationStatus,
  UserAccount,
} from "@/domain/contracts";
import type { OrderDoc } from "@/data/api/types";

export interface DishReviewDoc {
  readonly id: string;
  readonly dishId: string;
  readonly authorName: string;
  readonly authorNameAr?: string;
  readonly authorAvatarId: number;
  readonly authorAvatarStyle?: AvatarStyle;
  readonly authorAvatarImageUrl?: string;
  readonly rating: number;
  readonly comment: string;
  readonly commentAr?: string;
  readonly verifiedOrder: boolean;
  readonly createdAtMs: number;
  readonly isMine: boolean;
}

export interface DishReviewListDoc {
  readonly averageRating: number;
  readonly totalCount: number;
  readonly canReview: boolean;
  readonly reviews: ReadonlyArray<DishReviewDoc>;
}

export interface DishReviewSummaryDoc {
  readonly dishId: string;
  readonly averageRating: number;
  readonly totalCount: number;
  readonly featured: {
    readonly id: string;
    readonly authorName: string;
    readonly authorNameAr?: string;
    readonly authorAvatarId: number;
    readonly authorAvatarStyle?: AvatarStyle;
    readonly authorAvatarImageUrl?: string;
    readonly rating: number;
    readonly comment: string;
    readonly commentAr?: string;
    readonly verifiedOrder: boolean;
    readonly createdAtMs: number;
  };
}

export interface StripePaymentIntentResult {
  readonly ok: boolean;
  readonly clientSecret?: string;
  readonly paymentIntentId?: string;
  readonly amountPiasters?: number;
  readonly unavailableDishIds?: ReadonlyArray<string>;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export interface FinalizeStripePaymentResult {
  readonly ok: boolean;
  readonly ticketCode?: string;
  readonly trackingToken?: string;
  readonly stripeReceiptUrl?: string;
  readonly refunded?: boolean;
  readonly holdReleased?: boolean;
  readonly splitHeld?: boolean;
  readonly capturing?: boolean;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export interface CheckoutReturnStatusDoc {
  readonly status:
    | "pending"
    | "authorized"
    | "capturing"
    | "fulfilled"
    | "hold_released"
    | "failed"
    | "canceled"
    | "needs_refund"
    | "refunded"
    | "unknown";
  readonly ticketCode?: string;
  readonly trackingToken?: string;
  readonly stripeReceiptUrl?: string;
  readonly failureReason?: string;
  readonly refundStatus?: string;
}

export interface CheckoutReturnStatusAuth {
  readonly clientSecret?: string;
  readonly sessionToken?: string;
  readonly dinerToken?: string;
}

export interface OrderLookupAuth {
  readonly trackingToken?: string;
  readonly dinerToken?: string;
  readonly sessionToken?: string;
}

export interface StripeInvoiceResult {
  readonly ok: boolean;
  readonly invoiceId?: string;
  readonly hostedInvoiceUrl?: string;
  readonly invoicePdfUrl?: string;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export type VerifyEmailCodeMutationResult =
  | {
      readonly ok: true;
      readonly sessionToken: string;
      readonly account: UserAccount;
    }
  | {
      readonly ok: false;
      readonly errorCode?: AuthErrorCode;
      readonly errorEn: string;
      readonly errorAr: string;
    };

export type SessionAuthMutationResult =
  | {
      readonly ok: true;
      readonly sessionToken: string;
      readonly account: UserAccount;
    }
  | {
      readonly ok: false;
      readonly errorCode?: AuthErrorCode;
      readonly errorEn: string;
      readonly errorAr: string;
    };

export interface AdminOrdersPayload {
  readonly orders: ReadonlyArray<OrderDoc>;
  readonly summary: {
    readonly todayPaidCount: number;
    readonly todayRevenuePiasters: number;
    readonly pendingHoldCount: number;
    readonly activeKitchenCount: number;
  };
}

export interface CashierOrdersPayload {
  readonly pendingHolds: ReadonlyArray<OrderDoc>;
  readonly paidOrders: ReadonlyArray<OrderDoc>;
  readonly todayCollectedPiasters?: number;
  readonly todayPaidCount?: number;
}

export interface IdentityMismatchBookingDoc {
  readonly code: string;
  readonly name: string;
  readonly phone: string;
  readonly email?: string;
  readonly date: string;
  readonly time: string;
  readonly createdAtMs: number;
}

export interface IdentityMismatchOtherDoc extends IdentityMismatchBookingDoc {
  readonly status: ReservationStatus;
  readonly matchedBy: ReadonlyArray<"phone" | "email" | "account">;
}

export interface IdentityMismatchDetailsDoc {
  readonly booking: IdentityMismatchBookingDoc;
  readonly others: ReadonlyArray<IdentityMismatchOtherDoc>;
}
