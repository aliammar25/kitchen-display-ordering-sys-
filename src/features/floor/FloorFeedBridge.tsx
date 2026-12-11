/** Live subscription bridge feeding the floor workspace: tables, alerts, and table actions. */
import { useCallback, useMemo, type ReactNode } from "react";
import { useKraveStore } from "@/app/store/store-context";
import {
  useBackendMode,
  useFloorBackend,
  useTableSeatChanges,
  type FloorTableDoc,
  type MoveTableResult,
  type TableSeatChanges,
  type StaffTableAlertDoc,
} from "@/data/api";

export type CloseTableOutcome =
  | "closed"
  | "already_closed"
  | "orders_open"
  | "session_changed"
  | "failed";

export interface FloorFeed {
  readonly isHydrating: boolean;
  readonly tables: ReadonlyArray<FloorTableDoc>;
  readonly alerts: ReadonlyArray<StaffTableAlertDoc>;
  readonly markTableReady: (tableNumber: string) => Promise<boolean>;
  readonly forceCloseTableSession: (
    tableNumber: string,
    expectedSessionId?: string,
  ) => Promise<CloseTableOutcome>;
  /** Missing in the offline demo. */
  readonly seatChanges?: TableSeatChanges;
  /** Missing in the offline demo. Undefined result: the request itself failed. */
  readonly moveTable?: (fromTable: string, toTable: string) => Promise<MoveTableResult | undefined>;
  /** Missing in the offline demo. Keeps a table 15 more minutes for a party yet to order. */
  /** null when held; otherwise why not ("ordered", "limit", "booked", ...). */
  readonly holdForFirstOrder?: (tableNumber: string) => Promise<string | null>;
  /** Floor staff cannot move a party onto a table that is booked now or too soon. */
  readonly cannotMoveOntoBooked?: boolean;
}

function isFloorStaff(role: string | undefined): boolean {
  return role === "floor" || role === "cashier" || role === "admin";
}

function ConvexFloorFeed({
  children,
}: {
  readonly children: (feed: FloorFeed) => ReactNode;
}) {
  const { authSessionToken, account } = useKraveStore();
  const isAuthorized = Boolean(authSessionToken) && isFloorStaff(account?.role);
  const {
    floorTables,
    alerts,
    markTableReady: mMarkReady,
    forceCloseTableSession: mForceClose,
    moveTableSession: mMoveTable,
    holdTableForFirstOrder: mHold,
  } = useFloorBackend(isAuthorized && authSessionToken ? authSessionToken : null);
  const seatChanges = useTableSeatChanges(isAuthorized && authSessionToken ? authSessionToken : null);

  const markTableReady = useCallback(
    async (tableNumber: string): Promise<boolean> => {
      if (!authSessionToken) {
        return false;
      }
      try {
        const res = await mMarkReady({ sessionToken: authSessionToken, tableNumber });
        return res.ok;
      } catch {
        return false;
      }
    },
    [authSessionToken, mMarkReady],
  );

  const forceCloseTableSession = useCallback(
    async (tableNumber: string, expectedSessionId?: string): Promise<CloseTableOutcome> => {
      if (!authSessionToken) {
        return "failed";
      }
      try {
        const res = await mForceClose({
          sessionToken: authSessionToken,
          tableNumber,
          expectedSessionId,
        });
        if (!res.ok) {
          if (res.reason === "orders_open") {
            return "orders_open";
          }
          if (res.reason === "session_changed") {
            return "session_changed";
          }
          return "failed";
        }
        return res.closedCount > 0 ? "closed" : "already_closed";
      } catch {
        return "failed";
      }
    },
    [authSessionToken, mForceClose],
  );

  const moveTable = useCallback(
    async (fromTable: string, toTable: string): Promise<MoveTableResult | undefined> => {
      if (!authSessionToken) {
        return undefined;
      }
      try {
        return await mMoveTable({ sessionToken: authSessionToken, fromTable, toTable });
      } catch {
        return undefined;
      }
    },
    [authSessionToken, mMoveTable],
  );

  const holdForFirstOrder = useCallback(
    async (tableNumber: string): Promise<string | null> => {
      if (!authSessionToken) {
        return "error";
      }
      try {
        const res = await mHold({ sessionToken: authSessionToken, tableNumber });
        return res.ok ? null : (res.reason ?? "error");
      } catch {
        return "error";
      }
    },
    [authSessionToken, mHold],
  );

  return children({
    isHydrating: isAuthorized && (floorTables === undefined || alerts === undefined),
    tables: floorTables ?? [],
    alerts: alerts ?? [],
    markTableReady,
    forceCloseTableSession,
    seatChanges,
    moveTable,
    holdForFirstOrder,
    cannotMoveOntoBooked: account?.role === "floor",
  });
}

function LocalFloorFeed({
  children,
}: {
  readonly children: (feed: FloorFeed) => ReactNode;
}) {
  const { floorTables } = useKraveStore();
  const tables = useMemo<ReadonlyArray<FloorTableDoc>>(
    () =>
      floorTables.map((t) => ({
        number: t.number,
        seats: t.seats,
        shape: t.shape,
        zone: t.zone,
        x: t.x,
        y: t.y,
        adjacentTo: t.adjacentTo,
        occupied: t.occupied,
        reserved: t.reserved,
        reservedStatus: t.reservedStatus,
        reservedUntilLabel: t.reservedUntilLabel,
        openedAtMs: t.openedAtMs,
        clearingUntilMs: t.clearingUntilMs,
        clearing: t.clearing,
        readyAtMs: t.readyAtMs,
        finishByMs: t.finishByMs,
        bookingStartMs: t.bookingStartMs,
        walkInBlocked: t.walkInBlocked,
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
  const markTableReady = useCallback(async (): Promise<boolean> => false, []);
  const forceCloseTableSession = useCallback(
    async (): Promise<CloseTableOutcome> => "failed",
    [],
  );

  return children({
    isHydrating: false,
    tables,
    alerts: [],
    markTableReady,
    forceCloseTableSession,
  });
}

export function FloorFeedBridge({
  children,
}: {
  readonly children: (feed: FloorFeed) => ReactNode;
}) {
  const backendMode = useBackendMode();
  return backendMode.isRemoteActive ? (
    <ConvexFloorFeed>{children}</ConvexFloorFeed>
  ) : (
    <LocalFloorFeed>{children}</LocalFloorFeed>
  );
}
