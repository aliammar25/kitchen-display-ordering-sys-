/** Computes live upcoming reservation hold windows shown on the dining-room floor plan. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import {
  formatUtcMsToCairoTimeLabel,
  getSeatingDurationMinutes,
  GRACE_PERIOD_MS,
  MAADI_FLOOR_TABLE_MAP,
  MAADI_FLOOR_TABLES,
  MAX_SEATING_DURATION_MS,
  PRE_ARRIVAL_BLOCK_MS,
  type ExistingReservationInterval,
  type TableZone,
} from "../reservations/reservationEngine";
import { loadConfirmedBookingWindow, pickNextBookingForTable } from "./nextBooking";
import { getCairoServiceDayKey } from "../core/venueTime";
import { getVisitReleaseInfo, isSessionStale } from "./tableHelpers";
import { isWalkInAllowed, LEAVING_GRACE_MS } from "./visitIdle";
import { activeClearingUntilMs } from "./tableSessionClose";

export const MAX_FLOOR_TABLES_SCAN = 128;

export interface ActiveReservationBlock {
  readonly reservationId: Id<"reservations">;
  readonly memberId?: Id<"members">;
  readonly status: "confirmed" | "seated";
  readonly reservedUntilLabel: string;
  readonly reservedForCode: string;
  readonly startMs: number;
  readonly endMs: number;
  /** The guest whose booking holds the table; shown to staff, never to the public floor. */
  readonly name: string;
  readonly guests: number;
  readonly specialRequest?: string;
}

export interface UpcomingReservationBlock {
  readonly reservationId: Id<"reservations">;
  readonly memberId?: Id<"members">;
  /** Server-only: lets the booking's own party claim it early. Never sent to clients. */
  readonly code: string;
  readonly startLabel: string;
  readonly startMs: number;
}

export async function resolveActiveReservationBlocks(
  ctx: QueryCtx,
  now: number,
): Promise<Map<string, ActiveReservationBlock>> {
  const [confirmedCandidates, seatedCandidates] = await Promise.all([
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q
          .eq("status", "confirmed")
          .gte("startMs", now - 60 * 60 * 1000)
          .lte("startMs", now + PRE_ARRIVAL_BLOCK_MS),
      )
      .take(100),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q
          .eq("status", "seated")
          .gte("startMs", now - 4 * 60 * 60 * 1000)
          .lte("startMs", now + PRE_ARRIVAL_BLOCK_MS),
      )
      .take(100),
  ]);

  const blocks = new Map<string, ActiveReservationBlock>();

  for (const res of confirmedCandidates) {
    if (res.startMs === undefined || !res.assignedTableNumbers?.length) {
      continue;
    }
    const windowStart = res.startMs - PRE_ARRIVAL_BLOCK_MS;
    const graceEnd = res.graceExpiresAtMs ?? res.startMs + GRACE_PERIOD_MS;
    const endMs = res.endMs ?? res.startMs + MAX_SEATING_DURATION_MS;
    if (now < windowStart || now > graceEnd) {
      continue;
    }
    const untilLabel = formatUtcMsToCairoTimeLabel(graceEnd, false);
    for (const tableNum of res.assignedTableNumbers) {
      blocks.set(tableNum, {
        reservationId: res._id,
        memberId: res.memberId,
        status: "confirmed",
        reservedUntilLabel: untilLabel,
        reservedForCode: res.code,
        startMs: res.startMs,
        endMs,
        name: res.name,
        guests: res.guests,
        specialRequest: res.specialRequest?.trim() || undefined,
      });
    }
  }

  for (const res of seatedCandidates) {
    if (res.startMs === undefined || !res.assignedTableNumbers?.length) {
      continue;
    }
    const windowStart = res.startMs - PRE_ARRIVAL_BLOCK_MS;
    const endMs = Math.max(
      res.endMs ?? res.startMs + MAX_SEATING_DURATION_MS,
      res.startMs + getSeatingDurationMinutes(res.guests) * 60 * 1000,
    );
    const linkedSession = await ctx.db
      .query("tableSessions")
      .withIndex("by_reservation", (q) => q.eq("reservationId", res._id))
      .first();
    const hasLiveLinkedSession =
      linkedSession !== null && !(await isSessionStale(ctx, linkedSession, now));
    if (now < windowStart || (now > endMs && !hasLiveLinkedSession)) {
      continue;
    }
    const effectiveUntilMs = hasLiveLinkedSession
      ? Math.max(endMs, now + PRE_ARRIVAL_BLOCK_MS)
      : endMs;
    const untilLabel = formatUtcMsToCairoTimeLabel(effectiveUntilMs, false);
    for (const tableNum of res.assignedTableNumbers) {
      if (!blocks.has(tableNum)) {
        blocks.set(tableNum, {
          reservationId: res._id,
          memberId: res.memberId,
          status: "seated",
          reservedUntilLabel: untilLabel,
          reservedForCode: res.code,
          startMs: res.startMs,
          endMs: effectiveUntilMs,
          name: res.name,
          guests: res.guests,
          specialRequest: res.specialRequest?.trim() || undefined,
        });
      }
    }
  }

  return blocks;
}

/**
 * Projects live, non-stale table sessions into reservation-compatible occupancy intervals
 * so same-day bookings never double-book physically occupied tables.
 */
export async function loadLiveSessionOccupancyIntervals(
  ctx: QueryCtx,
  now: number,
): Promise<ReadonlyArray<ExistingReservationInterval>> {
  const activeSessions = await ctx.db
    .query("tableSessions")
    .withIndex("by_status", (q) => q.eq("status", "active"))
    .take(MAX_FLOOR_TABLES_SCAN);

  const intervals: Array<ExistingReservationInterval> = [];
  for (const session of activeSessions) {
    if (
      session.status !== "active" ||
      getCairoServiceDayKey(session.openedAtMs) !== getCairoServiceDayKey(now)
    ) {
      continue;
    }
    // One release lookup per session: it decides staleness and projects the end
    // (no-order or after-meal release, or a pre-arrival hold while paid food cooks).
    const release = await getVisitReleaseInfo(ctx, session);
    if (release !== null && now >= release.releaseAtMs) {
      continue;
    }
    const projectedEndMs = release?.releaseAtMs ?? now + PRE_ARRIVAL_BLOCK_MS;
    intervals.push({
      id: session.reservationId
        ? String(session.reservationId)
        : `session:${String(session._id)}`,
      assignedTableNumbers: [session.tableNumber],
      startMs: session.openedAtMs,
      endMs: projectedEndMs,
      status: "seated",
    });
  }

  return intervals;
}

export async function buildEnrichedFloorTables(
  ctx: QueryCtx,
  now: number,
  options?: {
    readonly includeDinerIdentities?: boolean;
    /** Booking guest names, for staff who greet the party by name (never the public floor). */
    readonly includeBookingNames?: boolean;
  },
) {
  const includeDinerIdentities = Boolean(options?.includeDinerIdentities);
  const includeBookingNames = Boolean(options?.includeBookingNames);
  const [dbTables, reservationBlocks, bookingWindow] = await Promise.all([
    ctx.db.query("tables").take(MAX_FLOOR_TABLES_SCAN),
    resolveActiveReservationBlocks(ctx, now),
    loadConfirmedBookingWindow(ctx, now),
  ]);

  // Earliest row wins, matching the .first() lookups used when seating and closing.
  const dbByNumber = new Map(dbTables.toReversed().map((t) => [t.number, t]));
  const allNumbers = new Set<string>([
    ...MAADI_FLOOR_TABLES.map((t) => t.number),
    ...dbTables.map((t) => t.number),
  ]);
  const sortedNumbers = [...allNumbers].toSorted(
    (a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10),
  );

  return Promise.all(
    sortedNumbers.map(async (tableNumber) => {
      const dbTable = dbByNumber.get(tableNumber);
      const canonical = MAADI_FLOOR_TABLE_MAP.get(tableNumber);
      const seats = canonical?.seats ?? dbTable?.seats ?? 4;
      const shape = canonical?.shape ?? dbTable?.shape ?? "round";
      const zone: TableZone = canonical?.zone ?? dbTable?.zone ?? "indoor";
      const x = canonical?.x ?? dbTable?.x ?? 0;
      const y = canonical?.y ?? dbTable?.y ?? 0;
      const adjacentTo = canonical?.adjacentTo ?? dbTable?.adjacentTo ?? [];
      const block = reservationBlocks.get(tableNumber);
      const clearingUntilMs = activeClearingUntilMs(dbTable, now);

      // Security: NEVER expose raw diner IDs, memberIds, dinerTokens, or raw reservation codes publicly.
      const freePayload = async () => {
        const nextBooking = pickNextBookingForTable(bookingWindow, tableNumber, now, {
          onlyToday: true,
        });
        return {
          number: tableNumber,
          seats,
          shape,
          zone,
          x,
          y,
          adjacentTo: [...adjacentTo],
        occupied: false,
        activeSessionId: undefined as string | undefined,
        reserved: Boolean(block),
          reservedStatus: block?.status,
          reservedUntilLabel: block?.reservedUntilLabel,
          extraSeats: 0,
          openedAtMs: undefined as number | undefined,
          visit: undefined as FloorVisit | undefined,
          clearingUntilMs,
          clearing: clearingUntilMs !== undefined,
          readyAtMs: clearingUntilMs,
          finishByMs: nextBooking?.finishByMs,
          bookingStartMs: nextBooking?.startMs,
          // A held booking wins over a later one; both name the guest floor staff greet.
          bookingName: includeBookingNames
            ? (block?.name ?? nextBooking?.name)
            : undefined,
          bookingGuests: includeBookingNames
            ? (block?.guests ?? nextBooking?.guests)
            : undefined,
          bookingSpecialRequest: includeBookingNames
            ? (block?.specialRequest ?? nextBooking?.specialRequest)
            : undefined,
          // Too close to the next booking for a walk-in to sit (the open step refuses it too).
          walkInBlocked:
            nextBooking !== null && !isWalkInAllowed({ now, finishByMs: nextBooking.finishByMs }),
          activeDiners: [] as Array<{
            readonly slot: number;
            readonly name: string;
            readonly avatarId: number;
            readonly avatarStyle?: "face" | "initials";
            readonly avatarImageUrl?: string;
          }>,
        };
      };

      if (!dbTable?.activeSessionId) {
        return freePayload();
      }
      const session = await ctx.db.get("tableSessions", dbTable.activeSessionId);
      if (!session || (await isSessionStale(ctx, session, now))) {
        return freePayload();
      }
      const extraSeats = session.extraSeats ?? 0;
      // Dish counts only ride along for staff who may merge seats; the public floor skips the reads.
      const seatCounts = includeDinerIdentities
        ? await loadSeatDishCounts(ctx, session._id)
        : null;
      const nextBooking = pickNextBookingForTable(bookingWindow, tableNumber, now, {
        excludeReservationId: session.reservationId,
        onlyToday: true,
      });
      return {
        number: tableNumber,
        // Capacity for this visit: the table's own seats plus any the cashier added.
        seats: seats + extraSeats,
        shape,
        zone,
        x,
        y,
        adjacentTo: [...adjacentTo],
        occupied: true,
        // Staff use this to prove the dialog they opened is still this party's.
        activeSessionId: session._id as string,
        reserved: false,
        reservedStatus: undefined as "confirmed" | "seated" | undefined,
        reservedUntilLabel: undefined as string | undefined,
        extraSeats,
        openedAtMs: session.openedAtMs,
        visit: await floorVisit(ctx, session),
        clearingUntilMs,
        clearing: clearingUntilMs !== undefined,
        readyAtMs: clearingUntilMs,
        finishByMs: nextBooking?.finishByMs,
        bookingStartMs: nextBooking?.startMs,
        walkInBlocked: false,
        activeDiners: session.diners.map((d, index) =>
          includeDinerIdentities
            ? {
                slot: index,
                name: d.name,
                avatarId: d.avatarId,
                avatarStyle: d.avatarStyle,
                avatarImageUrl: d.avatarImageUrl,
                joinedAtMs: d.joinedAtMs,
                bagDishes: seatCounts?.get(d.id)?.bagDishes ?? 0,
                orderDishes: seatCounts?.get(d.id)?.orderDishes ?? 0,
                orderCount: seatCounts?.get(d.id)?.orderCount ?? 0,
              }
            : {
                slot: index,
                name: "Guest",
                avatarId: 0,
              },
        ),
      };
    }),
  );
}

export interface FloorDinerCounts {
  readonly bagDishes: number;
  readonly orderDishes: number;
  readonly orderCount: number;
}

/** Per-seat dish counts for the merge dialog: bag lines plus placed orders, keyed by diner id. */
async function loadSeatDishCounts(
  ctx: QueryCtx,
  sessionId: Id<"tableSessions">,
): Promise<Map<string, FloorDinerCounts>> {
  const [bagLines, sessionOrders] = await Promise.all([
    ctx.db
      .query("cartItems")
      .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
      .take(200),
    ctx.db
      .query("orders")
      .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
      .take(100),
  ]);
  const counts = new Map<string, { bagDishes: number; orderDishes: number; orderCount: number }>();
  const bucket = (dinerId: string) => {
    let entry = counts.get(dinerId);
    if (!entry) {
      entry = { bagDishes: 0, orderDishes: 0, orderCount: 0 };
      counts.set(dinerId, entry);
    }
    return entry;
  };
  for (const line of bagLines) {
    bucket(line.ownerDinerId).bagDishes += line.quantity;
  }
  for (const order of sessionOrders) {
    if (order.status === "cancelled") {
      continue;
    }
    const touched = new Set<string>();
    for (const item of order.items) {
      if (item.ownerDinerId === undefined) {
        continue;
      }
      bucket(item.ownerDinerId).orderDishes += item.quantity;
      touched.add(item.ownerDinerId);
    }
    // Orders placed for (or by) a diner with no items matched still count as theirs.
    if (order.dinerId !== undefined) {
      touched.add(order.dinerId);
    }
    if (order.targetDinerId !== undefined) {
      touched.add(order.targetDinerId);
    }
    for (const dinerId of touched) {
      bucket(dinerId).orderCount += 1;
    }
  }
  return counts;
}

/** What floor staff need about a seated party's clock. */
export interface FloorVisit {
  /** When the table frees itself; null while food is cooking. */
  readonly releaseAtMs: number | null;
  readonly releaseMode: "no_order" | "after_meal" | null;
  readonly lastServedAtMs: number | null;
  /** Someone tapped "We've all left": the table frees at this time unless a tablemate answers. */
  readonly leavingReleaseAtMs: number | null;
}

async function floorVisit(
  ctx: QueryCtx,
  session: Doc<"tableSessions">,
): Promise<FloorVisit> {
  const release = await getVisitReleaseInfo(ctx, session);
  return {
    releaseAtMs: release?.releaseAtMs ?? null,
    releaseMode: release?.releaseMode ?? null,
    lastServedAtMs: release?.lastServedAtMs ?? null,
    leavingReleaseAtMs:
      session.leavingRequestedAtMs === undefined ? null : session.leavingRequestedAtMs + LEAVING_GRACE_MS,
  };
}
