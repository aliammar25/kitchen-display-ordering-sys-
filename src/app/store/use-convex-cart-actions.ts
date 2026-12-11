/** Convex-backed shared table cart mutations (add, update quantity, remove, reorder). */
import { useCallback, type Dispatch, type SetStateAction } from "react";
import {
  getCartFailureToastCopy,
  getCartMaxQuantityToastCopy,
  type CartFailureReason,
  type CartMutationsApi,
} from "@/app/store/types";
import { findDishInList } from "@/app/store/menu-helpers";
import { cartLineMatches, type CartLineMatchKey } from "@/app/store/cart-line-match";
import { toast } from "@/components/ui/toast";
import { isDishUnavailableInCatalog } from "@/features/menu/cart-availability";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import type { AddToCartInput, SharedCartItem, TableSessionState, UserAccount } from "@/domain/contracts";

export function useConvexCartActions(params: {
  readonly isAr: boolean;
  readonly dinerId: string;
  readonly activeDinerToken: string | null;
  readonly sessionToken: string | null;
  readonly activeSessionId: string | undefined;
  readonly session: TableSessionState;
  readonly account: UserAccount | null;
  readonly menuDishes: ReadonlyArray<MenuDish>;
  readonly soldOutIds: ReadonlyArray<string>;
  readonly cart: ReadonlyArray<SharedCartItem>;
  readonly setLocalPreTableCart: Dispatch<
    SetStateAction<Array<SharedCartItem>>
  >;
  readonly mutations: CartMutationsApi;
}) {
  const {
    isAr,
    dinerId,
    activeDinerToken,
    sessionToken,
    activeSessionId,
    session,
    account,
    menuDishes,
    soldOutIds,
    cart,
    setLocalPreTableCart,
    mutations,
  } = params;

  const notifyCartIssue = useCallback(
    (reason: CartFailureReason | "max_quantity") => {
      const copy =
        reason === "max_quantity"
          ? getCartMaxQuantityToastCopy(isAr)
          : getCartFailureToastCopy(reason, isAr);
      toast.add({
        type: "error",
        title: copy.title,
        description: copy.description,
      });
    },
    [isAr],
  );

  const syncPreTableCartToSession = useCallback(
    async (
      sessionId: string,
      ownerName: string,
      ownerAvatarId: number,
      items: ReadonlyArray<SharedCartItem>,
      dinerTokenOverride?: string,
    ) => {
      const kept: Array<SharedCartItem> = [];
      for (const item of items) {
        const res = await mutations.addCartItem({
          sessionId,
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
          ownerDinerId: dinerId,
          dinerToken: dinerTokenOverride ?? activeDinerToken ?? undefined,
          sessionToken: sessionToken ?? undefined,
          ownerName,
          ownerAvatarId,
          sharedWithTable: Boolean(item.sharedWithTable),
        }).catch(() => ({ ok: false as const, reason: "error" as const }));
        if (!res.ok) {
          notifyCartIssue(res.reason ?? "error");
          if (res.reason !== "sold_out" && res.reason !== "not_found") {
            kept.push(item);
          }
        } else if (res.capped) {
          notifyCartIssue("max_quantity");
        }
      }
      setLocalPreTableCart((prev) => prev.filter((line) => !items.includes(line) || kept.includes(line)));
    },
    [
      activeDinerToken,
      dinerId,
      mutations,
      notifyCartIssue,
      sessionToken,
      setLocalPreTableCart,
    ],
  );

  const addToCart = useCallback(
    (input: AddToCartInput) => {
      const dish = findDishInList(menuDishes, input.dishId);
      if (!dish || soldOutIds.includes(dish.id)) {
        if (dish && soldOutIds.includes(dish.id)) {
          notifyCartIssue("sold_out");
        }
        return;
      }
      const ownerName =
        input.ownerName?.trim() ||
        session.guestName ||
        account?.name ||
        "Guest";
      const ownerAvatarId = session.guestAvatarId || account?.avatarId || 0;

      if (session.isJoined && activeSessionId) {
        void mutations
          .addCartItem({
            sessionId: activeSessionId,
            dishId: dish.id,
            dishSlug: dish.slug,
            nameEn: dish.nameEn,
            nameAr: dish.nameAr,
            image: dish.image,
            station: dish.station,
            basePiasters: dish.pricePiasters,
            requiredOption: input.requiredOption,
            extras: [...input.extras],
            note: input.note.trim(),
            quantity: input.quantity,
            ownerDinerId: dinerId,
            dinerToken: activeDinerToken ?? undefined,
            sessionToken: sessionToken ?? undefined,
            ownerName,
            ownerAvatarId,
            sharedWithTable: Boolean(input.sharedWithTable),
          })
          .then(
            (res) => {
              if (!res.ok) {
                notifyCartIssue(res.reason ?? "error");
              } else if (res.capped) {
                notifyCartIssue("max_quantity");
              }
            },
            () => notifyCartIssue("error"),
          );
        return;
      }

      const matchKey: CartLineMatchKey = {
        ownerDinerId: dinerId,
        dishId: dish.id,
        requiredOptionId: input.requiredOption.id,
        extrasIds: input.extras.map((e) => e.id),
        note: input.note.trim(),
        sharedWithTable: Boolean(input.sharedWithTable),
      };
      const existingLine = cart.find((line) => cartLineMatches(line, matchKey));
      if (existingLine && existingLine.quantity + input.quantity > 20) {
        notifyCartIssue("max_quantity");
      }

      setLocalPreTableCart((prev) => {
        const existingIndex = prev.findIndex((line) =>
          cartLineMatches(line, matchKey),
        );
        if (existingIndex >= 0) {
          return prev.map((line, index) =>
            index === existingIndex
              ? {
                  ...line,
                  quantity: Math.min(20, line.quantity + input.quantity),
                }
              : line,
          );
        }
        return [
          ...prev,
          {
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
            note: matchKey.note,
            quantity: input.quantity,
            ownerDinerId: dinerId,
            ownerName,
            ownerAvatarId,
            sharedWithTable: matchKey.sharedWithTable,
          },
        ];
      });
    },
    [
      account?.avatarId,
      account?.name,
      activeDinerToken,
      activeSessionId,
      cart,
      dinerId,
      menuDishes,
      mutations,
      notifyCartIssue,
      session.guestAvatarId,
      session.guestName,
      session.isJoined,
      sessionToken,
      setLocalPreTableCart,
      soldOutIds,
    ],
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
      if (delta > 0) {
        const target = cart.find((line) => line.lineId === lineId);
        if (
          target &&
          isDishUnavailableInCatalog(target.dishId, menuDishes, soldOutIds)
        ) {
          notifyCartIssue("sold_out");
          return;
        }
      }
      if (session.isJoined) {
        void mutations
          .updateCartItemQty({
            itemId: lineId,
            ownerDinerId: dinerId,
            dinerToken: activeDinerToken ?? undefined,
            sessionToken: sessionToken ?? undefined,
            delta,
          })
          .then(
            (res) => {
              if (!res.ok) {
                notifyCartIssue(res.reason ?? "error");
              }
            },
            () => notifyCartIssue("error"),
          );
        return;
      }
      setLocalPreTableCart((prev) =>
        prev
          .map((line) =>
            line.lineId === lineId
              ? { ...line, quantity: Math.min(20, line.quantity + delta) }
              : line,
          )
          .filter((line) => line.quantity > 0),
      );
    },
    [
      activeDinerToken,
      cart,
      dinerId,
      menuDishes,
      mutations,
      notifyCartIssue,
      session.isJoined,
      sessionToken,
      setLocalPreTableCart,
      soldOutIds,
    ],
  );

  const removeCartLine = useCallback(
    (lineId: string) => {
      if (session.isJoined) {
        void mutations
          .removeCartItem({
            itemId: lineId,
            ownerDinerId: dinerId,
            dinerToken: activeDinerToken ?? undefined,
            sessionToken: sessionToken ?? undefined,
          })
          .then(
            (res) => {
              if (!res.ok) {
                notifyCartIssue(res.reason ?? "error");
              }
            },
            () => notifyCartIssue("error"),
          );
        return;
      }
      setLocalPreTableCart((prev) =>
        prev.filter((line) => line.lineId !== lineId),
      );
    },
    [
      activeDinerToken,
      dinerId,
      mutations,
      notifyCartIssue,
      session.isJoined,
      sessionToken,
      setLocalPreTableCart,
    ],
  );

  const toggleCartItemShared = useCallback(
    (lineId: string) => {
      if (session.isJoined) {
        void mutations
          .toggleCartItemShared({
            itemId: lineId,
            ownerDinerId: dinerId,
            dinerToken: activeDinerToken ?? undefined,
            sessionToken: sessionToken ?? undefined,
          })
          .then(
            (res) => {
              if (!res.ok) {
                notifyCartIssue(res.reason ?? "error");
              }
            },
            () => notifyCartIssue("error"),
          );
        return;
      }
      setLocalPreTableCart((prev) =>
        prev.map((line) =>
          line.lineId === lineId
            ? { ...line, sharedWithTable: !line.sharedWithTable }
            : line,
        ),
      );
    },
    [
      activeDinerToken,
      dinerId,
      mutations,
      notifyCartIssue,
      session.isJoined,
      sessionToken,
      setLocalPreTableCart,
    ],
  );

  const duplicateCartLineForMe = useCallback(
    (lineId: string): SharedCartItem | null => {
      const source = cart.find((item) => item.lineId === lineId);
      if (!source) {
        return null;
      }
      if (isDishUnavailableInCatalog(source.dishId, menuDishes, soldOutIds)) {
        notifyCartIssue("sold_out");
        return null;
      }
      const myName = session.guestName || account?.name || "Guest";
      const myAvatar = session.guestAvatarId || account?.avatarId || 0;
      addToCart({
        dishId: source.dishId,
        requiredOption: source.requiredOption,
        extras: source.extras,
        note: "",
        quantity: 1,
        ownerName: myName,
        sharedWithTable: false,
      });
      return {
        ...source,
        lineId: `dup-${Date.now()}`,
        quantity: 1,
        ownerDinerId: dinerId,
        ownerName: myName,
        ownerAvatarId: myAvatar,
        sharedWithTable: false,
      };
    },
    [
      account?.avatarId,
      account?.name,
      addToCart,
      cart,
      dinerId,
      menuDishes,
      notifyCartIssue,
      session.guestAvatarId,
      session.guestName,
      soldOutIds,
    ],
  );

  const clearCart = useCallback(() => {
    if (session.isJoined && activeSessionId) {
      void mutations
        .clearMyCartItems({
          sessionId: activeSessionId,
          ownerDinerId: dinerId,
          dinerToken: activeDinerToken ?? undefined,
          sessionToken: sessionToken ?? undefined,
        })
        .then(
          (res) => {
            if (!res.ok) {
              notifyCartIssue(res.reason ?? "error");
            }
          },
          () => notifyCartIssue("error"),
        );
    } else {
      setLocalPreTableCart([]);
    }
  }, [
    activeDinerToken,
    activeSessionId,
    dinerId,
    mutations,
    notifyCartIssue,
    session.isJoined,
    sessionToken,
    setLocalPreTableCart,
  ]);

  return {
    syncPreTableCartToSession,
    addToCart,
    addQuickDish,
    updateCartQty,
    removeCartLine,
    toggleCartItemShared,
    duplicateCartLineForMe,
    clearCart,
    clearMyCartItems: clearCart,
  };
}
