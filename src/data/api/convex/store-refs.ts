/** Typed Convex function references for tables, shared cart, orders, menu, and auth. */
import {
  makeFunctionReference,
  type FunctionReference,
  type PaginationOptions,
  type PaginationResult,
} from "convex/server";
import type { KdsRefusalReason } from "@/app/store/types";
import { convexReservationRefs } from "@/data/api/convex/reservation-refs";
import { convexTablesRefs } from "@/data/api/convex/tables-refs";
import type {
  AdminOrdersPayload,
  CashierOrdersPayload,
  CheckoutReturnStatusDoc,
  MemberDoc,
  OrderDoc,
  OrderItemInput,
  SessionAuthMutationResult,
  VerifyEmailCodeMutationResult,
} from "@/data/api/types";
import type {
  AuthPortal,
  AvatarStyle,
  KdsOrderStatus,
  MemberGender,
  PaymentMethod,
  TipPercent,
} from "@/domain/contracts";

type AdminOrdersQueryResult = AdminOrdersPayload & {
  readonly cashierReviewTicketCodes?: ReadonlyArray<string>;
};

export const convexStoreRefs = {
  auth: {
    getCurrentMember: makeFunctionReference<
      "query",
      { readonly sessionToken?: string },
      MemberDoc | null
    >("auth:getCurrentMember"),
    verifyEmailCode: makeFunctionReference<
      "mutation",
      {
        readonly email: string;
        readonly code: string;
        readonly guestFavorites?: ReadonlyArray<string>;
        readonly portal?: AuthPortal;
      },
      VerifyEmailCodeMutationResult
    >("auth:verifyEmailCode"),
    verifyMagicLink: makeFunctionReference<
      "mutation",
      {
        readonly magicToken: string;
        readonly guestFavorites?: ReadonlyArray<string>;
        readonly portal?: AuthPortal;
      },
      SessionAuthMutationResult
    >("auth:verifyMagicLink"),
    signOut: makeFunctionReference<
      "mutation",
      { readonly sessionToken: string },
      { readonly ok: true }
    >("auth:signOut"),
    updateProfile: makeFunctionReference<
      "mutation",
      {
        readonly sessionToken: string;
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
      },
      {
        readonly ok: boolean;
        readonly errorEn?: string;
        readonly errorAr?: string;
      }
    >("auth:updateProfile"),
    deleteAccount: makeFunctionReference<
      "mutation",
      { readonly sessionToken: string },
      {
        readonly ok: boolean;
        readonly errorCode?: "admin_cannot_self_delete";
        readonly errorEn?: string;
        readonly errorAr?: string;
      }
    >("auth:deleteAccount"),
    toggleFavorite: makeFunctionReference<
      "mutation",
      { readonly sessionToken: string; readonly dishId: string },
      { readonly ok: boolean; readonly favoriteDishIds?: ReadonlyArray<string> }
    >("auth:toggleFavorite"),
    claimGuestHistory: makeFunctionReference<
      "mutation",
      {
        readonly sessionToken: string;
        readonly activeSessionId?: string;
        readonly dinerToken?: string;
        readonly trackingTokens?: ReadonlyArray<{
          readonly ticketCode: string;
          readonly trackingToken: string;
        }>;
        readonly guestFavorites?: ReadonlyArray<string>;
      },
      {
        readonly ok: boolean;
        readonly claimedOrders: number;
        readonly claimedReservations: number;
        readonly linkedSession: boolean;
        readonly mergedFavorites: number;
      }
    >("auth:claimGuestHistory"),
  },
  authActions: {
    requestEmailMagicCode: makeFunctionReference<
      "action",
      {
        readonly email: string;
        readonly name?: string;
        readonly originUrl?: string;
        readonly returnPath?: "/account" | "/staff";
      },
      | {
          readonly ok: true;
          readonly delivery: "email";
          readonly expiresInMinutes: number;
        }
      | {
          readonly ok: false;
          readonly errorEn: string;
          readonly errorAr: string;
        }
    >("authActions:requestEmailMagicCode"),
    signInWithGoogle: makeFunctionReference<
      "action",
      {
        readonly idToken: string;
        readonly guestFavorites?: ReadonlyArray<string>;
        readonly portal?: AuthPortal;
      },
      SessionAuthMutationResult
    >("authActions:signInWithGoogle"),
  },
  tables: convexTablesRefs,
  orders: {
    listKdsTicketsPage: makeFunctionReference<
      "query",
      {
        readonly sessionToken: string;
        readonly status: "new" | "firing" | "ready" | "served";
        readonly hasServeTimestamp?: boolean;
        readonly paginationOpts: PaginationOptions;
      },
      PaginationResult<OrderDoc>
    >("orders:listKdsTicketsPage"),
    getKdsTicketStatus: makeFunctionReference<
      "query",
      { readonly sessionToken: string; readonly ticketCode: string },
      Pick<OrderDoc, "ticketCode" | "status"> | null
    >("orders:getKdsTicketStatus"),
    listCashierOrders: makeFunctionReference<
      "query",
      { readonly sessionToken: string },
      CashierOrdersPayload
    >("orders:listCashierOrders"),
    listAllOrdersAdmin: makeFunctionReference<
      "query",
      { readonly sessionToken: string },
      AdminOrdersQueryResult
    >("orders:listAllOrdersAdmin"),
    listMyOrders: makeFunctionReference<
      "query",
      {
        readonly sessionToken?: string;
        readonly sessionId?: string;
        readonly dinerToken?: string;
        readonly trackingTokens?: ReadonlyArray<{
          readonly ticketCode: string;
          readonly trackingToken: string;
        }>;
        readonly ticketCodes?: ReadonlyArray<string>;
      },
      ReadonlyArray<OrderDoc>
    >("orders:listMyOrders"),
    getOrderByTicketCode: makeFunctionReference<
      "query",
      {
        readonly ticketCode: string;
        readonly trackingToken?: string;
        readonly dinerToken?: string;
        readonly sessionToken?: string;
      },
      OrderDoc | null
    >("orders:getOrderByTicketCode"),
    getCheckoutReturnStatus: makeFunctionReference<
      "query",
      {
        readonly paymentIntentId: string;
        readonly clientSecret?: string;
        readonly sessionToken?: string;
        readonly dinerToken?: string;
      },
      CheckoutReturnStatusDoc
    >("orders:getCheckoutReturnStatus"),
    placeOrder: makeFunctionReference<
      "mutation",
      {
        readonly ticketCode?: string;
        readonly sessionId?: string;
        readonly sessionToken?: string;
        readonly dinerId?: string;
        readonly dinerToken?: string;
        readonly targetDinerId?: string;
        readonly tableNumber: string;
        readonly guestName: string;
        readonly idempotencyKey?: string;
        readonly allergyAlert?: string;
        readonly tipPercent: TipPercent;
        readonly tipPiasters?: number;
        readonly paymentMethod: PaymentMethod;
        readonly splitDinerIds?: ReadonlyArray<string>;
        readonly paymentChannel: "instapay" | "apple-pay" | "card" | "cashier";
        readonly paidSharePiasters?: number;
        readonly items: ReadonlyArray<OrderItemInput>;
      },
      {
        readonly ok: boolean;
        readonly ticketCode?: string;
        readonly trackingToken?: string;
        readonly reason?:
          | "empty_order"
          | "already_ordered"
          | "too_many_unpaid"
          | "sold_out"
          | "dish_changed"
          | "not_seated"
          | "removal_pending"
          | "split_people_changed"
          | "payment_verification_required";
        readonly unavailableDishIds?: ReadonlyArray<string>;
      }
    >("orders:placeOrder"),
    confirmCashierPayment: makeFunctionReference<
      "mutation",
      { readonly sessionToken: string; readonly ticketCode: string; readonly expectedDuePiasters: number },
      {
        readonly ok: boolean;
        readonly errorCode?: "invalid_state" | "self_confirm_forbidden" | "amount_changed" | "sold_out_dish";
        readonly errorEn?: string;
        readonly errorAr?: string;
      }
    >("orders:confirmCashierPayment"),
    cancelOrder: makeFunctionReference<
      "mutation",
      {
        readonly ticketCode: string;
        readonly reason?: string;
        readonly dinerId?: string;
        readonly dinerToken?: string;
        readonly trackingToken?: string;
        readonly sessionId?: string;
        readonly sessionToken?: string;
      },
      {
        readonly ok: boolean;
        readonly errorEn?: string;
        readonly errorAr?: string;
      }
    >("orders:cancelOrder"),
    advanceOrderStatus: makeFunctionReference<
      "mutation",
      {
        readonly sessionToken: string;
        readonly ticketCode: string;
        readonly nextStatus: KdsOrderStatus;
      },
      {
        readonly ok: boolean;
        readonly reason?: "already_served" | "cancelled" | "unpaid" | "wrong_state" | "not_found";
      }
    >("orders:advanceOrderStatus"),
    recallLastServedOrder: makeFunctionReference<
      "mutation",
      { readonly sessionToken: string },
      {
        readonly ok: boolean;
        readonly ticketCode: string | null;
        readonly reason?: "already_served" | "cancelled" | "unpaid" | "wrong_state" | "not_found";
      }
    >("orders:recallLastServedOrder"),
    revertServedOrder: makeFunctionReference<
      "mutation",
      { readonly sessionToken: string; readonly ticketCode: string },
      {
        readonly ok: boolean;
        readonly ticketCode: string | null;
        readonly reason?: "already_served" | "cancelled" | "unpaid" | "wrong_state" | "not_found";
      }
    >("orders:revertServedOrder"),
    toggleOrderLineChecked: makeFunctionReference<
      "mutation",
      {
        readonly sessionToken: string;
        readonly ticketCode: string;
        readonly lineIndex: number;
      },
      { readonly ok: boolean; readonly reason?: KdsRefusalReason }
    >("orders:toggleOrderLineChecked"),
    adminSetOrderStatus: makeFunctionReference<
      "mutation",
      {
        readonly sessionToken: string;
        readonly ticketCode: string;
        readonly nextStatus: KdsOrderStatus;
        readonly reason?: string;
      },
      | { readonly ok: true }
      | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
    >("orders:adminSetOrderStatus"),
    adminDeleteOrder: makeFunctionReference<
      "mutation",
      {
        readonly sessionToken: string;
        readonly ticketCode: string;
      },
      | { readonly ok: true }
      | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
    >("orders:adminDeleteOrder"),
  },
  reservations: convexReservationRefs,
  cashierOrders: {
    removeLeftGuestItem: makeFunctionReference<
      "mutation",
      {
        readonly sessionToken: string;
        readonly ticketCode: string;
        readonly itemIndex: number;
        readonly expectedDishId: string;
        readonly expectedOwnerDinerId: string;
        readonly expectedQuantity?: number;
        readonly expectedLineTotalPiasters?: number;
        readonly expectedItemCount?: number;
      },
      | { readonly ok: true; readonly outcome: "removed" | "cancelled"; readonly totalPiasters: number }
      | {
          readonly ok: false;
          readonly errorCode: string;
          readonly errorEn: string;
          readonly errorAr: string;
        }
    >("orders:removeLeftGuestItem"),
  },
} satisfies Record<
  string,
  Record<string, FunctionReference<"query" | "mutation" | "action">>
>;
