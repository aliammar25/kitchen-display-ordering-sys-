/** Lazy-loaded offline/localStorage implementation of KraveStore for local demo mode. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  findDishInList,
  getOrCreateClientDinerId,
  loadLocalMenuDishes,
  readLocalUsers,
  resolveModifiersForReorder,
  saveLocalMenuDishes,
  writeLocalUsers,
} from "@/app/store/menu-helpers";
import {
  computeCartItemLinePiasters,
  generatePin,
  isCartItemOwnedByCurrentDiner,
  KraveStoreContext,
} from "@/app/store/cart-math";
import type {
  ConfirmCashierPaymentResult,
  FireOrderResult,
  KdsAdvanceResult,
  KraveStoreContextValue, OpenTableResult,
} from "@/app/store/types";
import { dietaryNotesForLines, extractOrderAllergyAlert } from "@/domain/allergies";
import { isReservationHoldingNow } from "@/domain/table-hold";
import {
  applyKdsLineToggle,
  applyKdsServedRevert,
  applyKdsStatusAdvance,
  pickLatestServedOrder,
} from "@/app/store/local-kds-order-state";
import { cancelLocalOrder, joinOccupiedTableState } from "@/app/store/local-session-state";
import { isDishUnavailableInCatalog } from "@/features/menu/cart-availability";
import {
  buildLocalReservation,
  computeLocalFloorTables,
  computeUpdatedLocalReservation,
} from "@/data/offline/local-reservations";
import { useKraveRepository } from "@/data/api";
import type { DishCategoryId, MenuDish } from "@/data/catalog/menu-catalog";
import {
  computeCheckBreakdownPiasters,
  type AccountPreferencesPatch,
  type AddToCartInput,
  type AuthActionResult,
  type CreateReservationInput,
  type EmailCodeRequestResult,
  type FireOrderOptions,
  type FloorTableInfo,
  type JoinTableResult,
  type KdsOrderStatus,
  type KitchenOrder,
  type PaidNowInput,
  type PaymentChannel,
  type PaymentMethod,
  type PersistedState,
  type ProfileUpdateResult,
  type ReservationActionResult,
  type ReservationOccasion,
  type ReservationStatus,
  type SeatingPreference,
  type SharedCartItem,
  type StripeInvoiceActionResult,
  type TableDiner,
  type TipPercent,
} from "@/domain/contracts";
import { localVisitKey, useLocalTablePerk } from "@/app/store/useLocalTablePerk";

export function LocalStoreProvider({ children }: { readonly children: ReactNode }) {
  const repository = useKraveRepository();
  const dinerId = useMemo(() => getOrCreateClientDinerId(), []);
  const [state, setState] = useState<PersistedState>(() =>
    repository.loadState(),
  );
  const [allLocalMenuDishes, setAllLocalMenuDishes] = useState<Array<MenuDish>>(
    () => loadLocalMenuDishes(),
  );
  const stateRef = useRef<PersistedState>(state);
  const menuDishes = useMemo<ReadonlyArray<MenuDish>>(
    () => allLocalMenuDishes.filter((d) => !d.isArchived),
    [allLocalMenuDishes],
  );
  const { tablePerk, tableSessionOrders, perkLinesFor, setTablePerk } = useLocalTablePerk({ dishes: allLocalMenuDishes, soldOutIds: state.soldOutIds, session: state.session, orders: state.orders });

  const commitState = useCallback(
    (updater: (prev: PersistedState) => PersistedState) => {
      const next = updater(stateRef.current);
      stateRef.current = next;
      setState(next);
    },
    [],
  );

  useEffect(() => {
    stateRef.current = state;
    repository.saveState(state);
  }, [repository, state]);

  const [localNowMs, setLocalNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setLocalNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const floorTables = useMemo<ReadonlyArray<FloorTableInfo>>(
    () => computeLocalFloorTables(state.reservations, state.session, localNowMs),
    [localNowMs, state.reservations, state.session],
  );

  const openEmptyTable = useCallback(
    async (
      tableNumber: string,
      guestName: string,
      avatarId?: number,
      reservationCode?: string, _moveBookingHere?: boolean,
    ): Promise<OpenTableResult> => {
      const targetTable = floorTables.find((t) => t.number === tableNumber);
      if (targetTable?.reserved) {
        const supplied = reservationCode?.trim().toUpperCase() ?? "";
        const matchingRes = stateRef.current.reservations.find(
          (r) =>
            r.assignedTableNumbers?.includes(tableNumber) &&
            isReservationHoldingNow(r, Date.now()) && supplied.length >= 4 &&
            r.id.toUpperCase() === supplied,
        );
        if (!matchingRes) {
          return { ok: false, blockedReason: "reserved", reservedUntilLabel: targetTable.reservedUntilLabel };
        }
      }
      const freshPin = generatePin();
      commitState((prev) => {
        const cleaned = guestName.trim() || prev.account?.name || "Guest";
        const resolvedAvatar = avatarId ?? prev.account?.avatarId ?? 0;
        const youDiner: TableDiner = {
          id: dinerId,
          name: cleaned,
          avatarId: resolvedAvatar,
          isYou: true,
        };
        const supplied = reservationCode?.trim().toUpperCase() ?? "";
        return {
          ...prev,
          reservations: supplied
            ? prev.reservations.map((r) =>
                r.id.toUpperCase() === supplied && r.status === "confirmed"
                  ? { ...r, status: "seated" as const }
                  : r,
              )
            : prev.reservations,
          cart: prev.cart.filter((item) => item.ownerDinerId === dinerId),
          session: {
            isJoined: true,
            tableNumber,
            pin: freshPin,
            guestName: cleaned,
            guestAvatarId: resolvedAvatar,
            diners: [youDiner],
          },
        };
      });
      return { ok: true, pin: freshPin };
    },
    [commitState, dinerId, floorTables],
  );

  const joinOccupiedTable = useCallback(
    async (
      tableNumber: string,
      pin: string,
      guestName: string,
      avatarId?: number,
    ): Promise<JoinTableResult> => {
      const existing = stateRef.current.session;
      if (!existing.isJoined || existing.tableNumber !== tableNumber) {
        await openEmptyTable(tableNumber, guestName, avatarId);
        return { ok: true };
      }
      const outcome = joinOccupiedTableState(stateRef.current, {
        dinerId,
        pin,
        guestName,
        avatarId,
      });
      const next = outcome.next;
      if (next) { commitState(() => next); }
      return outcome.result;
    },
    [commitState, dinerId, openEmptyTable],
  );

  const leaveTable = useCallback(async () => {
    commitState((prev) => ({ ...prev, session: { isJoined: false, tableNumber: "", pin: "", guestName: prev.account?.name ?? "", guestAvatarId: prev.account?.avatarId ?? 0, diners: [] }, cart: [] }));
    return { ok: true as const };
  }, [commitState]);

  const addToCart = useCallback(
    (input: AddToCartInput) => {
      const dish = findDishInList(menuDishes, input.dishId);
      if (!dish) { return; }

      commitState((prev) => {
        if (prev.soldOutIds.includes(dish.id)) { return prev; }
        const owner =
          input.ownerName?.trim() ||
          prev.session.guestName ||
          prev.account?.name ||
          "Guest";
        const ownerAvatarId =
          prev.session.guestAvatarId || prev.account?.avatarId || 0;
        const extrasKey = input.extras
          .map((extra) => extra.id)
          .toSorted()
          .join(",");
        const noteTrimmed = input.note.trim();
        const sharedFlag = Boolean(input.sharedWithTable);

        const existingIndex = prev.cart.findIndex(
          (line) =>
            line.ownerDinerId === dinerId &&
            line.dishId === dish.id &&
            line.requiredOption.id === input.requiredOption.id &&
            line.extras
              .map((extra) => extra.id)
              .toSorted()
              .join(",") === extrasKey &&
            line.note === noteTrimmed &&
            Boolean(line.sharedWithTable) === sharedFlag,
        );

        if (existingIndex >= 0) {
          const updatedCart = prev.cart.map((line, index) =>
            index === existingIndex
              ? {
                  ...line,
                  quantity: Math.min(20, line.quantity + input.quantity),
                }
              : line,
          );
          return { ...prev, cart: updatedCart };
        }

        const newLine: SharedCartItem = {
          lineId: `${dish.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          dishId: dish.id,
          dishSlug: dish.slug,
          nameEn: dish.nameEn,
          nameAr: dish.nameAr,
          image: dish.image,
          station: dish.station,
          basePiasters: dish.pricePiasters,
          requiredOption: input.requiredOption,
          extras: [...input.extras],
          note: noteTrimmed,
          quantity: input.quantity,
          ownerDinerId: dinerId,
          ownerName: owner,
          ownerAvatarId,
          sharedWithTable: sharedFlag,
        };

        return { ...prev, cart: [...prev.cart, newLine] };
      });
    },
    [commitState, dinerId, menuDishes],
  );

  const addQuickDish = useCallback(
    (dishId: string) => {
      const dish = findDishInList(menuDishes, dishId);
      const defaultOpt = dish?.requiredOptions[0];
      if (!dish || !defaultOpt) {
        return;
      }
      addToCart({
        dishId: dish.id,
        requiredOption: defaultOpt,
        extras: [],
        note: "",
        quantity: 1,
      });
    },
    [addToCart, menuDishes],
  );

  const updateCartQty = useCallback(
    (lineId: string, delta: number) => {
      commitState((prev) => ({
        ...prev,
        cart: prev.cart
          .map((line) => {
            if (line.lineId !== lineId || !isCartItemOwnedByCurrentDiner(line, prev.session, prev.account)) {
              return line;
            }
            if (delta > 0 && isDishUnavailableInCatalog(line.dishId, menuDishes, prev.soldOutIds)) {
              return line;
            }
            return { ...line, quantity: Math.min(20, line.quantity + delta) };
          })
          .filter((line) => line.quantity > 0),
      }));
    },
    [commitState, menuDishes],
  );

  const removeCartLine = useCallback(
    (lineId: string) => {
      commitState((prev) => ({
        ...prev,
        cart: prev.cart.filter((line) => {
          if (line.lineId !== lineId) {
            return true;
          }
          return !isCartItemOwnedByCurrentDiner(
            line,
            prev.session,
            prev.account,
          );
        }),
      }));
    },
    [commitState],
  );

  const toggleCartItemShared = useCallback(
    (lineId: string) => {
      commitState((prev) => ({
        ...prev,
        cart: prev.cart.map((line) => {
          if (line.lineId !== lineId) {
            return line;
          }
          if (!isCartItemOwnedByCurrentDiner(line, prev.session, prev.account)) {
            return line;
          }
          return {
            ...line,
            sharedWithTable: !line.sharedWithTable,
          };
        }),
      }));
    },
    [commitState],
  );

  const duplicateCartLineForMe = useCallback(
    (lineId: string): SharedCartItem | null => {
      const prev = stateRef.current;
      const source = prev.cart.find((item) => item.lineId === lineId);
      if (!source || isDishUnavailableInCatalog(source.dishId, menuDishes, prev.soldOutIds)) {
        return null;
      }
      const myName = prev.session.guestName || prev.account?.name || "Guest";
      const myAvatar = prev.session.guestAvatarId || prev.account?.avatarId || 0;

      const sourceExtrasKey = source.extras
        .map((extra) => extra.id)
        .toSorted()
        .join(",");
      const existingIdx = prev.cart.findIndex(
        (line) =>
          line.ownerDinerId === dinerId &&
          line.dishId === source.dishId &&
          line.requiredOption.id === source.requiredOption.id &&
          line.extras
            .map((extra) => extra.id)
            .toSorted()
            .join(",") === sourceExtrasKey &&
          line.note === "" &&
          !line.sharedWithTable,
      );

      if (existingIdx >= 0) {
        const existingLine = prev.cart[existingIdx];
        if (!existingLine) {
          return null;
        }
        const updatedLine: SharedCartItem = {
          ...existingLine,
          quantity: Math.min(20, existingLine.quantity + 1),
        };
        commitState((current) => ({
          ...current,
          cart: current.cart.map((line, idx) =>
            idx === existingIdx ? updatedLine : line,
          ),
        }));
        return updatedLine;
      }

      const duplicated: SharedCartItem = {
        ...source,
        lineId: `${source.dishId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        quantity: 1,
        ownerDinerId: dinerId,
        ownerName: myName,
        ownerAvatarId: myAvatar,
        note: "",
        sharedWithTable: false,
      };
      commitState((current) => ({
        ...current,
        cart: [...current.cart, duplicated],
      }));
      return duplicated;
    },
    [commitState, dinerId, menuDishes],
  );

  const clearCart = useCallback(() => {
    commitState((prev) => ({ ...prev, cart: [] }));
  }, [commitState]);

  const clearMyCartItems = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      cart: prev.session.isJoined
        ? prev.cart.filter(
            (item) =>
              !isCartItemOwnedByCurrentDiner(item, prev.session, prev.account),
          )
        : [],
    }));
  }, [commitState]);

  const toggleFavorite = useCallback(
    (dishId: string) => {
      commitState((prev) => ({
        ...prev,
        favoriteDishIds: prev.favoriteDishIds.includes(dishId)
          ? prev.favoriteDishIds.filter((id) => id !== dishId)
          : [...prev.favoriteDishIds, dishId],
      }));
    },
    [commitState],
  );

  const toggleSoldOut = useCallback(
    (dishId: string, _category?: DishCategoryId) => {
      commitState((prev) => ({
        ...prev,
        soldOutIds: prev.soldOutIds.includes(dishId)
          ? prev.soldOutIds.filter((id) => id !== dishId)
          : [...prev.soldOutIds, dishId],
      }));
    },
    [commitState],
  );

  const setCategorySoldOut = useCallback(
    (category: DishCategoryId | "all", soldOut: boolean): number => {
      const targetIds = menuDishes
        .filter((d) => (category === "all" ? true : d.category === category))
        .map((d) => d.id);

      commitState((prev) => {
        if (soldOut) {
          const merged = new Set([...prev.soldOutIds, ...targetIds]);
          return { ...prev, soldOutIds: [...merged] };
        }
        const removeSet = new Set(targetIds);
        return {
          ...prev,
          soldOutIds: prev.soldOutIds.filter((id) => !removeSet.has(id)),
        };
      });

      return targetIds.length;
    },
    [commitState, menuDishes],
  );

  const fireOrderToKitchen = useCallback(
    async (
      paymentMethod: PaymentMethod,
      paidNow?: PaidNowInput,
      options?: FireOrderOptions,
    ): Promise<FireOrderResult> => {
      const current = stateRef.current;
      if (current.cart.length === 0) {
        return { ok: false, reason: "empty" };
      }

      const scopedCart =
        paymentMethod === "mine"
          ? current.cart.filter((item) =>
              options?.targetDinerId
                ? item.ownerDinerId === options.targetDinerId || options.coverDinerIds?.includes(item.ownerDinerId ?? "") === true
                : isCartItemOwnedByCurrentDiner(
                    item,
                    current.session,
                    current.account,
                  ),
            )
          : current.cart;
      if (scopedCart.length === 0) {
        return { ok: false, reason: "empty" };
      }

      const soldOutSet = new Set(current.soldOutIds);
      const unavailableDishIds = scopedCart
        .map((item) => item.dishId)
        .filter((id) => soldOutSet.has(id));
      if (unavailableDishIds.length > 0) {
        return { ok: false, reason: "sold_out", unavailableDishIds };
      }

      const nextNum = 206 + current.orders.length;
      const now = Date.now();
      const menuTotalPiasters = scopedCart.reduce(
        (sum, item) => sum + computeCartItemLinePiasters(item),
        0,
      );
      const tipPercent: TipPercent =
        options?.tipPercent ?? paidNow?.tipPercent ?? 0;
      const breakdown = computeCheckBreakdownPiasters(
        menuTotalPiasters,
        tipPercent,
        options?.tipPiasters ?? paidNow?.tipPiasters,
      );
      const allergyAlert = extractOrderAllergyAlert(
        scopedCart.map((item) => item.note),
        options?.allergyAlert,
        dietaryNotesForLines(scopedCart, current.session.diners, dinerId, current.account?.dietaryNote.trim() || undefined),
      );

      const newOrder: KitchenOrder = {
        id: `KR-${nextNum}`,
        sessionId: localVisitKey(current.session),
        tableNumber: current.session.tableNumber || "Counter",
        guestName:
          options?.targetDinerName ??
          (current.session.guestName || current.account?.name || "Guest"),
        status: "new",
        createdAtMs: now,
        subtotalPiasters: breakdown.subtotalPiasters,
        servicePiasters: breakdown.servicePiasters,
        vatPiasters: breakdown.vatPiasters,
        tipPercent: breakdown.tipPercent,
        tipPiasters: breakdown.tipPiasters,
        totalPiasters: breakdown.totalPiasters,
        allergyAlert,
        paymentMethod,
        paymentStatus: paidNow ? "paid" : "unpaid",
        paidChannel: paidNow?.channel ?? "cashier",
        paidSharePiasters: paidNow?.sharePiasters,
        paidAtMs: paidNow ? now : undefined,
        placedByMe: true,
        items: scopedCart.map((item): KitchenOrder["items"][number] => ({
          dishId: item.dishId,
          nameEn: item.nameEn,
          nameAr: item.nameAr,
          quantity: item.quantity,
          modifiersSummaryEn: [
            item.requiredOption.labelEn,
            ...item.extras.map((extra) => extra.labelEn),
          ].join(" · "),
          modifiersSummaryAr: [
            item.requiredOption.labelAr,
            ...item.extras.map((extra) => extra.labelAr),
          ].join(" · "),
          requiredOption: item.requiredOption,
          extras: [...item.extras],
          note: item.note,
          station: item.station,
          lineTotalPiasters: computeCartItemLinePiasters(item),
          ownerName: item.ownerName,
          checkedOff: false,
        })).concat(perkLinesFor(current.session, current.orders, menuTotalPiasters)),
      };

      const removedLineIds = new Set(scopedCart.map((i) => i.lineId));
      commitState((prev) => ({
        ...prev,
        orders: [newOrder, ...prev.orders],
        cart:
          paymentMethod === "mine"
            ? prev.cart.filter((i) => !removedLineIds.has(i.lineId))
            : [],
      }));

      return { ok: true, order: newOrder };
    },
    [commitState, dinerId, perkLinesFor],
  );

  const payOrder = useCallback(
    (
      orderId: string,
      channel: PaymentChannel,
      sharePiasters: number,
      tipPercent?: TipPercent,
      extra?: {
        readonly tipPiasters?: number;
        readonly splitShareDinerIds?: ReadonlyArray<string>;
        readonly payerName?: string;
      },
    ) => {
      const now = Date.now();
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) => {
          if (order.id !== orderId) {
            return order;
          }
          if (order.splitShares && order.splitShares.length > 0) {
            const targetIds = new Set(
              extra?.splitShareDinerIds && extra.splitShareDinerIds.length > 0
                ? extra.splitShareDinerIds
                : order.splitShares.filter((s) => !s.paid).map((s) => s.dinerId),
            );
            const nextShares = order.splitShares.map((share) =>
              !share.paid && targetIds.has(share.dinerId)
                ? {
                    ...share,
                    paid: true,
                    paidByName: extra?.payerName?.trim() || share.dinerName,
                    paidChannel: channel,
                    paidAtMs: now,
                  }
                : share,
            );
            const collected = nextShares
              .filter((s) => s.paid)
              .reduce((sum, s) => sum + s.amountPiasters, 0);
            const fullyPaid = nextShares.every((s) => s.paid);
            return {
              ...order,
              splitShares: nextShares,
              paidSharePiasters: collected,
              paymentStatus: fullyPaid ? "paid" : "unpaid",
              paidChannel: channel,
              paidAtMs: fullyPaid ? now : order.paidAtMs,
            };
          }
          const wasUnpaid = order.paymentStatus !== "paid";
          const timingReset = wasUnpaid
            ? { createdAtMs: now, status: "new" as const }
            : {};

          if (tipPercent === undefined && extra?.tipPiasters === undefined) {
            return {
              ...order,
              ...timingReset,
              paymentStatus: "paid",
              paidChannel: channel,
              paidSharePiasters: sharePiasters,
              paidAtMs: now,
            };
          }
          const baseMenuTotal =
            order.totalPiasters - (order.tipPiasters ?? 0);
          const breakdown = computeCheckBreakdownPiasters(
            baseMenuTotal,
            tipPercent ?? 0,
            extra?.tipPiasters,
          );
          return {
            ...order,
            ...timingReset,
            subtotalPiasters: breakdown.subtotalPiasters,
            servicePiasters: breakdown.servicePiasters,
            vatPiasters: breakdown.vatPiasters,
            tipPercent: breakdown.tipPercent,
            tipPiasters: breakdown.tipPiasters,
            totalPiasters: breakdown.totalPiasters,
            paymentStatus: "paid",
            paidChannel: channel,
            paidSharePiasters: sharePiasters,
            paidAtMs: now,
          };
        }),
      }));
    },
    [commitState],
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
      const outcome = cancelLocalOrder(stateRef.current, orderId, reason, Date.now());
      const next = outcome.next;
      if (next) { commitState(() => next); }
      return outcome.errorEn || outcome.errorAr
        ? { ok: false, errorEn: outcome.errorEn, errorAr: outcome.errorAr }
        : { ok: true };
    },
    [commitState],
  );

  const confirmCashierPayment = useCallback(
    async (orderId: string): Promise<ConfirmCashierPaymentResult> => {
      const target = stateRef.current.orders.find((o) => o.id === orderId);
      if (!target || target.paymentStatus === "paid") {
        return { ok: false, errorCode: "invalid_state" };
      }
      payOrder(orderId, "cashier", target.totalPiasters, target.tipPercent ?? 0);
      return { ok: true };
    },
    [payOrder],
  );

  const advanceOrderStatus = useCallback(
    async (
      orderId: string,
      nextStatus: KdsOrderStatus,
    ): Promise<KdsAdvanceResult> => {
      const order = stateRef.current.orders.find((item) => item.id === orderId);
      if (!order) {
        return { ok: false };
      }
      const advanced = applyKdsStatusAdvance(order, nextStatus);
      if (advanced === order) {
        return { ok: false };
      }
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.id === orderId ? advanced : order,
        ),
      }));
      return { ok: true };
    },
    [commitState, stateRef],
  );

  const recallLastServedOrder = useCallback(async () => {
    const latestServed = pickLatestServedOrder(stateRef.current.orders);
    if (!latestServed) {
      return { ok: false, ticketCode: null };
    }

    const recalled = applyKdsServedRevert(latestServed);
    commitState((prev) => ({
      ...prev,
      orders: prev.orders.map((order) =>
        order.id === recalled.id ? recalled : order,
      ),
    }));

    return { ok: true, ticketCode: recalled.id };
  }, [commitState]);

  const toggleOrderLineChecked = useCallback(
    async (orderId: string, lineIndex: number) => {
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.id === orderId ? applyKdsLineToggle(order, lineIndex) : order,
        ),
      })); return { ok: true };
    },
    [commitState],
  );

  const revertServedOrder = useCallback(
    async (orderId: string) => {
      const order = stateRef.current.orders.find((item) => item.id === orderId);
      if (!order || order.status !== "served") {
        return { ok: false, ticketCode: null };
      }
      const recalled = applyKdsServedRevert(order);
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.id === orderId ? recalled : order,
        ),
      }));
      return { ok: true, ticketCode: recalled.id };
    },
    [commitState, stateRef],
  );

  const requestEmailCode = useCallback(
    async (email: string, _name?: string): Promise<EmailCodeRequestResult> => {
      const cleanedEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
        return {
          ok: false,
          errorEn: "Enter a valid email address.",
          errorAr: "اكتب بريد إلكتروني صحيح.",
        };
      }
      return {
        ok: false,
        errorEn: "Email sign-in requires the live backend connection.",
        errorAr: "تسجيل الدخول بالإيميل يتطلب الاتصال بالسيرفر.",
      };
    },
    [],
  );

  const verifyEmailCode = useCallback(
    async (_email: string, _code: string): Promise<AuthActionResult> => ({
      ok: false,
      errorEn: "Email verification requires live backend connectivity.",
      errorAr: "التحقق بالبريد الإلكتروني يحتاج اتصال بالخادم.",
    }),
    [],
  );

  const verifyMagicLink = useCallback(
    async (_magicToken: string): Promise<AuthActionResult> => ({
      ok: false,
      errorEn: "Magic links require live backend connectivity.",
      errorAr: "روابط الدخول تحتاج اتصال بالخادم.",
    }),
    [],
  );

  const signInWithGoogle = useCallback(
    async (_idToken: string): Promise<AuthActionResult> => ({
      ok: false,
      errorEn: "Google sign-in requires live backend connectivity.",
      errorAr: "تسجيل الدخول بـ Google يحتاج اتصال بالخادم.",
    }),
    [],
  );

  const localAdminMenu = useMemo(
    () => ({
      allDishes: allLocalMenuDishes,
      upsertDish: (dish: MenuDish) => {
        setAllLocalMenuDishes((prev) => {
          const exists = prev.some((d) => d.id === dish.id);
          const next = exists
            ? prev.map((d) => (d.id === dish.id ? dish : d))
            : [...prev, dish];
          saveLocalMenuDishes(next);
          return next;
        });
      },
      setArchived: (dishId: string, archived: boolean) => {
        setAllLocalMenuDishes((prev) => {
          const next = prev.map((d) =>
            d.id === dishId ? { ...d, isArchived: archived } : d,
          );
          saveLocalMenuDishes(next);
          return next;
        });
      },
      setTablePerk,
      updateReservationStatus: (code: string, status: ReservationStatus, tableNumber?: string) => {
        commitState((prev) => ({
          ...prev,
          reservations: prev.reservations.map((r) =>
            r.id === code ? { ...r, status, assignedTableNumbers: tableNumber ? [tableNumber] : r.assignedTableNumbers } : r,
          ),
        }));
      },
    }),
    [allLocalMenuDishes, commitState, setTablePerk],
  );

  const signOut = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      account: null,
    }));
  }, [commitState]);

  const deleteAccount = useCallback(async (): Promise<boolean> => {
    const email = stateRef.current.account?.email;
    if (email) {
      writeLocalUsers(readLocalUsers().filter((u) => u.email !== email));
    }
    commitState((prev) => ({
      ...prev,
      account: null,
      favoriteDishIds: [],
      reservations: [],
      cart: [],
      session: {
        isJoined: false,
        tableNumber: "",
        pin: "",
        guestName: "",
        guestAvatarId: 0,
        diners: [],
      },
    }));
    return true;
  }, [commitState]);

  const updateAccountPreferences = useCallback(
    async (patch: AccountPreferencesPatch): Promise<ProfileUpdateResult> => {
      commitState((prev) => {
        if (!prev.account) {
          return prev;
        }
        const nextName = patch.name?.trim() || prev.account.name;
        const nextFirstName =
          patch.firstName !== undefined
            ? patch.firstName.trim() || undefined
            : prev.account.firstName;
        const nextLastName =
          patch.lastName !== undefined
            ? patch.lastName.trim() || undefined
            : prev.account.lastName;
        const nextPhone =
          patch.phone !== undefined
            ? patch.phone.trim() || undefined
            : prev.account.phone;
        const nextGender =
          patch.gender !== undefined
            ? patch.gender === ""
              ? undefined
              : patch.gender
            : prev.account.gender;
        const nextBirthday =
          patch.birthday !== undefined
            ? patch.birthday.trim() || undefined
            : prev.account.birthday;
        const nextAvatar = patch.avatarId ?? prev.account.avatarId;
        const nextAvatarStyle = patch.avatarStyle ?? prev.account.avatarStyle;
        const nextAvatarImageUrl =
          patch.avatarImageUrl !== undefined
            ? patch.avatarImageUrl.trim() || undefined
            : prev.account.avatarImageUrl;
        const nextDietary = patch.dietaryNote ?? prev.account.dietaryNote;

        const users = readLocalUsers().map((u) =>
          u.email === prev.account?.email
            ? {
                ...u,
                name: nextName,
                firstName: nextFirstName,
                lastName: nextLastName,
                phone: nextPhone,
                gender: nextGender,
                birthday: nextBirthday,
                avatarId: nextAvatar,
                avatarStyle: nextAvatarStyle,
                avatarImageUrl: nextAvatarImageUrl,
                dietaryNote: nextDietary,
              }
            : u,
        );
        writeLocalUsers(users);

        return {
          ...prev,
          account: {
            ...prev.account,
            name: nextName,
            firstName: nextFirstName,
            lastName: nextLastName,
            phone: nextPhone,
            gender: nextGender,
            birthday: nextBirthday,
            avatarId: nextAvatar,
            avatarStyle: nextAvatarStyle,
            avatarImageUrl: nextAvatarImageUrl,
            dietaryNote: nextDietary,
          },
          session: prev.session.isJoined
            ? {
                ...prev.session,
                guestName: nextName,
                guestAvatarId: nextAvatar,
                diners: prev.session.diners.map((d) =>
                  d.isYou
                    ? {
                        ...d,
                        name: nextName,
                        avatarId: nextAvatar,
                        avatarStyle: nextAvatarStyle,
                        avatarImageUrl: nextAvatarImageUrl,
                      }
                    : d,
                ),
              }
            : prev.session,
        };
      });
      return { ok: true };
    },
    [commitState],
  );

  const createReservation = useCallback(
    async (
      input: CreateReservationInput,
    ): Promise<ReservationActionResult> => {
      const result = buildLocalReservation(
        stateRef.current.reservations,
        input,
        Date.now(),
        stateRef.current.session,
      );
      if (result.ok) {
        commitState((prev) => ({
          ...prev,
          reservations: [result.reservation, ...prev.reservations],
        }));
      }
      return result;
    },
    [commitState],
  );

  const localReservationManage = useMemo(
    () => ({
      updateByToken: async (input: {
        readonly token: string;
        readonly date: string;
        readonly time: string;
        readonly guests: number;
        readonly seatingZone?: SeatingPreference;
        readonly occasion?: ReservationOccasion;
        readonly specialRequest?: string;
      }) => {
        const result = computeUpdatedLocalReservation(
          stateRef.current.reservations,
          input,
          Date.now(),
          stateRef.current.session,
        );
        if (!result.ok) {
          return result;
        }
        commitState((prev) => ({
          ...prev,
          reservations: prev.reservations.map((r) =>
            r.manageToken === input.token ? result.updated : r,
          ),
        }));
        return {
          ok: true as const,
          code: result.updated.id,
          date: result.updated.date,
          time: result.updated.time,
          guests: result.updated.guests,
          assignedTableNumbers: result.updated.assignedTableNumbers ?? [],
          assignedZone: result.updated.assignedZone ?? "indoor",
          matchedPreference: result.matchedPreference,
          seatingDurationMinutes: result.updated.seatingDurationMinutes ?? 90,
          graceExpiresAtMs:
            result.updated.graceExpiresAtMs ??
            (result.updated.startMs ?? Date.now()) + 20 * 60 * 1000,
        };
      },
      cancelByToken: async (token: string) => {
        const now = Date.now();
        const target = stateRef.current.reservations.find(
          (r) => r.manageToken === token,
        );
        if (
          !target ||
          (target.status ?? "confirmed") !== "confirmed" ||
          (target.graceExpiresAtMs !== undefined && now > target.graceExpiresAtMs)
        ) {
          return false;
        }
        commitState((prev) => ({
          ...prev,
          reservations: prev.reservations.map((r) =>
            r.manageToken === token ? { ...r, status: "cancelled" as const } : r,
          ),
        }));
        return true;
      },
    }),
    [commitState],
  );

  const joinWaitlist = useCallback(
    async (
      email: string,
      _turnstileToken?: string,
    ): Promise<{ readonly ok: boolean; readonly alreadyJoined: boolean }> => {
      const normalized = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        return { ok: false, alreadyJoined: false };
      }
      const alreadyJoined = stateRef.current.waitlistEmail === normalized;
      commitState((prev) => ({
        ...prev,
        waitlistEmail: normalized,
      }));
      return { ok: true, alreadyJoined };
    },
    [commitState],
  );

  const reorderFromOrder = useCallback(
    (orderId: string): number => {
      const target = stateRef.current.orders.find((o) => o.id === orderId);
      if (!target) {
        return 0;
      }
      const soldOutSet = new Set(stateRef.current.soldOutIds);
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
    [addToCart, menuDishes],
  );

  const cartItemCount = useMemo(
    () => state.cart.reduce((sum, item) => sum + item.quantity, 0),
    [state.cart],
  );

  const cartTotalPiasters = useMemo(
    () =>
      state.cart.reduce(
        (sum, item) => sum + computeCartItemLinePiasters(item),
        0,
      ),
    [state.cart],
  );

  const pendingCashierHolds = useMemo(
    () =>
      state.orders.filter(
        (o) => o.paymentStatus === "unpaid" && o.status !== "cancelled",
      ),
    [state.orders],
  );

  const cancelReservationLocal = useCallback(
    async (code: string): Promise<boolean> => {
      let changed = false;
      commitState((prev) => ({
        ...prev,
        reservations: prev.reservations.map((r) => {
          if (r.id === code && (r.status ?? "confirmed") === "confirmed") {
            changed = true;
            return { ...r, status: "cancelled" as const };
          }
          return r;
        }),
      }));
      return changed;
    },
    [commitState],
  );

  const rememberTicketCodeLocal = useCallback(
    (_ticketCode: string, _trackingToken?: string) => {
    },
    [],
  );

  const getOrderTrackingTokenLocal = useCallback(
    (_ticketCode: string): string | undefined => undefined,
    [],
  );

  const generateStripeInvoiceLocal = useCallback(
    async (
      _ticketCode: string,
      _customerEmail?: string,
    ): Promise<StripeInvoiceActionResult> => ({
      ok: false,
      errorEn: "Connect Convex backend to issue live Stripe invoices.",
      errorAr: "يلزم الاتصال بسيرفر Convex لإصدار فاتورة Stripe.",
    }),
    [],
  );

  const value = useMemo<KraveStoreContextValue>(
    () => ({
      backendMode: "local",
      dinerId,
      activeDinerToken: null,
      activeSessionId: null,
      authSessionToken: null,
      isHydratingMenu: false,
      isHydratingTables: false,
      isHydratingOrders: false,
      isHydratingAccount: false,
      menuDishes,
      tablePerk, tableSessionOrders,
      floorTables,
      session: state.session,
      cart: state.cart,
      cartItemCount,
      cartTotalPiasters,
      soldOutIds: state.soldOutIds,
      favoriteDishIds: state.favoriteDishIds,
      orders: state.orders,
      pendingCashierHolds,
      account: state.account,
      reservations: state.reservations,
      waitlistEmail: state.waitlistEmail,
      openEmptyTable,
      joinOccupiedTable,
      leaveTable,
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
      localAdminMenu,
      signOut,
      deleteAccount,
      updateAccountPreferences,
      createReservation,
      cancelReservation: cancelReservationLocal,
      localReservationManage,
      joinWaitlist,
      reorderFromOrder,
      rememberTicketCode: rememberTicketCodeLocal,
      getOrderTrackingToken: getOrderTrackingTokenLocal,
      generateStripeInvoice: generateStripeInvoiceLocal,
    }),
    [
      dinerId,
      menuDishes,
      tablePerk, tableSessionOrders,
      floorTables,
      state.session,
      state.cart,
      cartItemCount,
      cartTotalPiasters,
      state.soldOutIds,
      state.favoriteDishIds,
      state.orders,
      pendingCashierHolds,
      state.account,
      state.reservations,
      state.waitlistEmail,
      openEmptyTable,
      joinOccupiedTable,
      leaveTable,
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
      localAdminMenu,
      signOut,
      deleteAccount,
      updateAccountPreferences,
      createReservation,
      cancelReservationLocal,
      localReservationManage,
      joinWaitlist,
      reorderFromOrder,
      rememberTicketCodeLocal,
      getOrderTrackingTokenLocal,
      generateStripeInvoiceLocal,
    ],
  );

  return (
    <KraveStoreContext.Provider value={value}>
      {children}
    </KraveStoreContext.Provider>
  );
}

export default LocalStoreProvider;
