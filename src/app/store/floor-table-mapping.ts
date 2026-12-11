/** Maps live Convex floor-table documents into the guest-facing `FloorTableInfo` shape. */
import type { FloorTableDoc } from "@/data/api";
import type { FloorTableInfo, TableDiner } from "@/domain/contracts";
import { FLOOR_TABLES } from "@/data/offline/local-fallback-store";

interface ActiveSessionDinerDoc {
  readonly id: string;
  readonly name: string;
  readonly avatarId: number;
  readonly avatarStyle?: "face" | "initials";
  readonly avatarImageUrl?: string;
  readonly isYou?: boolean;
}

interface ActiveSessionDoc {
  readonly session: {
    readonly tableNumber: string;
    readonly diners: ReadonlyArray<ActiveSessionDinerDoc>;
  };
}

export function buildFloorTableInfos(
  remoteTables: ReadonlyArray<FloorTableDoc> | undefined,
  activeSession: ActiveSessionDoc | null | undefined,
  dinerId: string,
): ReadonlyArray<FloorTableInfo> {
  if (!remoteTables || remoteTables.length === 0) {
    return FLOOR_TABLES.map((table) => ({
      ...table,
      occupied: false,
      reserved: false,
      activePin: undefined,
      activeDiners: [],
    }));
  }

  const myActiveTableNum = activeSession?.session.tableNumber ?? "";
  return remoteTables.map((table) => {
    const isMyActiveTable = Boolean(
      myActiveTableNum && myActiveTableNum === table.number,
    );
    const activeDiners: ReadonlyArray<TableDiner> =
      isMyActiveTable && activeSession
        ? activeSession.session.diners.map((diner) => ({
            id: diner.id,
            name: diner.name,
            avatarId: diner.avatarId,
            avatarStyle: diner.avatarStyle,
            avatarImageUrl: diner.avatarImageUrl,
            isYou: Boolean(diner.isYou || diner.id === dinerId),
          }))
        : table.activeDiners.map((diner) => ({
            id: `t${table.number}-slot-${diner.slot}`,
            name: diner.name,
            avatarId: diner.avatarId,
            avatarStyle: diner.avatarStyle,
            avatarImageUrl: diner.avatarImageUrl,
            isYou: false,
          }));

    return {
      number: table.number,
      seats: table.seats,
      shape: table.shape,
      zone: table.zone,
      x: table.x,
      y: table.y,
      adjacentTo: table.adjacentTo,
      occupied: table.occupied,
      reserved: Boolean(table.reserved),
      reservedStatus: table.reservedStatus,
      reservedUntilLabel: table.reservedUntilLabel,
      openedAtMs: table.openedAtMs,
      clearingUntilMs: table.clearingUntilMs,
      clearing: table.clearing,
      readyAtMs: table.readyAtMs,
      finishByMs: table.finishByMs,
      bookingStartMs: table.bookingStartMs,
      walkInBlocked: table.walkInBlocked,
      activeDiners,
    };
  });
}
