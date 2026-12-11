/** Primary reactive KraveStore provider bridging Convex subscriptions and UI actions. */
import { openTableRefusal } from "@/app/store/open-table-result";
import { buildOrderAttemptSignature } from "@/app/store/order-attempt-signature";
import { useFollowVisit } from "@/app/store/use-follow-visit";
import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAppAppearance } from "@/app/locale-context";
import { toast } from "@/components/ui/toast";
import {
  findDishInList,
  getOrCreateClientDinerId,
  mapMenuItemToDish,
  mapOrderDoc,
  resolveModifiersForReorder,
} from "@/app/store/menu-helpers";
import {
  computeCartItemLinePiasters,
  computeCartItemUnitPiasters,
  generatePin,
  isCartItemOwnedByCurrentDiner,
  KraveStoreContext,
} from "@/app/store/cart-math";
import { buildFloorTableInfos } from "@/app/store/floor-table-mapping";
import { dietaryNotesForLines, extractOrderAllergyAlert } from "@/domain/allergies";
import { useBackendMode, useStoreBackend } from "@/data/api";
import type { DishCategoryId, MenuDish } from "@/data/catalog/menu-catalog";
import type { TablePerkConfig } from "@/domain/table-perk";
import { FLOOR_TABLES } from "@/data/offline/local-fallback-store";
import {
  computeCheckBreakdownPiasters,
  type AccountPreferencesPatch,
  type AddToCartInput,
  type AuthActionResult,
  type AuthPortal,
  type AvatarStyle,
  type BackendMode,
  type CartModifierSelection,
  type CheckBreakdownPiasters,
  type CreateReservationInput,
  type EmailCodeRequestResult,
  type FireOrderOptions,
  type FloorTableInfo,
  type JoinTableResult,
  type KdsOrderItemSummary,
  type KdsOrderStatus,
  type KitchenOrder,
  type KitchenOrderItem,
  type MemberGender,
  type MemberRole,
  type PaidNowInput,
  type PaymentChannel,
  type PaymentMethod,
  type ProfileUpdateResult,
  type ReservationActionResult,
  type ReservationOccasion,
  type ReservationStatus,
  type SeatingPreference,
  type SharedCartItem,
  type SlotSuggestionItem,
  type StripeInvoiceActionResult,
  type TableDiner,
  type TableReservation,
  type TableSessionState,
  type TableZone,
  type TipPercent,
  type UserAccount,
} from "@/domain/contracts";

export {
  computeCheckBreakdownPiasters,
  FLOOR_TABLES,
  mapOrderDoc,
  type AccountPreferencesPatch,
  type AddToCartInput,
  type AuthActionResult,
  type AuthPortal,
  type AvatarStyle,
  type BackendMode,
  type CartModifierSelection,
  type CheckBreakdownPiasters,
  type CreateReservationInput,
  type EmailCodeRequestResult,
  type FireOrderOptions,
  type FloorTableInfo,
  type JoinTableResult,
  type KdsOrderItemSummary,
  type KdsOrderStatus,
  type KitchenOrder,
  type KitchenOrderItem,
  type MemberGender,
  type MemberRole,
  type PaidNowInput,
  type PaymentChannel,
  type PaymentMethod,
  type ProfileUpdateResult,
  type ReservationActionResult,
  type ReservationOccasion,
  type ReservationStatus,
  type SeatingPreference,
  type SharedCartItem,
  type SlotSuggestionItem,
  type StripeInvoiceActionResult,
  type TableDiner,
  type TableReservation,
  type TableSessionState,
  type TableZone,
  type TipPercent,
  type UserAccount,
};

import {
  ACTIVE_TABLE_KEY,
  AUTH_SESSION_TOKEN_KEY,
  GUEST_FAVORITES_KEY,
  MY_TICKET_CODES_KEY,
  ORDER_TRACKING_TOKENS_KEY,
  readMyTicketCodes,
  readOrderTrackingTokens,
  readTableDinerTokens,
  TABLE_DINER_TOKENS_KEY,
  writeOrderTrackingTokens,
  writeTableDinerTokens,
  type ConfirmCashierPaymentResult,
  type FireOrderResult,
  type KdsAdvanceResult,
  type KraveStoreContextValue, type OpenTableResult,
} from "@/app/store/types";
import { useConvexCartActions } from "@/app/store/use-convex-cart-actions";
import { useClaimGuestHistory } from "@/app/store/use-claim-guest-history";
import { useTableVisitActions } from "@/app/store/use-table-visit-actions";

export {
  computeCartItemLinePiasters,
  computeCartItemUnitPiasters,
  isCartItemOwnedByCurrentDiner,
};

export type { FireOrderResult };

function ConvexStoreProvider({ children }: { readonly children: ReactNode }) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const dinerId = useMemo(() => getOrCreateClientDinerId(), []);
  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(AUTH_SESSION_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [activeTableNumber, setActiveTableNumber] = useState<string>(() => {
    try {
      return window.localStorage.getItem(ACTIVE_TABLE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [tableDinerTokens, setTableDinerTokens] = useState<
    Record<string, string>
  >(() => readTableDinerTokens());
  const [orderTrackingTokens, setOrderTrackingTokens] = useState<
    Record<string, string>
  >(() => readOrderTrackingTokens());
  const [myTicketCodes, setMyTicketCodes] = useState<Array<string>>(() =>
    readMyTicketCodes(),
  );
  const activeDinerToken = activeTableNumber
    ? (tableDinerTokens[activeTableNumber] ?? null)
    : null;

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === AUTH_SESSION_TOKEN_KEY) {
        setSessionToken(event.newValue);
      } else if (event.key === ACTIVE_TABLE_KEY) {
        setActiveTableNumber(event.newValue ?? "");
      } else if (event.key === TABLE_DINER_TOKENS_KEY) {
        setTableDinerTokens(readTableDinerTokens());
      } else if (event.key === ORDER_TRACKING_TOKENS_KEY) {
        setOrderTrackingTokens(readOrderTrackingTokens());
      } else if (event.key === MY_TICKET_CODES_KEY) {
        setMyTicketCodes(readMyTicketCodes());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const [guestFavorites, setGuestFavorites] = useState<Array<string>>(() => {
    try {
      const raw = window.localStorage.getItem(GUEST_FAVORITES_KEY);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as Array<string>) : [];
    } catch {
      return [];
    }
  });
  const [localPreTableCart, setLocalPreTableCart] = useState<
    Array<SharedCartItem>
  >([]);
  const [waitlistEmail, setWaitlistEmail] = useState<string | null>(null);

  const trackingTokenEntries = useMemo(
    () =>
      Object.entries(orderTrackingTokens)
        .slice(0, 20)
        .map(([ticketCode, trackingToken]) => ({ ticketCode, trackingToken })),
    [orderTrackingTokens],
  );

  const {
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
      openTableSession: mOpenTable,
      joinTableSession: mJoinTable,
      leaveTableSession: mLeaveTable,
      confirmStillAtTable: mConfirmStillAtTable,
      announceTableLeaving: mAnnounceTableLeaving, extendTableVisit: mExtendTableVisit,
      removeEmptySeat: mRemoveEmptySeat,
      addCartItem: mAddCartItem,
      updateCartItemQty: mUpdateCartQty,
      removeCartItem: mRemoveCartItem,
      clearMyCartItems: mClearMyCart,
      toggleCartItemShared: mToggleShared,
      placeOrder: mPlaceOrder,
      cancelOrder: mCancelOrder,
      confirmCashierPayment: mConfirmCashier,
      advanceOrderStatus: mAdvanceOrder,
      recallLastServedOrder: mRecallLast,
      revertServedOrder: mRevertServed,
      toggleOrderLineChecked: mToggleOrderLine,
      toggleDishSoldOut: mToggleSoldOut,
      setCategorySoldOut: mSetCategorySoldOut,
      verifyEmailCode: mVerifyEmailCode,
      verifyMagicLink: mVerifyMagicLink,
      signOut: mSignOut,
      deleteAccount: mDeleteAccount,
      updateProfile: mUpdateProfile,
      toggleFavorite: mToggleFavorite,
      claimGuestHistory: mClaimGuestHistory,
      createReservation: mCreateReservation,
      cancelReservation: mCancelReservation,
      joinWaitlist: mJoinWaitlist,
    },
    actions: {
      requestEmailMagicCode: aRequestEmailCode,
      signInWithGoogle: aSignInWithGoogle,
      generateStripeInvoice: aGenerateStripeInvoice,
    },
  } = useStoreBackend({
    activeTableNumber,
    dinerId,
    dinerToken: activeDinerToken,
    sessionToken,
    myTicketCodes,
    trackingTokens: trackingTokenEntries,
  });

  const isHydratingMenu = remoteMenu === undefined;
  const menuDishes = useMemo<ReadonlyArray<MenuDish>>(
    () => (remoteMenu ? remoteMenu.map(mapMenuItemToDish) : []),
    [remoteMenu],
  );

  const soldOutIds = useMemo<ReadonlyArray<string>>(
    () => menuDishes.filter((dish) => dish.soldOut).map((dish) => dish.id),
    [menuDishes],
  );

  const account: UserAccount | null = useMemo(() => {
    if (!remoteMember) {
      return null;
    }
    return {
      id: remoteMember.id,
      name: remoteMember.name,
      firstName: remoteMember.firstName,
      lastName: remoteMember.lastName,
      email: remoteMember.email,
      phone: remoteMember.phone,
      gender: remoteMember.gender,
      birthday: remoteMember.birthday,
      avatarId: remoteMember.avatarId,
      avatarStyle: remoteMember.avatarStyle ?? "face",
      avatarImageUrl: remoteMember.avatarImageUrl,
      dietaryNote: remoteMember.dietaryNote,
      role: remoteMember.role ?? "customer",
      joinedAtIso: remoteMember.joinedAtIso,
    };
  }, [remoteMember]);

  const clearSyncedGuestFavorites = useCallback(() => {
    setGuestFavorites([]);
    try {
      window.localStorage.removeItem(GUEST_FAVORITES_KEY);
    } catch {
    }
  }, []);

  const hasActiveSeatToken = Boolean(
    remoteActiveSession?.session._id && activeDinerToken,
  );

  useClaimGuestHistory({
    sessionToken,
    memberId: remoteMember?.id ?? null,
    activeSessionId: remoteActiveSession?.session._id,
    activeDinerToken,
    hasUnlinkedActiveSeat: hasActiveSeatToken,
    trackingTokenEntries,
    guestFavorites,
    onClearGuestFavorites: clearSyncedGuestFavorites,
    claimGuestHistory: mClaimGuestHistory,
  });

  const favoriteDishIds: ReadonlyArray<string> = useMemo(
    () => (remoteMember ? remoteMember.favoriteDishIds : guestFavorites),
    [guestFavorites, remoteMember],
  );

  const floorTables: ReadonlyArray<FloorTableInfo> = useMemo(
    () => buildFloorTableInfos(remoteTables, remoteActiveSession, dinerId),
    [dinerId, remoteActiveSession, remoteTables],
  );

  const session: TableSessionState = useMemo(() => {
    if (!activeTableNumber || !remoteActiveSession) {
      return {
        isJoined: false,
        tableNumber: "",
        pin: "",
        guestName: account?.name ?? "",
        guestAvatarId: account?.avatarId ?? 0,
        diners: [],
      };
    }
    const diners: Array<TableDiner> = remoteActiveSession.session.diners.map(
      (d) => ({
        id: d.id,
        name: d.name,
        avatarId: d.avatarId,
        avatarStyle: d.avatarStyle,
        avatarImageUrl: d.avatarImageUrl,
        dietaryNote: d.dietaryNote,
        isYou: Boolean(d.isYou) || d.id === dinerId,
        seatInUse: d.seatInUse,
      }),
    );
    const me = diners.find((d) => d.isYou);
    return {
      isJoined: Boolean(me),
      tableNumber: remoteActiveSession.session.tableNumber,
      pin: remoteActiveSession.session.pin,
      guestName: me?.name ?? account?.name ?? "",
      guestAvatarId: me?.avatarId ?? account?.avatarId ?? 0,
      diners,
    };
  }, [account, activeTableNumber, dinerId, remoteActiveSession]);

  const cart: ReadonlyArray<SharedCartItem> = useMemo(() => {
    if (!session.isJoined || !remoteActiveSession) {
      return localPreTableCart;
    }
    return remoteActiveSession.items.map((item) => ({
      lineId: item._id,
      dishId: item.dishId,
      dishSlug: item.dishSlug,
      nameEn: item.nameEn,
      nameAr: item.nameAr,
      image: item.image,
      station: item.station,
      basePiasters: item.basePiasters,
      requiredOption: item.requiredOption,
      extras: item.extras,
      note: item.note,
      quantity: item.quantity,
      ownerDinerId: item.ownerDinerId,
      ownerName: item.ownerName,
      ownerAvatarId: item.ownerAvatarId,
      sharedWithTable: item.sharedWithTable,
      removalRequest: item.removalRequest,
    }));
  }, [localPreTableCart, remoteActiveSession, session.isJoined]);

  const myTicketSet = useMemo(() => new Set(myTicketCodes), [myTicketCodes]);

  const orders: ReadonlyArray<KitchenOrder> = useMemo(
    () =>
      (remoteMyOrders ?? [])
        .map((doc) => mapOrderDoc(doc, myTicketSet))
        .toSorted((a, b) => b.createdAtMs - a.createdAtMs),
    [myTicketSet, remoteMyOrders],
  );

  const tablePerk: TablePerkConfig | null = remoteTablePerk ?? null;
  const perkSessionId = remoteActiveSession?.session._id;
  const tableSessionOrders = useMemo<ReadonlyArray<KitchenOrder>>(
    () =>
      perkSessionId
        ? orders.filter((order) => order.sessionId === perkSessionId)
        : [],
    [perkSessionId, orders],
  );

  const pendingCashierHolds: ReadonlyArray<KitchenOrder> = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.paymentStatus !== "paid" && order.status !== "cancelled",
      ),
    [orders],
  );

  const persistTableDinerToken = useCallback(
    (tableNum: string, token: string | null) => {
      setTableDinerTokens((prev) => {
        const next = { ...prev };
        if (token) {
          next[tableNum] = token;
        } else {
          delete next[tableNum];
        }
        writeTableDinerTokens(next);
        return next;
      });
    },
    [],
  );

  const reservations: ReadonlyArray<TableReservation> = useMemo(
    () =>
      (remoteReservations ?? []).map((r) => ({
        id: r.code,
        name: r.name,
        phone: r.phone,
        email: r.email,
        date: r.date,
        time: r.time,
        guests: r.guests,
        status: r.status,
        assignedTableNumbers: r.assignedTableNumbers,
        assignedZone: r.assignedZone,
        seatingZone: r.seatingZone,
        occasion: r.occasion,
        specialRequest: r.specialRequest,
        startMs: r.startMs,
        endMs: r.endMs,
        graceExpiresAtMs: r.graceExpiresAtMs,
        seatingDurationMinutes: r.seatingDurationMinutes,
        manageToken: r.manageToken,
        createdAtMs: r.createdAtMs,
      })),
    [remoteReservations],
  );

  const persistActiveTable = useCallback((tableNum: string) => {
    setActiveTableNumber(tableNum);
    try {
      if (tableNum) {
        window.localStorage.setItem(ACTIVE_TABLE_KEY, tableNum);
      } else {
        window.localStorage.removeItem(ACTIVE_TABLE_KEY);
      }
    } catch {
    }
  }, []);

  const tableStillOccupied = useCallback(
    (num: string) => floorTables.some((t) => t.number === num && t.occupied),
    [floorTables],
  );
  useFollowVisit({
    activeTableNumber,
    visitTableNumber: remoteActiveSession === undefined ? undefined : (remoteActiveSession?.session.tableNumber ?? null),
    dinerToken: activeDinerToken,
    tableStillOccupied,
    isAr,
    persistActiveTable,
    persistTableDinerToken,
  });

  const rememberTicketCode = useCallback(
    (code: string, trackingToken?: string) => {
      const normalized = code.trim().toUpperCase();
      if (!normalized) {
        return;
      }
      setMyTicketCodes((prev) => {
        const next = [normalized, ...prev.filter((c) => c !== normalized)].slice(0, 20);
        try {
          window.localStorage.setItem(MY_TICKET_CODES_KEY, JSON.stringify(next));
        } catch {
        }
        return next;
      });
      if (trackingToken?.trim()) {
        setOrderTrackingTokens((prev) => {
          const next = { ...prev, [normalized]: trackingToken.trim() };
          writeOrderTrackingTokens(next);
          return next;
        });
      }
    },
    [],
  );

  const getOrderTrackingToken = useCallback(
    (ticketCode: string): string | undefined =>
      orderTrackingTokens[ticketCode.trim().toUpperCase()],
    [orderTrackingTokens],
  );

  const cartMutations = useMemo(
    () => ({
      addCartItem: mAddCartItem,
      updateCartItemQty: mUpdateCartQty,
      removeCartItem: mRemoveCartItem,
      clearMyCartItems: mClearMyCart,
      toggleCartItemShared: mToggleShared,
    }),
    [mAddCartItem, mClearMyCart, mRemoveCartItem, mToggleShared, mUpdateCartQty],
  );

  const {
    syncPreTableCartToSession,
    addToCart,
    addQuickDish,
    updateCartQty,
    removeCartLine,
    toggleCartItemShared,
    duplicateCartLineForMe,
    clearCart,
    clearMyCartItems,
  } = useConvexCartActions({
    isAr,
    dinerId,
    activeDinerToken,
    sessionToken,
    activeSessionId: remoteActiveSession?.session._id,
    session,
    account,
    menuDishes,
    soldOutIds,
    cart,
    setLocalPreTableCart,
    mutations: cartMutations,
  });

  const openEmptyTable = useCallback(
    async (
      tableNumber: string,
      guestName: string,
      avatarId?: number,
      reservationCode?: string, moveBookingHere?: boolean,
    ): Promise<OpenTableResult> => {
      const freshPin = generatePin();
      const cleanedName = guestName.trim() || account?.name || "Guest";
      const resolvedAvatar = avatarId ?? account?.avatarId ?? 0;
      const result = await mOpenTable({
        tableNumber,
        dinerId,
        dinerToken: tableDinerTokens[tableNumber] ?? undefined,
        reservationCode: reservationCode?.trim() || undefined,
        moveBookingHere: moveBookingHere || undefined,
        guestName: cleanedName,
        avatarId: resolvedAvatar,
        pin: freshPin,
        sessionToken: sessionToken ?? undefined,
      });
      const refusal = openTableRefusal(result);
      if (refusal) {
        return refusal;
      }
      if (result.dinerToken) {
        persistTableDinerToken(tableNumber, result.dinerToken);
      }
      persistActiveTable(tableNumber);
      if (localPreTableCart.length > 0) {
        await syncPreTableCartToSession(
          result.sessionId,
          cleanedName,
          resolvedAvatar,
          localPreTableCart,
          result.dinerToken,
        );
      }
      return { ok: true, pin: result.pin };
    },
    [
      account?.avatarId,
      account?.name,
      dinerId,
      localPreTableCart,
      mOpenTable,
      persistActiveTable,
      persistTableDinerToken,
      sessionToken,
      syncPreTableCartToSession,
      tableDinerTokens,
    ],
  );

  const joinOccupiedTable = useCallback(
    async (
      tableNumber: string,
      pin: string,
      guestName: string,
      avatarId?: number,
    ): Promise<JoinTableResult> => {
      const cleanedName = guestName.trim() || account?.name || "Guest";
      const resolvedAvatar = avatarId ?? account?.avatarId ?? 0;
      const res = await mJoinTable({
        tableNumber,
        pin: pin.trim(),
        dinerId,
        dinerToken: tableDinerTokens[tableNumber] ?? undefined,
        guestName: cleanedName,
        avatarId: resolvedAvatar,
        sessionToken: sessionToken ?? undefined,
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: res.reason,
          retryAfterSec: res.retryAfterSec,
          attemptsRemaining: res.attemptsRemaining,
          lockoutTier: res.lockoutTier,
          tableThrottled: res.tableThrottled,
          reservedUntilLabel: res.reservedUntilLabel,
          error:
            res.reason === "table_reserved"
              ? "Table is currently reserved"
              : res.reason === "table_full"
                ? "Table is full" : res.reason === "session_ended" ? "This table's visit has ended"
                : res.reason === "diner_id_conflict"
                  ? "Session ID conflict, refresh and try again."
                  : res.reason === "rate_limited"
                    ? `Too many attempts. Try again in ${res.retryAfterSec ?? 30}s.`
                    : "PIN mismatch",
        };
      }
      const joinedTable = res.tableNumber || tableNumber;
      if (res.dinerToken) {
        persistTableDinerToken(joinedTable, res.dinerToken);
      }
      persistActiveTable(joinedTable);
      if (localPreTableCart.length > 0) {
        await syncPreTableCartToSession(
          res.sessionId,
          cleanedName,
          resolvedAvatar,
          localPreTableCart,
          res.dinerToken,
        );
      }
      return { ok: true };
    },
    [
      account?.avatarId,
      account?.name,
      dinerId,
      localPreTableCart,
      mJoinTable,
      persistActiveTable,
      persistTableDinerToken,
      sessionToken,
      syncPreTableCartToSession,
      tableDinerTokens,
    ],
  );

  const leaveTable = useCallback(async (opts?: { readonly takeOutMyDishes?: boolean }) => {
    if (!activeTableNumber) {
      persistActiveTable("");
      return { ok: true };
    }
    try {
      const res = await mLeaveTable({
        tableNumber: activeTableNumber,
        dinerId,
        dinerToken: activeDinerToken ?? undefined,
        sessionToken: sessionToken ?? undefined,
        takeOutMyDishes: opts?.takeOutMyDishes,
      });
      if (!res.ok) {
        return { ok: false, reason: res.reason, sharePiasters: res.sharePiasters, lastGuest: res.lastGuest };
      }
      persistTableDinerToken(activeTableNumber, null);
      if (remoteActiveSession?.session.tableNumber && remoteActiveSession.session.tableNumber !== activeTableNumber) {
        persistTableDinerToken(remoteActiveSession.session.tableNumber, null);
      }
      persistActiveTable("");
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }, [activeDinerToken, activeTableNumber, dinerId, mLeaveTable, persistActiveTable, persistTableDinerToken, remoteActiveSession, sessionToken]);

  const tableVisit = useTableVisitActions({
    activeSession: remoteActiveSession,
    activeTableNumber,
    activeDinerToken,
    sessionToken,
    confirmStillAtTableMutation: mConfirmStillAtTable,
    announceTableLeavingMutation: mAnnounceTableLeaving, extendTableVisitMutation: mExtendTableVisit,
  });

  const removeEmptySeat = useCallback(async (targetDinerId: string) => {
    if (!activeTableNumber) {
      return { ok: false };
    }
    try {
      const res = await mRemoveEmptySeat({ tableNumber: activeTableNumber, targetDinerId, dinerToken: activeDinerToken ?? undefined, sessionToken: sessionToken ?? undefined });
      return res.ok ? { ok: true } : { ok: false, reason: res.reason === "seat_in_use" ? ("seat_in_use" as const) : undefined };
    } catch {
      return { ok: false };
    }
  }, [activeDinerToken, activeTableNumber, mRemoveEmptySeat, sessionToken]);

  const toggleFavorite = useCallback(
    (dishId: string) => {
      if (sessionToken) {
        void mToggleFavorite({ sessionToken, dishId });
        return;
      }
      setGuestFavorites((prev) => {
        const next = prev.includes(dishId)
          ? prev.filter((id) => id !== dishId)
          : [...prev, dishId];
        try {
          window.localStorage.setItem(
            GUEST_FAVORITES_KEY,
            JSON.stringify(next),
          );
        } catch {
        }
        return next;
      });
    },
    [mToggleFavorite, sessionToken],
  );

  const toggleSoldOut = useCallback(
    (dishId: string, category?: DishCategoryId) => {
      const dish = findDishInList(menuDishes, dishId);
      const resolvedCategory = category ?? dish?.category;
      if (!resolvedCategory || !sessionToken) {
        return;
      }
      void mToggleSoldOut({
        sessionToken,
        dishId: dish?.id ?? dishId,
        category: resolvedCategory,
      }).catch(() => {
        toast.add({
          type: "error",
          title: isAr
            ? "تعذر تحديث حالة التوفر"
            : "Could not update availability",
        });
      });
    },
    [isAr, mToggleSoldOut, menuDishes, sessionToken],
  );

  const setCategorySoldOut = useCallback(
    (category: DishCategoryId | "all", soldOut: boolean): number => {
      if (!sessionToken) {
        return 0;
      }
      const targetDishes = menuDishes.filter((d) =>
        category === "all" ? true : d.category === category,
      );
      void mSetCategorySoldOut({
        sessionToken,
        dishes: targetDishes.map((d) => ({
          dishId: d.id,
          category: d.category,
        })),
        soldOut,
      }).catch(() => {
        toast.add({
          type: "error",
          title: isAr
            ? "تعذر تحديث حالة توفر القسم"
            : "Could not update category availability",
        });
      });
      return targetDishes.length;
    },
    [isAr, mSetCategorySoldOut, menuDishes, sessionToken],
  );

  const activeSessionDocId = remoteActiveSession?.session._id;
  const fireOrderInFlightRef = useRef(false);
  const pendingOrderAttemptRef = useRef<{
    readonly signature: string;
    readonly key: string;
  } | null>(null);

  const fireOrderToKitchen = useCallback(
    async (
      paymentMethod: PaymentMethod,
      paidNow?: PaidNowInput,
      options?: FireOrderOptions,
    ): Promise<FireOrderResult> => {
      if (fireOrderInFlightRef.current) {
        return { ok: false, reason: "error" };
      }
      if (cart.length === 0) {
        return { ok: false, reason: "empty" };
      }
      fireOrderInFlightRef.current = true;
      try {
        const targetDinerId =
          paymentMethod === "mine" ? (options?.targetDinerId ?? dinerId) : undefined;
        const scopedCart =
          paymentMethod === "mine"
            ? cart.filter((item) =>
                options?.targetDinerId
                  ? item.ownerDinerId === options.targetDinerId || options.coverDinerIds?.includes(item.ownerDinerId ?? "") === true
                  : isCartItemOwnedByCurrentDiner(item, session, account),
              )
            : cart;
        if (scopedCart.length === 0) {
          return { ok: false, reason: "empty" };
        }

        const menuTotal = scopedCart.reduce(
          (sum, item) => sum + computeCartItemLinePiasters(item),
          0,
        );
        const tipPercent: TipPercent =
          options?.tipPercent ?? paidNow?.tipPercent ?? 0;
        const explicitTipPiasters =
          options?.tipPiasters ?? paidNow?.tipPiasters;
        const breakdown = computeCheckBreakdownPiasters(
          menuTotal,
          tipPercent,
          explicitTipPiasters,
        );
        const allergyAlert = extractOrderAllergyAlert(
          scopedCart.map((item) => item.note),
          options?.allergyAlert,
          dietaryNotesForLines(scopedCart, session.diners, dinerId, account?.dietaryNote.trim() || undefined),
        );
        const channel =
          paidNow?.channel === "apple-pay" ||
          paidNow?.channel === "instapay" ||
          paidNow?.channel === "card"
            ? paidNow.channel
            : "cashier";

        const itemsPayload = scopedCart.map((item) => ({
          dishId: item.dishId,
          nameEn: item.nameEn,
          nameAr: item.nameAr,
          quantity: item.quantity,
          modifiersSummaryEn: [
            item.requiredOption.labelEn,
            ...item.extras.map((e) => e.labelEn),
          ].join(" · "),
          modifiersSummaryAr: [
            item.requiredOption.labelAr,
            ...item.extras.map((e) => e.labelAr),
          ].join(" · "),
          requiredOption: item.requiredOption,
          extras: [...item.extras],
          note: item.note,
          station: item.station,
          lineTotalPiasters: computeCartItemLinePiasters(item),
          ownerName: item.ownerName,
        }));

        const resolvedGuestName =
          options?.targetDinerName ?? (session.guestName || account?.name || "Guest");

        const attemptSignature = buildOrderAttemptSignature({
          tableNumber: session.tableNumber || "Counter",
          sessionId: activeSessionDocId ?? "",
          paymentMethod,
          channel,
          tipPercent: breakdown.tipPercent,
          tipPiasters: breakdown.tipPiasters,
          items: itemsPayload,
          lineIds: scopedCart.map((item) => item.lineId),
        }) + `|${options?.splitDinerIds?.join(",") ?? ""}`;
        if (pendingOrderAttemptRef.current?.signature !== attemptSignature) {
          const freshKey =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
              ? `ord_${crypto.randomUUID()}`
              : `ord_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
          pendingOrderAttemptRef.current = {
            signature: attemptSignature,
            key: freshKey,
          };
        }
        const idempotencyKey = pendingOrderAttemptRef.current.key;

        let placed: Awaited<ReturnType<typeof mPlaceOrder>>;
        try {
          placed = await mPlaceOrder({
            sessionId: activeSessionDocId,
            sessionToken: sessionToken ?? undefined,
            dinerId,
            dinerToken: activeDinerToken ?? undefined,
            targetDinerId,
            tableNumber: session.tableNumber || "Counter",
            guestName: resolvedGuestName,
            idempotencyKey,
            allergyAlert,
            tipPercent: breakdown.tipPercent,
            tipPiasters: breakdown.tipPiasters,
            paymentMethod,
            splitDinerIds: paymentMethod === "split" ? options?.splitDinerIds : undefined,
            paymentChannel: channel,
            paidSharePiasters: paidNow?.sharePiasters,
            items: itemsPayload,
          });
        } catch {
          return { ok: false, reason: "error" };
        }

        if (!placed.ok || !placed.ticketCode) {
          const reason = placed.reason === "sold_out" || placed.reason === "dish_changed" || placed.reason === "already_ordered" || placed.reason === "too_many_unpaid" || placed.reason === "split_people_changed" ? placed.reason : "error";
          if (reason !== "error" || placed.reason === "empty_order") {
            pendingOrderAttemptRef.current = null;
          }
          return {
            ok: false,
            reason,
            unavailableDishIds: placed.unavailableDishIds,
          };
        }
        pendingOrderAttemptRef.current = null;

        const finalTicketCode = placed.ticketCode;
        rememberTicketCode(finalTicketCode, placed.trackingToken);
        if (!session.isJoined) {
          setLocalPreTableCart([]);
        }

        const now = Date.now();
        const isSplitMulti = paymentMethod === "split" && session.diners.length > 1;
        return {
          ok: true,
          order: {
            id: finalTicketCode,
            sessionId: activeSessionDocId,
            memberId: account?.id,
            tableNumber: session.tableNumber || "Counter",
            guestName: resolvedGuestName,
            status: "new",
            createdAtMs: now,
            ...breakdown,
            allergyAlert,
            paymentMethod,
            paymentStatus: paidNow && !isSplitMulti ? "paid" : "unpaid",
            paidChannel: channel,
            paidSharePiasters: paidNow?.sharePiasters,
            paidAtMs: paidNow && !isSplitMulti ? now : undefined,
            placedByMe: true,
            items: itemsPayload.map((item) => ({ ...item, checkedOff: false })),
          },
        };
      } finally {
        fireOrderInFlightRef.current = false;
      }
    },
    [
      account,
      activeDinerToken,
      activeSessionDocId,
      cart,
      dinerId,
      mPlaceOrder,
      rememberTicketCode,
      session,
      sessionToken,
    ],
  );

  const payOrder = useCallback(
    (
      orderId: string,
      channel: PaymentChannel,
      sharePiasters: number,
      _tipPercent: TipPercent = 0,
    ) => {
      if (channel === "cashier" && sessionToken) {
        void mConfirmCashier({ sessionToken, ticketCode: orderId, expectedDuePiasters: sharePiasters });
      }
    },
    [mConfirmCashier, sessionToken],
  );

  const cancelOrder = useCallback(
    async (
      orderId: string,
      reason?: string,
    ): Promise<{
      readonly ok: boolean;
      readonly errorEn?: string;
      readonly errorAr?: string;
    }> => {
      try {
        return await mCancelOrder({
          ticketCode: orderId,
          reason,
          dinerId,
          dinerToken: activeDinerToken ?? undefined,
          trackingToken: getOrderTrackingToken(orderId),
          sessionId: remoteActiveSession?.session._id,
          sessionToken: sessionToken ?? undefined,
        });
      } catch {
        return {
          ok: false,
          errorEn: "Could not cancel order right now.",
          errorAr: "تعذر إلغاء الأوردر حاليا.",
        };
      }
    },
    [
      activeDinerToken,
      dinerId,
      getOrderTrackingToken,
      mCancelOrder,
      remoteActiveSession,
      sessionToken,
    ],
  );

  const confirmCashierPayment = useCallback(
    async (orderId: string, expectedDuePiasters: number): Promise<ConfirmCashierPaymentResult> => {
      if (!sessionToken) {
        return {
          ok: false,
          errorEn: "Sign in as cashier or admin first.",
          errorAr: "سجل دخول بحساب كاشير أو مدير أولا.",
        };
      }
      try {
        return await mConfirmCashier({ sessionToken, ticketCode: orderId, expectedDuePiasters });
      } catch {
        return {
          ok: false,
          errorEn: "Could not confirm payment right now.",
          errorAr: "تعذر تأكيد الدفع حاليا.",
        };
      }
    },
    [mConfirmCashier, sessionToken],
  );

  const advanceOrderStatus = useCallback(
    async (
      orderId: string,
      nextStatus: KdsOrderStatus,
    ): Promise<KdsAdvanceResult> => {
      if (!sessionToken) {
        return { ok: false };
      }
      try {
        return await mAdvanceOrder({ sessionToken, ticketCode: orderId, nextStatus });
      } catch {
        return { ok: false };
      }
    },
    [mAdvanceOrder, sessionToken],
  );

  const recallLastServedOrder = useCallback(async () => {
    if (!sessionToken) {
      return { ok: false, ticketCode: null };
    }
    return mRecallLast({ sessionToken });
  }, [mRecallLast, sessionToken]);

  const lineTogglesInFlight = useRef(new Set<string>());
  const toggleOrderLineChecked = useCallback(
    (orderId: string, lineIndex: number): Promise<KdsAdvanceResult | null> => {
      const key = `${orderId}:${lineIndex}`;
      if (!sessionToken) { return Promise.resolve({ ok: false }); }
      if (lineTogglesInFlight.current.has(key)) { return Promise.resolve(null); }
      lineTogglesInFlight.current.add(key);
      return mToggleOrderLine({ sessionToken, ticketCode: orderId, lineIndex })
        .finally(() => lineTogglesInFlight.current.delete(key));
    },
    [mToggleOrderLine, sessionToken],
  );

  const revertServedOrder = useCallback(
    async (orderId: string) => {
      if (!sessionToken) {
        return { ok: false, ticketCode: null };
      }
      return mRevertServed({ sessionToken, ticketCode: orderId });
    },
    [mRevertServed, sessionToken],
  );

  const persistSessionToken = useCallback((token: string) => {
    setSessionToken(token);
    try {
      window.localStorage.setItem(AUTH_SESSION_TOKEN_KEY, token);
    } catch {
    }
  }, []);

  const requestEmailCode = useCallback(
    async (
      email: string,
      name?: string,
      returnPath?: "/account" | "/staff",
    ): Promise<EmailCodeRequestResult> => {
      try {
        return await aRequestEmailCode({
          email,
          name: name?.trim() || undefined,
          originUrl:
            typeof window !== "undefined" ? window.location.origin : undefined,
          returnPath,
        });
      } catch {
        return {
          ok: false,
          errorEn: "Could not send a sign-in code right now. Please try again.",
          errorAr: "تعذر إرسال كود الدخول حاليا. جرب تاني.",
        };
      }
    },
    [aRequestEmailCode],
  );

  const verifyEmailCode = useCallback(
    async (
      email: string,
      code: string,
      portal?: AuthPortal,
    ): Promise<AuthActionResult> => {
      const res = await mVerifyEmailCode({
        email,
        code,
        guestFavorites,
        portal,
      });
      if (!res.ok) {
        return res;
      }
      persistSessionToken(res.sessionToken);
      return { ok: true, account: res.account };
    },
    [guestFavorites, mVerifyEmailCode, persistSessionToken],
  );

  const verifyMagicLink = useCallback(
    async (
      magicToken: string,
      portal?: AuthPortal,
    ): Promise<AuthActionResult> => {
      const res = await mVerifyMagicLink({
        magicToken,
        guestFavorites,
        portal,
      });
      if (!res.ok) {
        return res;
      }
      persistSessionToken(res.sessionToken);
      return { ok: true, account: res.account };
    },
    [guestFavorites, mVerifyMagicLink, persistSessionToken],
  );

  const signInWithGoogle = useCallback(
    async (
      idToken: string,
      portal?: AuthPortal,
    ): Promise<AuthActionResult> => {
      try {
        const res = await aSignInWithGoogle({
          idToken,
          guestFavorites,
          portal,
        });
        if (!res.ok) {
          return res;
        }
        persistSessionToken(res.sessionToken);
        return { ok: true, account: res.account };
      } catch {
        return {
          ok: false,
          errorEn: "Google sign-in failed. Please try again.",
          errorAr: "فشل تسجيل الدخول بـ Google. جرب تاني.",
        };
      }
    },
    [aSignInWithGoogle, guestFavorites, persistSessionToken],
  );

  const clearLocalUserArtifacts = useCallback(() => {
    setSessionToken(null);
    setLocalPreTableCart([]);
    setGuestFavorites([]);
    setMyTicketCodes([]);
    setOrderTrackingTokens({});
    setTableDinerTokens({});
    setWaitlistEmail(null);
    persistActiveTable("");
    try {
      window.localStorage.removeItem(AUTH_SESSION_TOKEN_KEY); window.sessionStorage.removeItem("krave-signin-code-step-v1");
      window.localStorage.removeItem(ACTIVE_TABLE_KEY);
      window.localStorage.removeItem(TABLE_DINER_TOKENS_KEY);
      window.localStorage.removeItem(ORDER_TRACKING_TOKENS_KEY);
      window.localStorage.removeItem(MY_TICKET_CODES_KEY);
      window.localStorage.removeItem(GUEST_FAVORITES_KEY);
    } catch {
    }
  }, [persistActiveTable]);

  const signOut = useCallback(() => {
    if (sessionToken) {
      void mSignOut({ sessionToken });
    }
    clearLocalUserArtifacts();
  }, [clearLocalUserArtifacts, mSignOut, sessionToken]);

  const deleteAccount = useCallback(async (): Promise<boolean> => {
    if (!sessionToken) {
      return false;
    }
    try {
      const res = await mDeleteAccount({ sessionToken });
      if (!res.ok) {
        return false;
      }
      clearLocalUserArtifacts();
      return true;
    } catch {
      return false;
    }
  }, [clearLocalUserArtifacts, mDeleteAccount, sessionToken]);

  const updateAccountPreferences = useCallback(
    async (patch: AccountPreferencesPatch): Promise<ProfileUpdateResult> => {
      if (!sessionToken) {
        return {
          ok: false,
          errorEn: "Sign in to update your profile.",
          errorAr: "سجل دخول لتحديث بيانات حسابك.",
        };
      }
      try {
        const res = await mUpdateProfile({
          sessionToken,
          name: patch.name,
          firstName: patch.firstName,
          lastName: patch.lastName,
          phone: patch.phone,
          gender: patch.gender,
          birthday: patch.birthday,
          avatarId: patch.avatarId,
          avatarStyle: patch.avatarStyle,
          avatarImageUrl: patch.avatarImageUrl,
          dietaryNote: patch.dietaryNote,
        });
        if (!res.ok) {
          return {
            ok: false,
            errorEn: res.errorEn ?? "Could not save profile changes.",
            errorAr: res.errorAr ?? "تعذر حفظ التغييرات. جرب تاني.",
          };
        }
        return { ok: true };
      } catch {
        return {
          ok: false,
          errorEn: "Could not save profile changes. Please try again.",
          errorAr: "تعذر حفظ التغييرات. جرب تاني.",
        };
      }
    },
    [mUpdateProfile, sessionToken],
  );

  const createReservation = useCallback(
    async (
      input: CreateReservationInput,
    ): Promise<ReservationActionResult> => {
      const res = await mCreateReservation({
        sessionToken: sessionToken ?? undefined,
        name: input.name,
        phone: input.phone,
        email: input.email,
        date: input.date,
        time: input.time,
        guests: input.guests,
        occasion: input.occasion,
        seatingZone: input.seatingZone,
        specialRequest: input.specialRequest,
        originUrl:
          typeof window !== "undefined" ? window.location.origin : undefined,
        locale: input.locale,
        turnstileToken: input.turnstileToken,
      });
      if (!res.ok) {
        return res;
      }
      return {
        ok: true,
        matchedPreference: res.matchedPreference,
        reservation: {
          id: res.code,
          name: input.name.trim(),
          phone: input.phone.trim(),
          email: input.email?.trim(),
          date: input.date,
          time: input.time,
          guests: input.guests,
          status: "confirmed",
          assignedTableNumbers: res.assignedTableNumbers,
          assignedZone: res.assignedZone,
          seatingZone: res.seatingZone,
          occasion: res.occasion,
          specialRequest: res.specialRequest,
          startMs: res.startMs,
          endMs: res.endMs,
          graceExpiresAtMs: res.graceExpiresAtMs,
          seatingDurationMinutes: res.seatingDurationMinutes,
          manageToken: res.manageToken,
          createdAtMs: res.createdAtMs,
        },
      };
    },
    [mCreateReservation, sessionToken],
  );

  const joinWaitlist = useCallback(
    async (
      email: string,
      turnstileToken?: string,
    ): Promise<{ readonly ok: boolean; readonly alreadyJoined: boolean }> => {
      const res = await mJoinWaitlist({ email, turnstileToken });
      if (res.ok) {
        setWaitlistEmail(email.trim().toLowerCase());
      }
      return { ok: res.ok, alreadyJoined: Boolean(res.alreadyJoined) };
    },
    [mJoinWaitlist],
  );

  const cancelReservation = useCallback(
    async (code: string): Promise<boolean> => {
      const res = await mCancelReservation({
        sessionToken: sessionToken ?? undefined,
        code,
        originUrl:
          typeof window !== "undefined" ? window.location.origin : undefined,
      });
      return res.ok;
    },
    [mCancelReservation, sessionToken],
  );

  const generateStripeInvoice = useCallback(
    async (
      ticketCode: string,
      customerEmail?: string,
      auth?: {
        readonly sessionToken?: string;
        readonly dinerId?: string;
        readonly dinerToken?: string;
        readonly trackingToken?: string;
        readonly sessionId?: string;
      },
    ): Promise<StripeInvoiceActionResult> => {
      try {
        return await aGenerateStripeInvoice({
          ticketCode,
          customerEmail: customerEmail ?? account?.email,
          sessionToken: auth?.sessionToken ?? sessionToken ?? undefined,
          dinerId: auth?.dinerId ?? dinerId,
          dinerToken: auth?.dinerToken ?? activeDinerToken ?? undefined,
          trackingToken:
            auth?.trackingToken ?? getOrderTrackingToken(ticketCode),
          sessionId: auth?.sessionId ?? activeSessionDocId ?? undefined,
        });
      } catch {
        return {
          ok: false,
          errorEn: "Could not reach Stripe invoicing. Please try again.",
          errorAr: "تعذر الاتصال بخدمة الفواتير حاليا. جرب تاني.",
        };
      }
    },
    [
      aGenerateStripeInvoice,
      account,
      activeDinerToken,
      activeSessionDocId,
      dinerId,
      getOrderTrackingToken,
      sessionToken,
    ],
  );

  const reorderFromOrder = useCallback(
    (orderId: string): number => {
      const target = orders.find((o) => o.id === orderId);
      if (!target) {
        return 0;
      }
      const soldOutSet = new Set(soldOutIds);
      let addedCount = 0;
      for (const item of target.items) {
        if (item.complimentary || soldOutSet.has(item.dishId)) {
          continue;
        }
        const dish = findDishInList(menuDishes, item.dishId);
        if (!dish) {
          continue;
        }
        const resolved = resolveModifiersForReorder(dish, item);
        if (!resolved) {
          continue;
        }
        addToCart({
          dishId: dish.id,
          requiredOption: resolved.requiredOption,
          extras: resolved.extras,
          note: item.note,
          quantity: item.quantity,
        });
        addedCount += item.quantity;
      }
      return addedCount;
    },
    [addToCart, menuDishes, orders, soldOutIds],
  );

  const cartItemCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );
  const cartTotalPiasters = useMemo(
    () =>
      cart.reduce((sum, item) => sum + computeCartItemLinePiasters(item), 0),
    [cart],
  );

  const isHydratingTables = remoteTables === undefined;
  const isHydratingOrders = remoteMyOrders === undefined;
  const isHydratingAccount = Boolean(sessionToken) && remoteMember === undefined;
  const activeSessionId = remoteActiveSession?.session._id ?? null;

  const value = useMemo<KraveStoreContextValue>(
    () => ({
      backendMode: "convex",
      dinerId,
      activeDinerToken,
      activeSessionId,
      authSessionToken: sessionToken,
      isHydratingMenu,
      isHydratingTables,
      isHydratingOrders,
      isHydratingAccount,
      menuDishes,
      tablePerk,
      tableSessionOrders,
      floorTables,
      session,
      cart,
      cartItemCount,
      cartTotalPiasters,
      soldOutIds,
      favoriteDishIds,
      orders,
      pendingCashierHolds,
      account,
      reservations,
      waitlistEmail,
      openEmptyTable,
      joinOccupiedTable,
      leaveTable,
      ...tableVisit,
      removeEmptySeat,
      addToCart,
      addQuickDish,
      updateCartQty,
      removeCartLine,
      toggleCartItemShared,
      duplicateCartLineForMe,
      clearCart,
      clearMyCartItems,
      toggleFavorite,
      toggleSoldOut,
      setCategorySoldOut,
      fireOrderToKitchen,
      payOrder,
      cancelOrder,
      confirmCashierPayment,
      advanceOrderStatus,
      recallLastServedOrder,
      revertServedOrder,
      toggleOrderLineChecked,
      requestEmailCode,
      verifyEmailCode,
      verifyMagicLink,
      signInWithGoogle,
      signOut,
      deleteAccount,
      updateAccountPreferences,
      createReservation,
      cancelReservation,
      joinWaitlist,
      reorderFromOrder,
      rememberTicketCode,
      getOrderTrackingToken,
      generateStripeInvoice,
    }),
    [
      dinerId,
      activeDinerToken,
      activeSessionId,
      sessionToken,
      isHydratingMenu,
      isHydratingTables,
      isHydratingOrders,
      isHydratingAccount,
      menuDishes,
      tablePerk,
      tableSessionOrders,
      floorTables,
      session,
      cart,
      cartItemCount,
      cartTotalPiasters,
      soldOutIds,
      favoriteDishIds,
      orders,
      pendingCashierHolds,
      account,
      reservations,
      waitlistEmail,
      openEmptyTable,
      joinOccupiedTable,
      leaveTable,
      tableVisit,
      removeEmptySeat,
      addToCart,
      addQuickDish,
      updateCartQty,
      removeCartLine,
      toggleCartItemShared,
      duplicateCartLineForMe,
      clearCart,
      clearMyCartItems,
      toggleFavorite,
      toggleSoldOut,
      setCategorySoldOut,
      fireOrderToKitchen,
      payOrder,
      cancelOrder,
      confirmCashierPayment,
      advanceOrderStatus,
      recallLastServedOrder,
      revertServedOrder,
      toggleOrderLineChecked,
      requestEmailCode,
      verifyEmailCode,
      verifyMagicLink,
      signInWithGoogle,
      signOut,
      deleteAccount,
      updateAccountPreferences,
      createReservation,
      cancelReservation,
      joinWaitlist,
      reorderFromOrder,
      rememberTicketCode,
      getOrderTrackingToken,
      generateStripeInvoice,
    ],
  );

  return (
    <KraveStoreContext.Provider value={value}>
      {children}
    </KraveStoreContext.Provider>
  );
}

const LazyLocalStoreProvider = lazy(
  () => import("@/app/store/LocalStoreProvider"),
);

export function KraveStoreProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const { isRemoteActive } = useBackendMode();
  if (isRemoteActive) {
    return <ConvexStoreProvider>{children}</ConvexStoreProvider>;
  }
  return (
    <Suspense fallback={null}>
      <LazyLocalStoreProvider>{children}</LazyLocalStoreProvider>
    </Suspense>
  );
}

export function useKraveStore(): KraveStoreContextValue {
  const context = useContext(KraveStoreContext);
  if (!context) {
    throw new Error("useKraveStore must be used within KraveStoreProvider.");
  }
  return context;
}
