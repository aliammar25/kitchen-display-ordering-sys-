/** Mappers converting Convex menu and order documents into frontend domain models. */
import type { MenuItemDoc, OrderDoc } from "@/data/api";
import { MENU_DISHES, type MenuDish } from "@/data/catalog/menu-catalog";
import type {
  AvatarStyle,
  CartModifierSelection,
  KdsOrderItemSummary,
  KitchenOrder,
  MemberGender,
} from "@/domain/contracts";

export const LOCAL_MENU_STORAGE_KEY = "krave-local-menu-v1";
const CLIENT_DINER_ID_KEY = "krave-client-diner-id";
const LOCAL_USERS_REGISTRY_KEY = "krave-local-users-v2";

export interface LocalStoredUser {
  readonly id: string;
  readonly name: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email: string;
  readonly phone?: string;
  readonly gender?: MemberGender;
  readonly birthday?: string;
  readonly avatarId: number;
  readonly avatarStyle?: AvatarStyle;
  readonly avatarImageUrl?: string;
  readonly dietaryNote: string;
  readonly joinedAtIso: string;
}

let memoryDinerId: string | undefined;

export function getOrCreateClientDinerId(): string {
  try {
    const existing = window.localStorage.getItem(CLIENT_DINER_ID_KEY);
    if (existing) {
      return existing;
    }
    const created = `diner-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(CLIENT_DINER_ID_KEY, created);
    return created;
  } catch {
    memoryDinerId ??= `diner-${crypto.randomUUID()}`;
    return memoryDinerId;
  }
}

export function readLocalUsers(): Array<LocalStoredUser> {
  try {
    const raw = window.localStorage.getItem(LOCAL_USERS_REGISTRY_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as Array<LocalStoredUser>) : [];
  } catch {
    return [];
  }
}

export function writeLocalUsers(users: ReadonlyArray<LocalStoredUser>): void {
  try {
    window.localStorage.setItem(LOCAL_USERS_REGISTRY_KEY, JSON.stringify(users));
  } catch {
  }
}

export function resolveModifiersForReorder(
  dish: MenuDish,
  item: KdsOrderItemSummary,
): {
  readonly requiredOption: CartModifierSelection;
  readonly extras: ReadonlyArray<CartModifierSelection>;
} | null {
  const defaultOption = dish.requiredOptions[0];
  if (!defaultOption) {
    return null;
  }
  const matchedRequired =
    (item.requiredOption
      ? dish.requiredOptions.find((opt) => opt.id === item.requiredOption?.id)
      : undefined) ??
    dish.requiredOptions.find(
      (opt) =>
        item.modifiersSummaryEn
          .toLowerCase()
          .includes(opt.labelEn.toLowerCase()) ||
        item.modifiersSummaryAr.includes(opt.labelAr),
    ) ??
    defaultOption;

  const matchedExtras: Array<CartModifierSelection> =
    item.extras && item.extras.length > 0
      ? item.extras
          .map((saved) => dish.extras.find((extra) => extra.id === saved.id))
          .filter((extra): extra is CartModifierSelection => Boolean(extra))
      : dish.extras.filter(
          (extra) =>
            item.modifiersSummaryEn
              .toLowerCase()
              .includes(extra.labelEn.toLowerCase()) ||
            item.modifiersSummaryAr.includes(extra.labelAr),
        );

  return { requiredOption: matchedRequired, extras: matchedExtras };
}

export function mapOrderDoc(
  doc: OrderDoc,
  myTicketSet: ReadonlySet<string>,
): KitchenOrder {
  return {
    id: doc.ticketCode,
    sessionId: doc.sessionId,
    memberId: doc.memberId,
    tableNumber: doc.tableNumber,
    guestName: doc.guestName,
    status: doc.status,
    createdAtMs: doc.createdAtMs,
    subtotalPiasters: doc.subtotalPiasters,
    servicePiasters: doc.servicePiasters,
    vatPiasters: doc.vatPiasters,
    tipPercent: doc.tipPercent,
    tipPiasters: doc.tipPiasters,
    totalPiasters: doc.totalPiasters,
    allergyAlert: doc.allergyAlert,
    bumpedAtMs: doc.bumpedAtMs,
    recalledAtMs: doc.recalledAtMs,
    paymentMethod: doc.paymentMethod,
    paymentStatus: doc.paymentStatus,
    paidChannel: doc.paidChannel,
    paidSharePiasters: doc.paidSharePiasters,
    paidAtMs: doc.paidAtMs,
    splitShares: doc.splitShares,
    payByMs: doc.payByMs,
    dishRemoval: doc.dishRemoval,
    cancelledAtMs: doc.cancelledAtMs,
    cancelledReason: doc.cancelledReason,
    cancellationCode: doc.cancellationCode,
    refundStatus: doc.refundStatus,
    refundAmountPiasters: doc.refundAmountPiasters,
    refundId: doc.refundId,
    refundedPiasters: doc.refundedPiasters,
    refundedAtMs: doc.refundedAtMs,
    refundError: doc.refundError,
    stripePaymentIntentId: doc.stripePaymentIntentId,
    doubleCollectionAlert: doc.doubleCollectionAlert,
    doubleCollectionPaymentIntentId: doc.doubleCollectionPaymentIntentId,
    doubleCollectionRefundId: doc.doubleCollectionRefundId,
    stripeReceiptUrl: doc.stripeReceiptUrl,
    stripeInvoiceId: doc.stripeInvoiceId,
    stripeInvoiceUrl: doc.stripeInvoiceUrl,
    stripeInvoicePdfUrl: doc.stripeInvoicePdfUrl,
    placedByMe: myTicketSet.has(doc.ticketCode),
    items: doc.items,
  };
}

export function mapMenuItemToDish(doc: MenuItemDoc): MenuDish {
  return {
    id: doc.id,
    slug: doc.slug,
    category: doc.category,
    station: doc.station,
    nameEn: doc.nameEn,
    nameAr: doc.nameAr,
    descEn: doc.descEn,
    descAr: doc.descAr,
    pricePiasters: doc.pricePiasters,
    kcal: doc.kcal,
    specEn: doc.specEn,
    specAr: doc.specAr,
    image: doc.image,
    tags: doc.tags,
    allergensEn: doc.allergensEn,
    allergensAr: doc.allergensAr,
    requiredLabelEn: doc.requiredLabelEn,
    requiredLabelAr: doc.requiredLabelAr,
    requiredOptions: doc.requiredOptions,
    extras: doc.extras,
    soldOut: doc.soldOut,
    isArchived: doc.isArchived,
    imageStorageId: doc.imageStorageId,
    sortOrder: doc.sortOrder,
  };
}

export function findDishInList(
  dishes: ReadonlyArray<MenuDish>,
  slugOrId: string,
): MenuDish | undefined {
  return dishes.find((d) => d.id === slugOrId || d.slug === slugOrId);
}

export function loadLocalMenuDishes(): Array<MenuDish> {
  try {
    const raw = window.localStorage.getItem(LOCAL_MENU_STORAGE_KEY);
    if (!raw) {
      return [...MENU_DISHES];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as Array<MenuDish>;
    }
  } catch {
  }
  return [...MENU_DISHES];
}

export function saveLocalMenuDishes(dishes: ReadonlyArray<MenuDish>): void {
  try {
    window.localStorage.setItem(LOCAL_MENU_STORAGE_KEY, JSON.stringify(dishes));
  } catch {
  }
}
