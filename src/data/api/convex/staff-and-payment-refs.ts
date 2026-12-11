/** Typed pointers to Convex backend functions for admin, menu, dish reviews, and Stripe payments. */
import { makeFunctionReference } from "convex/server";
import type {
  AuditLogEntry,
  DishMutationPayload,
  DishReviewListDoc,
  DishReviewSummaryDoc,
  FinalizeStripePaymentResult,
  MenuItemDoc,
  OrderItemInput,
  StaffMemberSummary,
  StripeInvoiceResult,
  StripePaymentIntentResult,
} from "@/data/api/types";
import type { DishCategoryId } from "@/data/catalog/menu-catalog";
import type { MemberRole, PaymentMethod, TipPercent } from "@/domain/contracts";
import type { TablePerkConfig } from "@/domain/table-perk";

type CreateDishArgs = DishMutationPayload & {
  readonly sessionToken: string;
};

type UpdateDishArgs = DishMutationPayload & {
  readonly sessionToken: string;
  readonly dishId: string;
  readonly clearUploadedImage?: boolean;
};

export const convexMenuItemsRefs = {
  listPublicMenu: makeFunctionReference<
    "query",
    Record<string, never>,
    ReadonlyArray<MenuItemDoc>
  >("menuItems:listPublicMenu"),
  getTablePerk: makeFunctionReference<
    "query",
    Record<string, never>,
    TablePerkConfig
  >("tablePerk:getTablePerk"),
  updateTablePerk: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly enabled: boolean;
      readonly dishId: string;
      readonly thresholdPiasters: number;
      readonly maxPerTable?: number;
    },
    | { readonly ok: true }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("tablePerk:updateTablePerk"),
  listAllMenuItemsAdmin: makeFunctionReference<
    "query",
    { readonly sessionToken: string },
    ReadonlyArray<MenuItemDoc>
  >("menuItems:listAllMenuItemsAdmin"),
  generateImageUploadUrl: makeFunctionReference<
    "mutation",
    { readonly sessionToken: string },
    { readonly uploadUrl: string }
  >("menuItems:generateImageUploadUrl"),
  createDish: makeFunctionReference<
    "mutation",
    CreateDishArgs,
    | { readonly ok: true; readonly dishId: string; readonly docId: string }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("menuItems:createDish"),
  updateDish: makeFunctionReference<
    "mutation",
    UpdateDishArgs,
    | { readonly ok: true; readonly dishId: string }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("menuItems:updateDish"),
  archiveDish: makeFunctionReference<
    "mutation",
    { readonly sessionToken: string; readonly dishId: string },
    { readonly ok: boolean }
  >("menuItems:archiveDish"),
  restoreDish: makeFunctionReference<
    "mutation",
    { readonly sessionToken: string; readonly dishId: string },
    { readonly ok: boolean }
  >("menuItems:restoreDish"),
  toggleDishSoldOut: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly dishId: string;
      readonly category: DishCategoryId;
    },
    { readonly soldOut: boolean }
  >("menuItems:toggleDishSoldOut"),
  setCategorySoldOut: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly dishes: ReadonlyArray<{
        readonly dishId: string;
        readonly category: DishCategoryId;
      }>;
      readonly soldOut: boolean;
    },
    { readonly updated: number }
  >("menuItems:setCategorySoldOut"),
};

export const convexAdminRefs = {
  listStaffAndMembers: makeFunctionReference<
    "query",
    { readonly sessionToken: string },
    ReadonlyArray<StaffMemberSummary>
  >("admin:listStaffAndMembers"),
  deleteMemberAccount: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly targetMemberId: string;
    },
    | { readonly ok: true }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("admin:deleteMemberAccount"),
  setMemberRole: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly targetMemberId: string;
      readonly role: MemberRole;
      readonly expectedRole?: MemberRole;
    },
    | { readonly ok: true }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("admin:setMemberRole"),
  inviteStaffMember: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly email: string;
      readonly role: "kitchen" | "floor" | "cashier" | "admin";
      readonly name?: string;
      readonly expectedRole?: MemberRole;
    },
    | {
        readonly ok: true;
        readonly created: boolean;
        readonly pendingClaim?: boolean;
      }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("admin:inviteStaffMember"),
  revokeMemberSessions: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly targetMemberId: string;
    },
    | { readonly ok: true; readonly signedOutDevices: number }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("admin:revokeMemberSessions"),
  retryOrderRefund: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly ticketCode: string;
    },
    | { readonly ok: true }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("admin:retryOrderRefund"),
  listAuditLogs: makeFunctionReference<
    "query",
    { readonly sessionToken: string },
    ReadonlyArray<AuditLogEntry>
  >("admin:listAuditLogs"),
};

export const convexStripeRefs = {
  createCartPaymentIntent: makeFunctionReference<
    "action",
    {
      readonly tableNumber: string;
      readonly guestName: string;
      readonly guestEmail?: string;
      readonly splitMode: PaymentMethod;
      readonly splitDinerIds?: ReadonlyArray<string>;
      readonly tipPercent: TipPercent;
      readonly tipPiasters?: number;
      readonly sessionId?: string;
      readonly sessionToken?: string;
      readonly dinerId?: string;
      readonly dinerToken?: string;
      readonly targetDinerId?: string;
      readonly allergyAlert?: string;
      readonly amountPiasters?: number;
      readonly dishIds: ReadonlyArray<string>;
      readonly items: ReadonlyArray<OrderItemInput>;
    },
    StripePaymentIntentResult
  >("stripe:createCartPaymentIntent"),
  createOrderPaymentIntent: makeFunctionReference<
    "action",
    {
      readonly ticketCode: string;
      readonly tipPercent: TipPercent;
      readonly tipPiasters?: number;
      readonly amountPiasters: number;
      readonly guestEmail?: string;
      readonly splitShareDinerIds?: ReadonlyArray<string>;
      readonly payerName?: string;
      readonly sessionToken?: string;
      readonly dinerToken?: string;
      readonly trackingToken?: string;
    },
    StripePaymentIntentResult
  >("stripe:createOrderPaymentIntent"),
  finalizeStripePayment: makeFunctionReference<
    "action",
    {
      readonly paymentIntentId: string;
      readonly clientSecret?: string;
      readonly redirectStatus?: string;
      readonly existingTicketCode?: string;
      readonly newTicketCode?: string;
      readonly sessionId?: string;
      readonly sessionToken?: string;
      readonly dinerId?: string;
      readonly dinerToken?: string;
      readonly targetDinerId?: string;
      readonly splitShareDinerIds?: ReadonlyArray<string>;
      readonly payerName?: string;
      readonly tableNumber?: string;
      readonly guestName?: string;
      readonly allergyAlert?: string;
      readonly tipPercent?: TipPercent;
      readonly tipPiasters?: number;
      readonly paymentMethod?: PaymentMethod;
      readonly items?: ReadonlyArray<OrderItemInput>;
    },
    FinalizeStripePaymentResult
  >("stripe:finalizeStripePayment"),
  generateStripeInvoice: makeFunctionReference<
    "action",
    {
      readonly ticketCode: string;
      readonly customerEmail?: string;
      readonly sessionToken?: string;
      readonly dinerId?: string;
      readonly dinerToken?: string;
      readonly trackingToken?: string;
      readonly sessionId?: string;
    },
    StripeInvoiceResult
  >("stripe:generateStripeInvoice"),
  renewCheckoutClaim: makeFunctionReference<
    "mutation",
    {
      readonly paymentIntentId: string;
      readonly sessionToken?: string;
      readonly dinerToken?: string;
    },
    { readonly ok: boolean }
  >("orders:renewCheckoutClaim"),
  releaseCheckoutClaim: makeFunctionReference<
    "mutation",
    {
      readonly paymentIntentId: string;
      readonly sessionToken?: string;
      readonly dinerToken?: string;
    },
    { readonly ok: boolean }
  >("orders:releaseCheckoutClaim"),
};

export const convexReviewsRefs = {
  listByDish: makeFunctionReference<
    "query",
    { readonly dishId: string; readonly sessionToken?: string },
    DishReviewListDoc
  >("reviews:listByDish"),
  listSummaries: makeFunctionReference<
    "query",
    Record<string, never>,
    ReadonlyArray<DishReviewSummaryDoc>
  >("reviews:listSummaries"),
  submitReview: makeFunctionReference<
    "mutation",
    {
      readonly dishId: string;
      readonly rating: number;
      readonly comment: string;
      readonly sessionToken: string;
    },
    | {
        readonly ok: true;
        readonly reviewId: string;
        readonly updated: boolean;
        readonly verifiedOrder: boolean;
      }
    | {
        readonly ok: false;
        readonly errorCode?: "auth_required" | "order_required";
        readonly errorEn: string;
        readonly errorAr: string;
      }
  >("reviews:submitReview"),
  deleteOwnReview: makeFunctionReference<
    "mutation",
    { readonly reviewId: string; readonly sessionToken: string },
    { readonly ok: boolean }
  >("reviews:deleteOwnReview"),
};
