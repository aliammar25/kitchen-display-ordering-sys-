/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as auth from "../auth.js";
import type * as authActions from "../authActions.js";
import type * as authMaintenance from "../authMaintenance.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as lib_auth_authEmail from "../lib/auth/authEmail.js";
import type * as lib_auth_authHelpers from "../lib/auth/authHelpers.js";
import type * as lib_auth_authRateLimit from "../lib/auth/authRateLimit.js";
import type * as lib_auth_authSessionDb from "../lib/auth/authSessionDb.js";
import type * as lib_auth_authSessionTokens from "../lib/auth/authSessionTokens.js";
import type * as lib_auth_guestClaimDb from "../lib/auth/guestClaimDb.js";
import type * as lib_auth_rbac from "../lib/auth/rbac.js";
import type * as lib_auth_staffPassCode from "../lib/auth/staffPassCode.js";
import type * as lib_auth_staffRoleAdmin from "../lib/auth/staffRoleAdmin.js";
import type * as lib_cashier_leftGuestItems from "../lib/cashier/leftGuestItems.js";
import type * as lib_cashier_leftGuestItemsDb from "../lib/cashier/leftGuestItemsDb.js";
import type * as lib_core_emailLayout from "../lib/core/emailLayout.js";
import type * as lib_core_emailTransport from "../lib/core/emailTransport.js";
import type * as lib_core_venueConfig from "../lib/core/venueConfig.js";
import type * as lib_core_venueTime from "../lib/core/venueTime.js";
import type * as lib_menu_defaultMenuSeed from "../lib/menu/defaultMenuSeed.js";
import type * as lib_menu_menuItemHelpers from "../lib/menu/menuItemHelpers.js";
import type * as lib_menu_menuSeedUpdates from "../lib/menu/menuSeedUpdates.js";
import type * as lib_menu_tablePerk from "../lib/menu/tablePerk.js";
import type * as lib_orders_adminOrderMutations from "../lib/orders/adminOrderMutations.js";
import type * as lib_orders_kdsOrderMutations from "../lib/orders/kdsOrderMutations.js";
import type * as lib_orders_orderDb from "../lib/orders/orderDb.js";
import type * as lib_orders_orderEmail from "../lib/orders/orderEmail.js";
import type * as lib_orders_orderLifecycle from "../lib/orders/orderLifecycle.js";
import type * as lib_orders_orderLifecycleRules from "../lib/orders/orderLifecycleRules.js";
import type * as lib_orders_orderQueries from "../lib/orders/orderQueries.js";
import type * as lib_orders_orderState from "../lib/orders/orderState.js";
import type * as lib_orders_placeOrderDb from "../lib/orders/placeOrderDb.js";
import type * as lib_orders_pricing from "../lib/orders/pricing.js";
import type * as lib_orders_splitAdjust from "../lib/orders/splitAdjust.js";
import type * as lib_orders_splitAdjustDb from "../lib/orders/splitAdjustDb.js";
import type * as lib_orders_unpaidOrderExpiry from "../lib/orders/unpaidOrderExpiry.js";
import type * as lib_payments_cartClaimsDb from "../lib/payments/cartClaimsDb.js";
import type * as lib_payments_cartHoldDb from "../lib/payments/cartHoldDb.js";
import type * as lib_payments_cartPricingDb from "../lib/payments/cartPricingDb.js";
import type * as lib_payments_checkoutRejection from "../lib/payments/checkoutRejection.js";
import type * as lib_payments_checkoutReturnDb from "../lib/payments/checkoutReturnDb.js";
import type * as lib_payments_doubleCollectionDb from "../lib/payments/doubleCollectionDb.js";
import type * as lib_payments_existingOrderStripeDb from "../lib/payments/existingOrderStripeDb.js";
import type * as lib_payments_holdActions from "../lib/payments/holdActions.js";
import type * as lib_payments_holdDecision from "../lib/payments/holdDecision.js";
import type * as lib_payments_intentMetadata from "../lib/payments/intentMetadata.js";
import type * as lib_payments_orderHoldDb from "../lib/payments/orderHoldDb.js";
import type * as lib_payments_orderStripeDb from "../lib/payments/orderStripeDb.js";
import type * as lib_payments_pendingCheckoutDb from "../lib/payments/pendingCheckoutDb.js";
import type * as lib_payments_stripeClient from "../lib/payments/stripeClient.js";
import type * as lib_payments_stripeHelpers from "../lib/payments/stripeHelpers.js";
import type * as lib_payments_stripeInvoiceHelper from "../lib/payments/stripeInvoiceHelper.js";
import type * as lib_payments_stripeLogDb from "../lib/payments/stripeLogDb.js";
import type * as lib_payments_stripeRefunds from "../lib/payments/stripeRefunds.js";
import type * as lib_reservations_reservationDb from "../lib/reservations/reservationDb.js";
import type * as lib_reservations_reservationEmail from "../lib/reservations/reservationEmail.js";
import type * as lib_reservations_reservationEmailJobs from "../lib/reservations/reservationEmailJobs.js";
import type * as lib_reservations_reservationEngine from "../lib/reservations/reservationEngine.js";
import type * as lib_reservations_reservationIdentity from "../lib/reservations/reservationIdentity.js";
import type * as lib_reservations_reservationLifecycle from "../lib/reservations/reservationLifecycle.js";
import type * as lib_reservations_reservationMutations from "../lib/reservations/reservationMutations.js";
import type * as lib_reservations_reservationSessionClose from "../lib/reservations/reservationSessionClose.js";
import type * as lib_reservations_reservationStaffList from "../lib/reservations/reservationStaffList.js";
import type * as lib_reservations_reservationState from "../lib/reservations/reservationState.js";
import type * as lib_reservations_reservationTableUse from "../lib/reservations/reservationTableUse.js";
import type * as lib_reservations_reservationTime from "../lib/reservations/reservationTime.js";
import type * as lib_security_crypto from "../lib/security/crypto.js";
import type * as lib_security_turnstile from "../lib/security/turnstile.js";
import type * as lib_security_validation from "../lib/security/validation.js";
import type * as lib_tables_arrivalBooking from "../lib/tables/arrivalBooking.js";
import type * as lib_tables_cartMutations from "../lib/tables/cartMutations.js";
import type * as lib_tables_cartRemoval from "../lib/tables/cartRemoval.js";
import type * as lib_tables_nextBooking from "../lib/tables/nextBooking.js";
import type * as lib_tables_seatUsage from "../lib/tables/seatUsage.js";
import type * as lib_tables_staffTableActions from "../lib/tables/staffTableActions.js";
import type * as lib_tables_staffTableState from "../lib/tables/staffTableState.js";
import type * as lib_tables_tableHelpers from "../lib/tables/tableHelpers.js";
import type * as lib_tables_tableJoinMutation from "../lib/tables/tableJoinMutation.js";
import type * as lib_tables_tableLeaving from "../lib/tables/tableLeaving.js";
import type * as lib_tables_tableReservationBlocks from "../lib/tables/tableReservationBlocks.js";
import type * as lib_tables_tableSessionClose from "../lib/tables/tableSessionClose.js";
import type * as lib_tables_tableSessionMutations from "../lib/tables/tableSessionMutations.js";
import type * as lib_tables_visitExtension from "../lib/tables/visitExtension.js";
import type * as lib_tables_visitIdle from "../lib/tables/visitIdle.js";
import type * as menuItems from "../menuItems.js";
import type * as orders from "../orders.js";
import type * as reservationMismatch from "../reservationMismatch.js";
import type * as reservationReminders from "../reservationReminders.js";
import type * as reservations from "../reservations.js";
import type * as reservationsInternal from "../reservationsInternal.js";
import type * as reviews from "../reviews.js";
import type * as seed from "../seed.js";
import type * as stripe from "../stripe.js";
import type * as tablePerk from "../tablePerk.js";
import type * as tableSeats from "../tableSeats.js";
import type * as tables from "../tables.js";
import type * as validators from "../validators.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  auth: typeof auth;
  authActions: typeof authActions;
  authMaintenance: typeof authMaintenance;
  crons: typeof crons;
  http: typeof http;
  "lib/auth/authEmail": typeof lib_auth_authEmail;
  "lib/auth/authHelpers": typeof lib_auth_authHelpers;
  "lib/auth/authRateLimit": typeof lib_auth_authRateLimit;
  "lib/auth/authSessionDb": typeof lib_auth_authSessionDb;
  "lib/auth/authSessionTokens": typeof lib_auth_authSessionTokens;
  "lib/auth/guestClaimDb": typeof lib_auth_guestClaimDb;
  "lib/auth/rbac": typeof lib_auth_rbac;
  "lib/auth/staffPassCode": typeof lib_auth_staffPassCode;
  "lib/auth/staffRoleAdmin": typeof lib_auth_staffRoleAdmin;
  "lib/cashier/leftGuestItems": typeof lib_cashier_leftGuestItems;
  "lib/cashier/leftGuestItemsDb": typeof lib_cashier_leftGuestItemsDb;
  "lib/core/emailLayout": typeof lib_core_emailLayout;
  "lib/core/emailTransport": typeof lib_core_emailTransport;
  "lib/core/venueConfig": typeof lib_core_venueConfig;
  "lib/core/venueTime": typeof lib_core_venueTime;
  "lib/menu/defaultMenuSeed": typeof lib_menu_defaultMenuSeed;
  "lib/menu/menuItemHelpers": typeof lib_menu_menuItemHelpers;
  "lib/menu/menuSeedUpdates": typeof lib_menu_menuSeedUpdates;
  "lib/menu/tablePerk": typeof lib_menu_tablePerk;
  "lib/orders/adminOrderMutations": typeof lib_orders_adminOrderMutations;
  "lib/orders/kdsOrderMutations": typeof lib_orders_kdsOrderMutations;
  "lib/orders/orderDb": typeof lib_orders_orderDb;
  "lib/orders/orderEmail": typeof lib_orders_orderEmail;
  "lib/orders/orderLifecycle": typeof lib_orders_orderLifecycle;
  "lib/orders/orderLifecycleRules": typeof lib_orders_orderLifecycleRules;
  "lib/orders/orderQueries": typeof lib_orders_orderQueries;
  "lib/orders/orderState": typeof lib_orders_orderState;
  "lib/orders/placeOrderDb": typeof lib_orders_placeOrderDb;
  "lib/orders/pricing": typeof lib_orders_pricing;
  "lib/orders/splitAdjust": typeof lib_orders_splitAdjust;
  "lib/orders/splitAdjustDb": typeof lib_orders_splitAdjustDb;
  "lib/orders/unpaidOrderExpiry": typeof lib_orders_unpaidOrderExpiry;
  "lib/payments/cartClaimsDb": typeof lib_payments_cartClaimsDb;
  "lib/payments/cartHoldDb": typeof lib_payments_cartHoldDb;
  "lib/payments/cartPricingDb": typeof lib_payments_cartPricingDb;
  "lib/payments/checkoutRejection": typeof lib_payments_checkoutRejection;
  "lib/payments/checkoutReturnDb": typeof lib_payments_checkoutReturnDb;
  "lib/payments/doubleCollectionDb": typeof lib_payments_doubleCollectionDb;
  "lib/payments/existingOrderStripeDb": typeof lib_payments_existingOrderStripeDb;
  "lib/payments/holdActions": typeof lib_payments_holdActions;
  "lib/payments/holdDecision": typeof lib_payments_holdDecision;
  "lib/payments/intentMetadata": typeof lib_payments_intentMetadata;
  "lib/payments/orderHoldDb": typeof lib_payments_orderHoldDb;
  "lib/payments/orderStripeDb": typeof lib_payments_orderStripeDb;
  "lib/payments/pendingCheckoutDb": typeof lib_payments_pendingCheckoutDb;
  "lib/payments/stripeClient": typeof lib_payments_stripeClient;
  "lib/payments/stripeHelpers": typeof lib_payments_stripeHelpers;
  "lib/payments/stripeInvoiceHelper": typeof lib_payments_stripeInvoiceHelper;
  "lib/payments/stripeLogDb": typeof lib_payments_stripeLogDb;
  "lib/payments/stripeRefunds": typeof lib_payments_stripeRefunds;
  "lib/reservations/reservationDb": typeof lib_reservations_reservationDb;
  "lib/reservations/reservationEmail": typeof lib_reservations_reservationEmail;
  "lib/reservations/reservationEmailJobs": typeof lib_reservations_reservationEmailJobs;
  "lib/reservations/reservationEngine": typeof lib_reservations_reservationEngine;
  "lib/reservations/reservationIdentity": typeof lib_reservations_reservationIdentity;
  "lib/reservations/reservationLifecycle": typeof lib_reservations_reservationLifecycle;
  "lib/reservations/reservationMutations": typeof lib_reservations_reservationMutations;
  "lib/reservations/reservationSessionClose": typeof lib_reservations_reservationSessionClose;
  "lib/reservations/reservationStaffList": typeof lib_reservations_reservationStaffList;
  "lib/reservations/reservationState": typeof lib_reservations_reservationState;
  "lib/reservations/reservationTableUse": typeof lib_reservations_reservationTableUse;
  "lib/reservations/reservationTime": typeof lib_reservations_reservationTime;
  "lib/security/crypto": typeof lib_security_crypto;
  "lib/security/turnstile": typeof lib_security_turnstile;
  "lib/security/validation": typeof lib_security_validation;
  "lib/tables/arrivalBooking": typeof lib_tables_arrivalBooking;
  "lib/tables/cartMutations": typeof lib_tables_cartMutations;
  "lib/tables/cartRemoval": typeof lib_tables_cartRemoval;
  "lib/tables/nextBooking": typeof lib_tables_nextBooking;
  "lib/tables/seatUsage": typeof lib_tables_seatUsage;
  "lib/tables/staffTableActions": typeof lib_tables_staffTableActions;
  "lib/tables/staffTableState": typeof lib_tables_staffTableState;
  "lib/tables/tableHelpers": typeof lib_tables_tableHelpers;
  "lib/tables/tableJoinMutation": typeof lib_tables_tableJoinMutation;
  "lib/tables/tableLeaving": typeof lib_tables_tableLeaving;
  "lib/tables/tableReservationBlocks": typeof lib_tables_tableReservationBlocks;
  "lib/tables/tableSessionClose": typeof lib_tables_tableSessionClose;
  "lib/tables/tableSessionMutations": typeof lib_tables_tableSessionMutations;
  "lib/tables/visitExtension": typeof lib_tables_visitExtension;
  "lib/tables/visitIdle": typeof lib_tables_visitIdle;
  menuItems: typeof menuItems;
  orders: typeof orders;
  reservationMismatch: typeof reservationMismatch;
  reservationReminders: typeof reservationReminders;
  reservations: typeof reservations;
  reservationsInternal: typeof reservationsInternal;
  reviews: typeof reviews;
  seed: typeof seed;
  stripe: typeof stripe;
  tablePerk: typeof tablePerk;
  tableSeats: typeof tableSeats;
  tables: typeof tables;
  validators: typeof validators;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
