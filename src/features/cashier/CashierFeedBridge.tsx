/** Live subscription bridge feeding unpaid counter holds and paid receipts to the cashier desk. */
import { useCallback, useMemo, type ReactNode } from "react";
import {
  mapOrderDoc,
  useKraveStore,
  type KitchenOrder,
} from "@/app/store/store-context";
import {
  useBackendMode,
  useCashierBackend,
  useTableSeatChanges,
  type FloorTableDoc,
  type StaffReservationDoc,
  type TableSeatChanges,
  type UpdateReservationStatusResult,
} from "@/data/api";
import type { ReservationStatus } from "@/domain/contracts";
import type { ForceCloseResult } from "@/features/staff/force-close-result";

export type RemoveLeftGuestItemResult =
  | { readonly ok: true; readonly outcome: "removed" | "cancelled"; readonly totalPiasters: number }
  | { readonly ok: false; readonly errorCode: string; readonly errorEn: string; readonly errorAr: string };

export interface RemoveLeftGuestItemArgs {
  readonly ticketCode: string;
  readonly itemIndex: number;
  readonly expectedDishId: string;
  readonly expectedOwnerDinerId: string;
  readonly expectedQuantity?: number;
  readonly expectedLineTotalPiasters?: number;
  readonly expectedItemCount?: number;
}


export interface LeftGuestItem {
  /** Position in the order's items array. */
  readonly index: number;
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly lineTotalPiasters: number;
  readonly ownerName: string;
  /** Empty for a line with no owner. */
  readonly ownerDinerId: string;
  readonly reason: "left" | "sold_out";
}

/** A pending hold plus the dishes whose owner already left the table. */
export interface CashierPendingHold extends KitchenOrder {
  readonly leftGuestItems?: ReadonlyArray<LeftGuestItem>;
}

export interface CashierFeed {
  readonly isHydrating: boolean;
  readonly pendingHolds: ReadonlyArray<CashierPendingHold>;
  readonly paidOrders: ReadonlyArray<KitchenOrder>;
  readonly todayCollectedPiasters: number;
  readonly todayPaidCount: number;
  readonly reservations: ReadonlyArray<StaffReservationDoc>;
  readonly occupiedTables: ReadonlyArray<FloorTableDoc>;
  readonly updateReservationStatus: (
    code: string,
    status: ReservationStatus,
    tableNumber?: string,
  ) => Promise<UpdateReservationStatusResult>;
  readonly forceCloseTableSession: (
    tableNumber: string,
    expectedSessionId?: string,
  ) => Promise<ForceCloseResult>;
  /** Takes a dish whose owner left off a counter order. Needs the live backend. */
  readonly removeLeftGuestItem: (
    args: RemoveLeftGuestItemArgs,
  ) => Promise<RemoveLeftGuestItemResult>;
  /** Missing offline: seat changes need the live backend. */
  readonly seatChanges?: TableSeatChanges;
}

const EMPTY_TICKET_SET = new Set<string>();

function ConvexCashierFeed({
  children,
}: {
  readonly children: (feed: CashierFeed) => ReactNode;
}) {
  const { authSessionToken, account } = useKraveStore();
  const isAuthorized =
    Boolean(authSessionToken) &&
    (account?.role === "cashier" || account?.role === "admin");

  const {
    ordersPayload,
    reservations: remoteReservations,
    floorTables: remoteFloorTables,
    updateReservationStatus: mUpdateResStatus,
    forceCloseTableSession: mForceCloseTable,
    removeLeftGuestItem: mRemoveLeftGuestItem,
  } = useCashierBackend(
    isAuthorized && authSessionToken ? authSessionToken : null,
  );
  const seatChanges = useTableSeatChanges(
    isAuthorized && authSessionToken ? authSessionToken : null,
  );

  const pendingHolds = useMemo<ReadonlyArray<CashierPendingHold>>(
    () =>
      (ordersPayload?.pendingHolds ?? []).map((doc) => ({
        ...mapOrderDoc(doc, EMPTY_TICKET_SET),
        leftGuestItems: (
          doc as typeof doc & {
            readonly leftGuestItems?: ReadonlyArray<LeftGuestItem>;
          }
        ).leftGuestItems,
      })),
    [ordersPayload],
  );

  const paidOrders = useMemo<ReadonlyArray<KitchenOrder>>(
    () =>
      (ordersPayload?.paidOrders ?? []).map((doc) =>
        mapOrderDoc(doc, EMPTY_TICKET_SET),
      ),
    [ordersPayload],
  );

  const occupiedTables = useMemo<ReadonlyArray<FloorTableDoc>>(
    () => (remoteFloorTables ?? []).filter((t) => t.occupied),
    [remoteFloorTables],
  );

  const updateReservationStatus = useCallback(
    async (
      code: string,
      status: ReservationStatus,
      tableNumber?: string,
    ): Promise<UpdateReservationStatusResult> => {
      if (!authSessionToken) {
        return {
          ok: false,
          errorEn: "Session expired.",
          errorAr: "انتهت الجلسة.",
        };
      }
      try {
        return await mUpdateResStatus({
          sessionToken: authSessionToken,
          code,
          status,
          tableNumber,
        });
      } catch {
        return {
          ok: false,
          errorEn: "Could not update reservation status.",
          errorAr: "تعذر تحديث حالة الحجز.",
        };
      }
    },
    [authSessionToken, mUpdateResStatus],
  );

  const forceCloseTableSession = useCallback(
    async (tableNumber: string, expectedSessionId?: string): Promise<ForceCloseResult> => {
      if (!authSessionToken) {
        return { ok: false };
      }
      try {
        const res = await mForceCloseTable({
          sessionToken: authSessionToken,
          tableNumber,
          expectedSessionId,
        });
        return res.ok
          ? { ok: true }
          : { ok: false, sessionChanged: res.reason === "session_changed" };
      } catch {
        return { ok: false };
      }
    },
    [authSessionToken, mForceCloseTable],
  );

  const removeLeftGuestItem = useCallback(
    async (args: RemoveLeftGuestItemArgs): Promise<RemoveLeftGuestItemResult> => {
      if (!authSessionToken) {
        return {
          ok: false,
          errorCode: "unauthorized",
          errorEn: "Your session has expired. Sign in again.",
          errorAr: "انتهت جلستك. سجل دخول تاني.",
        };
      }
      try {
        return await mRemoveLeftGuestItem({ sessionToken: authSessionToken, ...args });
      } catch {
        return {
          ok: false,
          errorCode: "request_failed",
          errorEn: "Could not remove that dish. Try again.",
          errorAr: "مقدرناش نشيل الطبق ده. جرب تاني.",
        };
      }
    },
    [authSessionToken, mRemoveLeftGuestItem],
  );

  const todayCollectedPiasters = ordersPayload?.todayCollectedPiasters ?? 0;
  const todayPaidCount = ordersPayload?.todayPaidCount ?? paidOrders.length;

  return children({
    isHydrating:
      isAuthorized &&
      (ordersPayload === undefined || remoteReservations === undefined),
    pendingHolds,
    paidOrders,
    todayCollectedPiasters,
    todayPaidCount,
    reservations: remoteReservations ?? [],
    occupiedTables,
    updateReservationStatus,
    forceCloseTableSession,
    removeLeftGuestItem,
    seatChanges,
  });
}

function LocalCashierFeed({
  children,
}: {
  readonly children: (feed: CashierFeed) => ReactNode;
}) {
  const {
    isHydratingOrders,
    orders,
    pendingCashierHolds,
    reservations,
    floorTables,
    leaveTable,
    localAdminMenu,
  } = useKraveStore();

  const paidOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.paymentStatus === "paid" && o.status !== "cancelled",
      ),
    [orders],
  );

  const occupiedTables = useMemo<ReadonlyArray<FloorTableDoc>>(
    () =>
      floorTables
        .filter((t) => t.occupied)
        .map((t) => ({
          number: t.number,
          seats: t.seats,
          shape: t.shape,
          zone: t.zone,
          x: t.x,
          y: t.y,
          adjacentTo: t.adjacentTo,
          occupied: true,
          openedAtMs: t.openedAtMs,
          activeDiners: t.activeDiners.map((d, idx) => ({
            slot: idx,
            name: d.name,
            avatarId: d.avatarId,
            avatarStyle: d.avatarStyle,
            avatarImageUrl: d.avatarImageUrl,
          })),
        })),
    [floorTables],
  );

  const mappedReservations = useMemo<ReadonlyArray<StaffReservationDoc>>(
    () =>
      reservations.map((r) => ({
        _id: r.id,
        code: r.id,
        name: r.name,
        phone: r.phone,
        email: r.email,
        date: r.date,
        time: r.time,
        guests: r.guests,
        status: r.status ?? "confirmed",
        assignedTableNumbers: r.assignedTableNumbers,
        assignedZone: r.assignedZone,
        seatingZone: r.seatingZone,
        occasion: r.occasion,
        specialRequest: r.specialRequest,
        startMs: r.startMs,
        endMs: r.endMs,
        graceExpiresAtMs: r.graceExpiresAtMs,
        seatingDurationMinutes: r.seatingDurationMinutes,
        createdAtMs: r.createdAtMs,
      })),
    [reservations],
  );

  const updateReservationStatus = useCallback(
    async (
      code: string,
      status: ReservationStatus,
      tableNumber?: string,
    ): Promise<UpdateReservationStatusResult> => {
      localAdminMenu?.updateReservationStatus(code, status, tableNumber);
      return { ok: true };
    },
    [localAdminMenu],
  );

  const forceCloseTableSession = useCallback(async (): Promise<ForceCloseResult> => {
    await leaveTable();
    return { ok: true };
  }, [leaveTable]);

  const removeLeftGuestItem = useCallback(
    async (): Promise<RemoveLeftGuestItemResult> => ({
      ok: false,
      errorCode: "unavailable_offline",
      errorEn: "Removing a left guest's dish needs the live counter.",
      errorAr: "شيل طبق ضيف مشي محتاج الكاشير الشغال.",
    }),
    [],
  );

  return children({
    isHydrating: isHydratingOrders,
    pendingHolds: pendingCashierHolds,
    paidOrders,
    todayCollectedPiasters: paidOrders.reduce(
      (sum, o) => sum + o.totalPiasters,
      0,
    ),
    todayPaidCount: paidOrders.length,
    reservations: mappedReservations,
    occupiedTables,
    updateReservationStatus,
    forceCloseTableSession,
    removeLeftGuestItem,
  });
}

export function CashierFeedBridge({
  children,
}: {
  readonly children: (feed: CashierFeed) => ReactNode;
}) {
  const backendMode = useBackendMode();
  return backendMode.isRemoteActive ? (
    <ConvexCashierFeed>{children}</ConvexCashierFeed>
  ) : (
    <LocalCashierFeed>{children}</LocalCashierFeed>
  );
}
