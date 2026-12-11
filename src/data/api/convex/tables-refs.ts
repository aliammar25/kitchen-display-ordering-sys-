/** Typed Convex function references for table sessions, the shared cart, and visit actions. */
import {
  makeFunctionReference,
} from "convex/server";
import type {
  ActiveTableSessionDoc,
  ClearingTableDoc,
  ExtendTableVisitResult,
  FloorTableDoc,
  StaffTableAlertDoc,
} from "@/data/api/types";
import type { DishStation } from "@/data/catalog/menu-catalog";
import type {
  CartModifierSelection,
} from "@/domain/contracts";

export type MoveTableResult =
  | { readonly ok: true; readonly toTable: string }
  | {
      readonly ok: false;
      readonly reason: "no_visit" | "unknown_table" | "occupied" | "too_small" | "booked";
      readonly label?: string;
    };

export const convexTablesRefs = {
  listFloorTables: makeFunctionReference<
    "query",
    { readonly sessionToken?: string; readonly clockMinute?: number },
    ReadonlyArray<FloorTableDoc>
  >("tables:listFloorTables"),
  getActiveSessionByTable: makeFunctionReference<
    "query",
    {
      readonly tableNumber: string;
      readonly dinerId?: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
      readonly clockMinute?: number;
    },
    ActiveTableSessionDoc | null
  >("tables:getActiveSessionByTable"),
  openTableSession: makeFunctionReference<
    "mutation",
    {
      readonly tableNumber: string;
      readonly dinerId: string;
      readonly dinerToken?: string;
      readonly reservationCode?: string;
      readonly moveBookingHere?: boolean;
      readonly guestName: string;
      readonly avatarId: number;
      readonly pin: string;
      readonly sessionToken?: string;
    },
    {
      readonly sessionId: string;
      readonly pin: string;
      readonly dinerToken?: string;
      readonly alreadyOpen: boolean;
      readonly blockedReason?:
        | "reserved"
        | "upcoming_reservation"
        | "table_reserved"
        | "wrong_table"
        | "booked_table_occupied"
        | "venue_closed";
      readonly assignedTableNumbers?: ReadonlyArray<string>;
      readonly reservedUntilLabel?: string;
      readonly clearingUntilMs?: number;
      readonly bookingStartMs?: number;
      readonly finishByMs?: number;
    }
  >("tables:openTableSession"),
  joinTableSession: makeFunctionReference<
    "mutation",
    {
      readonly tableNumber: string;
      readonly pin: string;
      readonly dinerId: string;
      readonly dinerToken?: string;
      readonly guestName: string;
      readonly avatarId: number;
      readonly sessionToken?: string;
    },
    | {
        readonly ok: true;
        readonly sessionId: string;
        readonly tableNumber?: string;
        readonly dinerToken?: string;
        readonly clearingUntilMs?: number;
      }
    | {
        readonly ok: false;
        readonly reason: "invalid_pin" | "table_full" | "rate_limited"
          | "table_reserved" | "session_ended" | "diner_id_conflict";
        readonly retryAfterSec?: number;
        readonly attemptsRemaining?: number;
        readonly lockoutTier?: number;
        readonly tableThrottled?: boolean;
        readonly reservedUntilLabel?: string;
      }
  >("tables:joinTableSession"),
  leaveTableSession: makeFunctionReference<
    "mutation",
    {
      readonly tableNumber: string;
      readonly dinerId: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
      readonly takeOutMyDishes?: boolean;
    },
    { readonly ok: boolean; readonly reason?: "active_kitchen_order" | "unpaid_share" | "payment_in_progress"; readonly sharePiasters?: number; readonly lastGuest?: boolean }
  >("tables:leaveTableSession"),
  confirmStillAtTable: makeFunctionReference<
    "mutation",
    {
      readonly tableNumber: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
    },
    { readonly ok: boolean }
  >("tables:confirmStillAtTable"),
  announceTableLeaving: makeFunctionReference<"mutation", { readonly tableNumber: string; readonly dinerToken?: string; readonly sessionToken?: string },
    { readonly ok: boolean; readonly reason?: "session_closed" | "not_seated" | "order_open"; readonly releaseAtMs?: number }
  >("tables:announceTableLeaving"),
  forceCloseTableSession: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly tableNumber: string;
      readonly reason?: string;
      readonly expectedSessionId?: string;
    },
    {
      readonly ok: boolean;
      readonly closedCount: number;
      readonly reason?: string;
      readonly errorEn?: string;
      readonly errorAr?: string;
    }
  >("tables:forceCloseTableSession"),
  holdTableForFirstOrder: makeFunctionReference<
    "mutation",
    { readonly sessionToken: string; readonly tableNumber: string },
    { readonly ok: boolean; readonly releaseAtMs?: number; readonly reason?: string }
  >("tables:holdTableForFirstOrder"),
  moveTableSession: makeFunctionReference<
    "mutation",
    { readonly sessionToken: string; readonly fromTable: string; readonly toTable: string },
    MoveTableResult
  >("tables:moveTableSession"),
  extendTableVisit: makeFunctionReference<
    "mutation",
    {
      readonly sessionId: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
    },
    ExtendTableVisitResult
  >("tables:extendTableVisit"),
  markTableReady: makeFunctionReference<
    "mutation",
    { readonly sessionToken: string; readonly tableNumber: string },
    { readonly ok: boolean; readonly wasClearing: boolean }
  >("tables:markTableReady"),
  listClearingTables: makeFunctionReference<
    "query",
    { readonly sessionToken: string; readonly clockMinute?: number },
    ReadonlyArray<ClearingTableDoc>
  >("tables:listClearingTables"),
  listStaffTableAlerts: makeFunctionReference<
    "query",
    { readonly sessionToken: string; readonly clockMinute?: number },
    ReadonlyArray<StaffTableAlertDoc>
  >("tables:listStaffTableAlerts"),
  addCartItem: makeFunctionReference<
    "mutation",
    {
      readonly sessionId: string;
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
      readonly dinerToken?: string;
      readonly sessionToken?: string;
      readonly ownerName: string;
      readonly ownerAvatarId: number;
      readonly sharedWithTable?: boolean;
    },
    {
      readonly ok: boolean;
      readonly reason?: "not_seated" | "sold_out" | "session_closed";
    }
  >("tables:addCartItem"),
  updateCartItemQty: makeFunctionReference<
    "mutation",
    {
      readonly itemId: string;
      readonly ownerDinerId: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
      readonly delta: number;
    },
    {
      readonly ok: boolean;
      readonly reason?: "not_found" | "not_seated" | "session_closed" | "payment_in_progress";
    }
  >("tables:updateCartItemQty"),
  removeCartItem: makeFunctionReference<
    "mutation",
    {
      readonly itemId: string;
      readonly ownerDinerId: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
    },
    {
      readonly ok: boolean;
      readonly reason?: "not_found" | "not_seated" | "session_closed" | "payment_in_progress";
    }
  >("tables:removeCartItem"),
  clearMyCartItems: makeFunctionReference<
    "mutation",
    {
      readonly sessionId: string;
      readonly ownerDinerId: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
    },
    {
      readonly ok: boolean;
      readonly reason?: "not_seated" | "session_closed" | "payment_in_progress";
    }
  >("tables:clearMyCartItems"),
  toggleCartItemShared: makeFunctionReference<
    "mutation",
    {
      readonly itemId: string;
      readonly ownerDinerId: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
    },
    {
      readonly ok: boolean;
      readonly reason?: "not_found" | "not_seated" | "session_closed" | "payment_in_progress";
    }
  >("tables:toggleCartItemShared"),
};
