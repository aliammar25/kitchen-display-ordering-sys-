/** KraveStore context interface and browser localStorage key/token persistence helpers. */
import type { DishCategoryId, MenuDish } from "@/data/catalog/menu-catalog";
import type {
  TablePerkConfig,
  TablePerkSettingsInput,
} from "@/domain/table-perk";
import type {
  AccountPreferencesPatch,
  AddToCartInput,
  AuthActionResult,
  AuthPortal,
  BackendMode,
  CreateReservationInput,
  EmailCodeRequestResult,
  FireOrderOptions,
  FloorTableInfo,
  JoinTableResult,
  KdsOrderStatus,
  KitchenOrder,
  PaidNowInput,
  PaymentChannel,
  PaymentMethod,
  ProfileUpdateResult,
  ReservationActionResult,
  ReservationOccasion,
  ReservationStatus,
  SeatingPreference,
  SharedCartItem,
  SlotSuggestionItem,
  StripeInvoiceActionResult,
  TableReservation,
  TableSessionState,
  TableZone,
  TipPercent,
  UserAccount,
} from "@/domain/contracts";


/** Outcome of "We've all left"; a refusal names what still keeps the table open. */
export type AnnounceLeavingResult = {
  readonly ok: boolean;
  readonly reason?: "session_closed" | "not_seated" | "order_open";
  /** Part of the bill is unpaid: remind the guests to pay at the cashier on the way out. */
};

/** Why opening a table was refused; the check-in screen shows copy per reason. */
export type OpenTableBlockedReason =
  | "reserved"
  | "upcoming_reservation"
  | "table_reserved"
  | "wrong_table"
  | "booked_table_occupied"
  | "venue_closed"
  | "already_open";

export type OpenTableResult =
  | { readonly ok: true; readonly pin: string }
  | {
      readonly ok: false;
      readonly blockedReason: OpenTableBlockedReason;
      readonly reservedUntilLabel?: string;
      readonly assignedTableNumbers?: ReadonlyArray<string>;
    };

/** Outcome of the one after-meal extension; a refusal names why it is unavailable. */
export type ExtendTableVisitUiResult =
  | { readonly ok: true; readonly releaseAtMs: number }
  | {
      readonly ok: false;
      readonly reason:
        | "session_closed"
        | "not_seated"
        | "order_open"
        | "not_after_meal"
        | "extension_used"
        | "past_finish_by";
    };
export const AUTH_SESSION_TOKEN_KEY = "krave-auth-session-token";
export const ACTIVE_TABLE_KEY = "krave-active-table-number";
export const TABLE_DINER_TOKENS_KEY = "krave-table-diner-tokens-v1";
export const ORDER_TRACKING_TOKENS_KEY = "krave-order-tracking-tokens-v1";
export const MY_TICKET_CODES_KEY = "krave-my-ticket-codes";
export const GUEST_FAVORITES_KEY = "krave-guest-favorites-v1";

export type KdsRefusalReason = "already_served" | "cancelled" | "unpaid" | "wrong_state" | "not_found";

export interface KdsRecallResult {
  readonly ok: boolean;
  readonly ticketCode: string | null;
  readonly reason?: KdsRefusalReason;
}

export interface KdsAdvanceResult {
  readonly ok: boolean;
  readonly reason?: KdsRefusalReason;
}


export function readTableDinerTokens(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(TABLE_DINER_TOKENS_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

export function writeTableDinerTokens(tokens: Record<string, string>): void {
  try {
    window.localStorage.setItem(TABLE_DINER_TOKENS_KEY, JSON.stringify(tokens));
  } catch {
  }
}

export function readOrderTrackingTokens(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(ORDER_TRACKING_TOKENS_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

export function writeOrderTrackingTokens(tokens: Record<string, string>): void {
  try {
    const trimmed = Object.fromEntries(Object.entries(tokens).slice(-20));
    window.localStorage.setItem(
      ORDER_TRACKING_TOKENS_KEY,
      JSON.stringify(trimmed),
    );
  } catch {
  }
}

export function readMyTicketCodes(): Array<string> {
  try {
    const raw = window.localStorage.getItem(MY_TICKET_CODES_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((code): code is string => typeof code === "string")
      .map((code) => code.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 20);
  } catch {
    return [];
  }
}

export interface CartFailureToastCopy {
  readonly title: string;
  readonly description: string;
}

export function getCartFailureToastCopy(
  reason: CartFailureReason,
  isAr: boolean,
): CartFailureToastCopy {
  switch (reason) {
    case "sold_out":
      return {
        title: isAr ? "الطبق غير متاح حاليا" : "Dish just sold out",
        description: isAr
          ? "تم تحديث التوفر من المطبخ, اختر طبق بديل من المنيو."
          : "Kitchen availability updated live, pick another dish from the menu.",
      };
    case "session_closed":
      return {
        title: isAr ? "جلسة الترابيزة انتهت" : "Table session closed",
        description: isAr
          ? "افتح الترابيزة أو انضم لها تاني لتحديث السلة المشتركة."
          : "Re-open or rejoin your table to update the shared bag.",
      };
    case "not_seated":
      return {
        title: isAr ? "يلزم الانضمام للترابيزة" : "Rejoin table required",
        description: isAr
          ? "صلاحية الجلوس على الترابيزة اتغيرت. ادخل كود الترابيزة تاني."
          : "Your table seat needs to be re-verified. Enter the table PIN to continue.",
      };
    case "not_found":
      return {
        title: isAr ? "الصنف غير موجود في السلة" : "Item already removed",
        description: isAr
          ? "تم تحديث سلة الترابيزة بالفعل."
          : "Your table bag is already up to date.",
      };
    case "payment_in_progress":
      return {
        title: isAr ? "في حد بيدفع الحساب دلوقتي" : "A tablemate is paying right now",
        description: isAr ? "استنى الدفع يخلص وبعدين عدّل السلة." : "Wait for payment to finish, then edit the bag.",
      };
    case "error":
      return {
        title: isAr ? "تعذر تحديث السلة" : "Could not update bag",
        description: isAr
          ? "تأكد من الاتصال بالإنترنت وجرب تاني."
          : "Check your connection and try again.",
      };
  }
}

/** The add went through but the per-line cap of 20 swallowed part of it. */
export function getCartMaxQuantityToastCopy(isAr: boolean): CartFailureToastCopy {
  return {
    title: isAr ? "الكمية وصلت الحد الأقصى" : "Bag line limit reached",
    description: isAr ? "أقصى حد للطبق الواحد في السطر هو 20." : "Max 20 of one dish per line.",
  };
}

/** Why a shared-cart mutation was refused by the server. */
export type CartFailureReason = "sold_out" | "not_seated" | "session_closed" | "not_found" | "payment_in_progress" | "error";

/** The shared table cart mutations the Convex backend exposes to guests. */
export interface CartMutationsApi {
  readonly addCartItem: (args: {
    readonly sessionId: string; readonly dishId: string; readonly dishSlug: string;
    readonly nameEn: string; readonly nameAr: string; readonly image: string;
    readonly station: MenuDish["station"]; readonly basePiasters: number;
    readonly requiredOption: AddToCartInput["requiredOption"];
    readonly extras: ReadonlyArray<AddToCartInput["requiredOption"]>;
    readonly note: string; readonly quantity: number;
    readonly ownerDinerId: string; readonly dinerToken?: string;
    readonly sessionToken?: string; readonly ownerName: string;
    readonly ownerAvatarId: number; readonly sharedWithTable?: boolean;
  }) => Promise<{
    readonly ok: boolean;
    readonly reason?: CartFailureReason;
    readonly capped?: boolean;
    readonly quantity?: number;
  }>;
  readonly updateCartItemQty: (args: {
    readonly itemId: string; readonly ownerDinerId: string;
    readonly dinerToken?: string; readonly sessionToken?: string; readonly delta: number;
  }) => Promise<{ readonly ok: boolean; readonly reason?: CartFailureReason }>;
  readonly removeCartItem: (args: {
    readonly itemId: string; readonly ownerDinerId: string;
    readonly dinerToken?: string; readonly sessionToken?: string;
  }) => Promise<{ readonly ok: boolean; readonly reason?: CartFailureReason }>;
  readonly clearMyCartItems: (args: {
    readonly sessionId: string; readonly ownerDinerId: string;
    readonly dinerToken?: string; readonly sessionToken?: string;
  }) => Promise<{ readonly ok: boolean; readonly reason?: CartFailureReason }>;
  readonly toggleCartItemShared: (args: {
    readonly itemId: string; readonly ownerDinerId: string;
    readonly dinerToken?: string; readonly sessionToken?: string;
  }) => Promise<{ readonly ok: boolean; readonly reason?: CartFailureReason }>;
}

export interface ConfirmCashierPaymentResult {
  readonly ok: boolean;
  readonly errorCode?: "invalid_state" | "self_confirm_forbidden" | "amount_changed" | "sold_out_dish";
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export type FireOrderResult =
  | { readonly ok: true; readonly order: KitchenOrder }
  | {
      readonly ok: false;
      readonly reason: "empty" | "sold_out" | "dish_changed" | "already_ordered" | "too_many_unpaid" | "split_people_changed" | "error";
      readonly unavailableDishIds?: ReadonlyArray<string>;
    };

export interface KraveStoreContextValue {
  readonly backendMode: BackendMode;
  readonly dinerId: string;
  readonly activeDinerToken: string | null;
  readonly activeSessionId: string | null;
  readonly authSessionToken: string | null;
  readonly isHydratingMenu: boolean;
  readonly isHydratingTables: boolean;
  readonly isHydratingOrders: boolean;
  readonly isHydratingAccount: boolean;
  readonly menuDishes: ReadonlyArray<MenuDish>;
  /** Complimentary table perk (null while loading). */
  readonly tablePerk: TablePerkConfig | null;
  /** Orders placed during the current table visit, by every diner at the table. */
  readonly tableSessionOrders: ReadonlyArray<KitchenOrder>;
  readonly floorTables: ReadonlyArray<FloorTableInfo>;
  readonly session: TableSessionState;
  readonly cart: ReadonlyArray<SharedCartItem>;
  readonly cartItemCount: number;
  readonly cartTotalPiasters: number;
  readonly soldOutIds: ReadonlyArray<string>;
  readonly favoriteDishIds: ReadonlyArray<string>;
  readonly orders: ReadonlyArray<KitchenOrder>;
  readonly pendingCashierHolds: ReadonlyArray<KitchenOrder>;
  readonly account: UserAccount | null;
  readonly reservations: ReadonlyArray<TableReservation>;
  readonly waitlistEmail: string | null;
  readonly openEmptyTable: (
    tableNumber: string,
    guestName: string,
    avatarId?: number,
    reservationCode?: string,
    moveBookingHere?: boolean,
  ) => Promise<OpenTableResult>;
  readonly joinOccupiedTable: (
    tableNumber: string,
    pin: string,
    guestName: string,
    avatarId?: number,
  ) => Promise<JoinTableResult>;
  /** takeOutMyDishes: confirmed on the phone, see "unpaid_share". */
  readonly leaveTable: (opts?: { readonly takeOutMyDishes?: boolean }) => Promise<LeaveTableResult>;
  /** Answers "Still at the table?" with yes. Missing in the offline demo. */
  readonly confirmStillAtTable?: () => Promise<boolean>;
  /** A tablemate said "We've all left"; null when nobody did. Missing offline. */
  readonly tableLeavingRequest?: { readonly releaseAtMs: number; readonly byName: string; readonly byYou?: boolean } | null;
  /** Another party's booking for this table within 45 minutes ("9:30 PM"). Missing offline. */
  readonly tableUpcomingBookingLabel?: string | null;
  /** Visit release clock and mode; null release while food is cooking. Missing offline. */
  readonly tableReleaseAtMs?: number | null;
  readonly tableReleaseMode?: "no_order" | "after_meal" | null;
  readonly tableExtensionAvailable?: boolean;
  readonly tableFinishByMs?: number | null;
  readonly tableBookingStartMs?: number | null;
  readonly tableClearingUntilMs?: number;
  /** A +15 min after-meal extension (up to two a visit). Missing in the offline demo. */
  readonly extendTableVisit?: () => Promise<ExtendTableVisitUiResult>;
  /** "We've all left": frees the table in five minutes unless someone answers. Missing offline. */
  readonly announceTableLeaving?: () => Promise<AnnounceLeavingResult>;
  /** Clears another guest's seat when it is empty. Missing in the offline demo. */
  readonly removeEmptySeat?: (
    targetDinerId: string,
  ) => Promise<{ readonly ok: boolean; readonly reason?: "seat_in_use" }>;
  readonly addToCart: (input: AddToCartInput) => void;
  readonly addQuickDish: (dishId: string) => void;
  readonly updateCartQty: (lineId: string, delta: number) => void;
  readonly removeCartLine: (lineId: string) => void;
  readonly toggleCartItemShared: (lineId: string) => void;
  readonly duplicateCartLineForMe: (lineId: string) => SharedCartItem | null;
  readonly clearCart: () => void;
  readonly clearMyCartItems: () => void;
  readonly toggleFavorite: (dishId: string) => void;
  readonly toggleSoldOut: (dishId: string, category?: DishCategoryId) => void;
  readonly setCategorySoldOut: (
    category: DishCategoryId | "all",
    soldOut: boolean,
  ) => number;
  readonly fireOrderToKitchen: (
    paymentMethod: PaymentMethod,
    paidNow?: PaidNowInput,
    options?: FireOrderOptions,
  ) => Promise<FireOrderResult>;
  readonly payOrder: (
    orderId: string,
    channel: PaymentChannel,
    sharePiasters: number,
    tipPercent?: TipPercent,
    extra?: {
      readonly tipPiasters?: number;
      readonly splitShareDinerIds?: ReadonlyArray<string>;
      readonly payerName?: string;
    },
  ) => void;
  readonly cancelOrder: (
    orderId: string,
    reason?: string,
  ) => Promise<{
    readonly ok: boolean;
    readonly errorEn?: string;
    readonly errorAr?: string;
  }>;
  /** expectedDuePiasters: what the screen showed; the server refuses if it changed since. */
  readonly confirmCashierPayment: (
    orderId: string,
    expectedDuePiasters: number,
  ) => Promise<ConfirmCashierPaymentResult>;
  readonly advanceOrderStatus: (
    orderId: string,
    nextStatus: KdsOrderStatus,
  ) => Promise<KdsAdvanceResult>;
  readonly recallLastServedOrder: () => Promise<KdsRecallResult>;
  /** Reverts one named served ticket back onto the line. */
  readonly revertServedOrder: (orderId: string) => Promise<KdsRecallResult>;
  readonly toggleOrderLineChecked: (orderId: string, lineIndex: number) => Promise<KdsAdvanceResult | null>;
  readonly requestEmailCode: (
    email: string,
    name?: string,
    returnPath?: "/account" | "/staff",
  ) => Promise<EmailCodeRequestResult>;
  readonly verifyEmailCode: (
    email: string,
    code: string,
    portal?: AuthPortal,
  ) => Promise<AuthActionResult>;
  readonly verifyMagicLink: (
    magicToken: string,
    portal?: AuthPortal,
  ) => Promise<AuthActionResult>;
  readonly signInWithGoogle: (
    idToken: string,
    portal?: AuthPortal,
  ) => Promise<AuthActionResult>;
  readonly localAdminMenu?: {
    readonly allDishes: ReadonlyArray<MenuDish>;
    readonly upsertDish: (dish: MenuDish) => void;
    readonly setArchived: (dishId: string, archived: boolean) => void;
    readonly setTablePerk: (settings: TablePerkSettingsInput) => void;
    readonly updateReservationStatus: (
      code: string,
      status: ReservationStatus,
      tableNumber?: string,
    ) => void;
  };
  readonly signOut: () => void;
  readonly deleteAccount: () => Promise<boolean>;
  readonly updateAccountPreferences: (
    patch: AccountPreferencesPatch,
  ) => Promise<ProfileUpdateResult>;
  readonly createReservation: (
    input: CreateReservationInput,
  ) => Promise<ReservationActionResult>;
  readonly cancelReservation: (code: string) => Promise<boolean>;
  readonly localReservationManage?: {
    readonly updateByToken: (input: {
      readonly token: string;
      readonly date: string;
      readonly time: string;
      readonly guests: number;
      readonly seatingZone?: SeatingPreference;
      readonly occasion?: ReservationOccasion;
      readonly specialRequest?: string;
    }) => Promise<
      | {
          readonly ok: true;
          readonly code: string;
          readonly date: string;
          readonly time: string;
          readonly guests: number;
          readonly assignedTableNumbers: ReadonlyArray<string>;
          readonly assignedZone: TableZone;
          readonly matchedPreference: boolean;
          readonly seatingDurationMinutes: number;
          readonly graceExpiresAtMs: number;
        }
      | {
          readonly ok: false;
          readonly errorEn: string;
          readonly errorAr: string;
          readonly suggestions?: ReadonlyArray<SlotSuggestionItem>;
        }
    >;
    readonly cancelByToken: (token: string) => Promise<boolean>;
  };
  readonly joinWaitlist: (
    email: string,
    turnstileToken?: string,
  ) => Promise<{ readonly ok: boolean; readonly alreadyJoined: boolean }>;
  readonly reorderFromOrder: (orderId: string) => number;
  readonly rememberTicketCode: (
    ticketCode: string,
    trackingToken?: string,
  ) => void;
  readonly getOrderTrackingToken: (ticketCode: string) => string | undefined;
  readonly generateStripeInvoice: (
    ticketCode: string,
    customerEmail?: string,
    auth?: {
      readonly sessionToken?: string;
      readonly dinerId?: string;
      readonly dinerToken?: string;
      readonly trackingToken?: string;
      readonly sessionId?: string;
    },
  ) => Promise<StripeInvoiceActionResult>;
}

export interface LeaveTableResult {
  readonly ok: boolean;
  readonly reason?: "active_kitchen_order" | "unpaid_share" | "payment_in_progress";
  readonly sharePiasters?: number;
  /** The last guest out: leaving cancels the waiting order and refunds who paid. */
  readonly lastGuest?: boolean;
}
