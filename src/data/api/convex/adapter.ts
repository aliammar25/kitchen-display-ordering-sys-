/** Typed bridge between the React UI and the Convex backend. */
import {
  useAction,
  useMutation,
  useQuery,
} from "convex/react";
import { useCallback } from "react";
import {
  convexAdminRefs,
  convexMenuItemsRefs,
  convexReviewsRefs,
  convexStripeRefs,
} from "@/data/api/convex/staff-and-payment-refs";
import { useClockMinute, useLastDefined } from "@/data/api/convex/live-clock";
import { convexStoreRefs } from "@/data/api/convex/store-refs";

export { useConvexFloorBackend } from "@/data/api/convex/floor-adapter";
import { convexTableSeatRefs } from "@/data/api/convex/table-seat-refs";
import type {
  CheckoutReturnStatusAuth,
  OrderLookupAuth,
} from "@/data/api/types";
import type { SeatingPreference } from "@/domain/contracts";

export interface SlotAvailabilityQueryParams {
  readonly date: string;
  readonly time: string;
  readonly guests: number;
  readonly seatingZone?: SeatingPreference;
  readonly excludeToken?: string;
}

export interface StoreBackendQueryParams {
  readonly activeTableNumber: string;
  readonly dinerId: string;
  readonly dinerToken: string | null;
  readonly sessionToken: string | null;
  readonly myTicketCodes: ReadonlyArray<string>;
  readonly trackingTokens: ReadonlyArray<{
    readonly ticketCode: string;
    readonly trackingToken: string;
  }>;
}

export function useConvexStoreBackend({
  activeTableNumber,
  dinerId,
  dinerToken,
  sessionToken,
  myTicketCodes,
  trackingTokens,
}: StoreBackendQueryParams) {
  const clockMinute = useClockMinute();
  const identityKey = sessionToken ?? "";
  const remoteTables = useLastDefined(
    useQuery(convexStoreRefs.tables.listFloorTables, {
      sessionToken: sessionToken ?? undefined,
      clockMinute,
    }),
    identityKey,
  );
  const remoteActiveSession = useLastDefined(
    useQuery(
      convexStoreRefs.tables.getActiveSessionByTable,
      activeTableNumber
        ? {
            tableNumber: activeTableNumber,
            dinerId,
            dinerToken: dinerToken ?? undefined,
            sessionToken: sessionToken ?? undefined,
            clockMinute,
          }
        : "skip",
    ),
    activeTableNumber
      ? `${identityKey}|${activeTableNumber}|${dinerId}|${dinerToken ?? ""}`
      : "skip",
  );
  const remoteMenu = useQuery(convexMenuItemsRefs.listPublicMenu, {});
  const remoteTablePerk = useQuery(convexMenuItemsRefs.getTablePerk, {});
  const remoteMyOrders = useQuery(convexStoreRefs.orders.listMyOrders, {
    sessionToken: sessionToken ?? undefined,
    sessionId: remoteActiveSession?.session._id,
    dinerToken: dinerToken ?? undefined,
    trackingTokens: trackingTokens.length > 0 ? trackingTokens : undefined,
    ticketCodes: myTicketCodes.length > 0 ? myTicketCodes : undefined,
  });
  const remoteMember = useQuery(convexStoreRefs.auth.getCurrentMember, {
    sessionToken: sessionToken ?? undefined,
  });
  const remoteReservations = useQuery(
    convexStoreRefs.reservations.listMyReservations,
    { sessionToken: sessionToken ?? undefined },
  );

  const openTableSession = useMutation(
    convexStoreRefs.tables.openTableSession,
  );
  const joinTableSession = useMutation(
    convexStoreRefs.tables.joinTableSession,
  );
  const leaveTableSession = useMutation(
    convexStoreRefs.tables.leaveTableSession,
  );
  const confirmStillAtTable = useMutation(
    convexStoreRefs.tables.confirmStillAtTable,
  );
  const announceTableLeaving = useMutation(convexStoreRefs.tables.announceTableLeaving);
  const extendTableVisit = useMutation(convexStoreRefs.tables.extendTableVisit);
  const removeEmptySeat = useMutation(convexTableSeatRefs.removeEmptySeat);
  const addCartItem = useMutation(convexStoreRefs.tables.addCartItem);
  const updateCartItemQty = useMutation(
    convexStoreRefs.tables.updateCartItemQty,
  );
  const removeCartItem = useMutation(convexStoreRefs.tables.removeCartItem);
  const clearMyCartItems = useMutation(
    convexStoreRefs.tables.clearMyCartItems,
  );
  const toggleCartItemShared = useMutation(
    convexStoreRefs.tables.toggleCartItemShared,
  );

  const placeOrder = useMutation(convexStoreRefs.orders.placeOrder);
  const cancelOrder = useMutation(convexStoreRefs.orders.cancelOrder);
  const confirmCashierPayment = useMutation(
    convexStoreRefs.orders.confirmCashierPayment,
  );
  const advanceOrderStatus = useMutation(
    convexStoreRefs.orders.advanceOrderStatus,
  );
  const recallLastServedOrder = useMutation(
    convexStoreRefs.orders.recallLastServedOrder,
  );
  const revertServedOrder = useMutation(
    convexStoreRefs.orders.revertServedOrder,
  );
  const toggleOrderLineChecked = useMutation(
    convexStoreRefs.orders.toggleOrderLineChecked,
  );

  const toggleDishSoldOut = useMutation(convexMenuItemsRefs.toggleDishSoldOut);
  const setCategorySoldOut = useMutation(
    convexMenuItemsRefs.setCategorySoldOut,
  );

  const requestEmailMagicCode = useAction(
    convexStoreRefs.authActions.requestEmailMagicCode,
  );
  const signInWithGoogle = useAction(
    convexStoreRefs.authActions.signInWithGoogle,
  );
  const verifyEmailCode = useMutation(convexStoreRefs.auth.verifyEmailCode);
  const verifyMagicLink = useMutation(convexStoreRefs.auth.verifyMagicLink);
  const signOut = useMutation(convexStoreRefs.auth.signOut);
  const deleteAccount = useMutation(convexStoreRefs.auth.deleteAccount);
  const updateProfile = useMutation(convexStoreRefs.auth.updateProfile);
  const toggleFavorite = useMutation(convexStoreRefs.auth.toggleFavorite);
  const claimGuestHistory = useMutation(convexStoreRefs.auth.claimGuestHistory);

  const createReservation = useAction(
    convexStoreRefs.reservations.createReservation,
  );
  const cancelReservation = useMutation(
    convexStoreRefs.reservations.cancelReservation,
  );
  const joinWaitlist = useAction(convexStoreRefs.reservations.joinWaitlist);
  const generateStripeInvoice = useAction(
    convexStripeRefs.generateStripeInvoice,
  );

  return {
    queries: {
      remoteTables,
      remoteActiveSession,
      remoteMenu,
      remoteTablePerk,
      remoteMyOrders,
      remoteMember,
      remoteReservations,
    },
    mutations: {
      openTableSession,
      joinTableSession,
      leaveTableSession,
      confirmStillAtTable,
      announceTableLeaving,
      extendTableVisit,
      removeEmptySeat,
      addCartItem,
      updateCartItemQty,
      removeCartItem,
      clearMyCartItems,
      toggleCartItemShared,
      placeOrder,
      cancelOrder,
      confirmCashierPayment,
      advanceOrderStatus,
      recallLastServedOrder,
      revertServedOrder,
      toggleOrderLineChecked,
      toggleDishSoldOut,
      setCategorySoldOut,
      verifyEmailCode,
      verifyMagicLink,
      signOut,
      deleteAccount,
      updateProfile,
      toggleFavorite,
      claimGuestHistory,
      createReservation,
      cancelReservation,
      joinWaitlist,
    },
    actions: {
      requestEmailMagicCode,
      signInWithGoogle,
      generateStripeInvoice,
    },
  };
}

export function useConvexOrderByTicketCode(
  ticketCode: string,
  auth?: OrderLookupAuth,
) {
  return useQuery(convexStoreRefs.orders.getOrderByTicketCode, {
    ticketCode,
    trackingToken: auth?.trackingToken,
    dinerToken: auth?.dinerToken,
    sessionToken: auth?.sessionToken,
  });
}

export function useConvexCheckoutReturnStatus(
  paymentIntentId: string | null,
  auth?: CheckoutReturnStatusAuth,
) {
  return useQuery(
    convexStoreRefs.orders.getCheckoutReturnStatus,
    paymentIntentId && paymentIntentId.startsWith("pi_")
      ? {
          paymentIntentId,
          clientSecret: auth?.clientSecret,
          sessionToken: auth?.sessionToken,
          dinerToken: auth?.dinerToken,
        }
      : "skip",
  );
}

export function useConvexCashierBackend(sessionToken: string | null) {
  const tokenArg = sessionToken ? { sessionToken } : "skip";
  const ordersPayload = useQuery(
    convexStoreRefs.orders.listCashierOrders,
    tokenArg,
  );
  const reservations = useQuery(
    convexStoreRefs.reservations.listAllReservations,
    tokenArg,
  );
  const clockMinute = useClockMinute();
  const floorTables = useLastDefined(
    useQuery(convexStoreRefs.tables.listFloorTables, {
      sessionToken: sessionToken ?? undefined,
      clockMinute,
    }),
    sessionToken ?? "",
  );
  const updateReservationStatus = useMutation(
    convexStoreRefs.reservations.updateReservationStatus,
  );
  const forceCloseTableSession = useMutation(
    convexStoreRefs.tables.forceCloseTableSession,
  );
  const removeLeftGuestItem = useMutation(
    convexStoreRefs.cashierOrders.removeLeftGuestItem,
  );
  return {
    ordersPayload,
    reservations,
    floorTables,
    updateReservationStatus,
    forceCloseTableSession,
    removeLeftGuestItem,
  };
}

export function useConvexAdminBackend(sessionToken: string | null) {
  const tokenArg = sessionToken ? { sessionToken } : "skip";
  const remoteDishes = useQuery(
    convexMenuItemsRefs.listAllMenuItemsAdmin,
    tokenArg,
  );
  const remoteMembers = useQuery(
    convexAdminRefs.listStaffAndMembers,
    tokenArg,
  );
  const remoteOrders = useQuery(
    convexStoreRefs.orders.listAllOrdersAdmin,
    tokenArg,
  );
  const remoteReservations = useQuery(
    convexStoreRefs.reservations.listAllReservations,
    tokenArg,
  );
  const remoteAuditLogs = useQuery(convexAdminRefs.listAuditLogs, tokenArg);
  const clockMinute = useClockMinute();
  const remoteTables = useLastDefined(
    useQuery(convexStoreRefs.tables.listFloorTables, {
      sessionToken: sessionToken ?? undefined,
      clockMinute,
    }),
    sessionToken ?? "",
  );

  const createDish = useMutation(convexMenuItemsRefs.createDish);
  const updateDish = useMutation(convexMenuItemsRefs.updateDish);
  const archiveDish = useMutation(convexMenuItemsRefs.archiveDish);
  const updateTablePerk = useMutation(convexMenuItemsRefs.updateTablePerk);
  const restoreDish = useMutation(convexMenuItemsRefs.restoreDish);
  const generateImageUploadUrl = useMutation(
    convexMenuItemsRefs.generateImageUploadUrl,
  );
  const uploadDishImage = useCallback(
    async (authToken: string, blob: Blob): Promise<string | null> => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
      try {
        const { uploadUrl } = await generateImageUploadUrl({
          sessionToken: authToken,
        });
        const response = await fetch(uploadUrl, {
          method: "POST",
          headers: { "Content-Type": blob.type || "image/webp" },
          body: blob,
          signal: controller.signal,
        });
        if (!response.ok) {
          return null;
        }
        const json = (await response.json()) as { readonly storageId?: string };
        return json.storageId ?? null;
      } catch {
        return null;
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    [generateImageUploadUrl],
  );
  const setMemberRole = useMutation(convexAdminRefs.setMemberRole);
  const deleteMemberAccount = useMutation(
    convexAdminRefs.deleteMemberAccount,
  );
  const inviteStaffMember = useMutation(convexAdminRefs.inviteStaffMember);
  const revokeMemberSessions = useMutation(
    convexAdminRefs.revokeMemberSessions,
  );
  const updateReservationStatus = useMutation(
    convexStoreRefs.reservations.updateReservationStatus,
  );
  const adminDeleteReservation = useMutation(
    convexStoreRefs.reservations.adminDeleteReservation,
  );
  const forceCloseTableSession = useMutation(
    convexStoreRefs.tables.forceCloseTableSession,
  );
  const confirmCashierPayment = useMutation(
    convexStoreRefs.orders.confirmCashierPayment,
  );
  const adminSetOrderStatus = useMutation(
    convexStoreRefs.orders.adminSetOrderStatus,
  );
  const adminDeleteOrder = useMutation(convexStoreRefs.orders.adminDeleteOrder);

  return {
    remoteDishes,
    remoteMembers,
    remoteOrders,
    remoteReservations,
    remoteAuditLogs,
    remoteTables,
    createDish,
    updateDish,
    archiveDish,
    restoreDish,
    updateTablePerk,
    uploadDishImage,
    setMemberRole,
    deleteMemberAccount,
    inviteStaffMember,
    revokeMemberSessions,
    updateReservationStatus,
    adminDeleteReservation,
    forceCloseTableSession,
    confirmCashierPayment,
    adminSetOrderStatus,
    adminDeleteOrder,
  };
}

export function useConvexPaymentsBackend() {
  const createCartPaymentIntent = useAction(
    convexStripeRefs.createCartPaymentIntent,
  );
  const createOrderPaymentIntent = useAction(
    convexStripeRefs.createOrderPaymentIntent,
  );
  const finalizeStripePayment = useAction(
    convexStripeRefs.finalizeStripePayment,
  );
  const renewCheckoutClaim = useMutation(convexStripeRefs.renewCheckoutClaim);
  const releaseCheckoutClaim = useMutation(
    convexStripeRefs.releaseCheckoutClaim,
  );

  return {
    createCartPaymentIntent,
    createOrderPaymentIntent,
    finalizeStripePayment,
    renewCheckoutClaim,
    releaseCheckoutClaim,
  };
}

export function useConvexReviewSummaries() {
  return useQuery(convexReviewsRefs.listSummaries, {});
}

export function useConvexDishReviews(
  dishId: string,
  sessionToken?: string,
) {
  const data = useQuery(convexReviewsRefs.listByDish, {
    dishId,
    sessionToken,
  });
  const submitReview = useMutation(convexReviewsRefs.submitReview);
  const deleteOwnReview = useMutation(convexReviewsRefs.deleteOwnReview);

  return {
    data,
    submitReview,
    deleteOwnReview,
  };
}

export function useConvexSlotAvailability(
  params: SlotAvailabilityQueryParams | null,
) {
  return useQuery(
    convexStoreRefs.reservations.checkSlotAvailability,
    params ?? "skip",
  );
}

export function useConvexReservationManage(token: string) {
  const clockMinute = useClockMinute();
  const reservation = useLastDefined(
    useQuery(
      convexStoreRefs.reservations.getReservationByToken,
      token.trim().length > 0 ? { token: token.trim(), clockMinute } : "skip",
    ),
    token.trim(),
  );
  const updateReservation = useMutation(
    convexStoreRefs.reservations.updateReservationByToken,
  );
  const cancelReservation = useMutation(
    convexStoreRefs.reservations.cancelReservationByToken,
  );

  return {
    reservation,
    updateReservation,
    cancelReservation,
  };
}
