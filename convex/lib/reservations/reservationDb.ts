/** Reservation lookup, active window queries, and occupancy conflict database helpers. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { generateReservationCode } from "../security/crypto";
import {
  allocateTables,
  BOOKING_GAP_MS,
  cairoLocalDateTimeToUtcMs,
  getSeatingDurationMinutes,
  intervalsOverlap,
  MAADI_FLOOR_TABLE_MAP,
  MAADI_FLOOR_TABLES,
  MAX_SEATING_DURATION_MS,
  parseTimeSlotToMinutes,
  type ExistingReservationInterval,
  type SpatialTableNode,
} from "./reservationEngine";
import {
  loadLiveSessionOccupancyIntervals,
  MAX_FLOOR_TABLES_SCAN,
} from "../tables/tableReservationBlocks";

export {
  collectLinkedIdentityBookings,
  evaluateIdentityAbuseAndMismatch,
  type IdentityGuardResult,
} from "./reservationIdentity";

const WINDOW_QUERY_LIMIT = 200;
const LEGACY_DATE_SCAN_LIMIT = 80;

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = isoDate.split("-");
  const date = new Date(
    Date.UTC(
      Number.parseInt(yStr!, 10),
      Number.parseInt(mStr!, 10) - 1,
      Number.parseInt(dStr!, 10) + deltaDays,
    ),
  );
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function resolveReservationInterval(
  row: Doc<"reservations">,
): { readonly startMs: number; readonly endMs: number } | null {
  if (row.startMs !== undefined && row.endMs !== undefined) {
    return { startMs: row.startMs, endMs: row.endMs };
  }
  const mins = parseTimeSlotToMinutes(row.time);
  if (mins === null) {
    return null;
  }
  const startMs = cairoLocalDateTimeToUtcMs(row.date, mins);
  if (startMs === null) {
    return null;
  }
  const durationMin =
    row.seatingDurationMinutes ?? getSeatingDurationMinutes(row.guests);
  return { startMs, endMs: startMs + durationMin * 60 * 1000 };
}

export async function loadSpatialFloorTables(
  ctx: QueryCtx,
): Promise<ReadonlyArray<SpatialTableNode>> {
  const dbTables = await ctx.db.query("tables").take(MAX_FLOOR_TABLES_SCAN);
  const result: Array<SpatialTableNode> = [];

  for (const canonical of MAADI_FLOOR_TABLES) {
    result.push({
      number: canonical.number,
      seats: canonical.seats,
      shape: canonical.shape,
      zone: canonical.zone,
      x: canonical.x,
      y: canonical.y,
      adjacentTo: canonical.adjacentTo,
    });
  }

  for (const dbRow of dbTables) {
    if (!MAADI_FLOOR_TABLE_MAP.has(dbRow.number)) {
      result.push({
        number: dbRow.number,
        seats: dbRow.seats,
        shape: dbRow.shape,
        zone: dbRow.zone ?? "indoor",
        x: dbRow.x ?? 0,
        y: dbRow.y ?? 0,
        adjacentTo: dbRow.adjacentTo ?? [],
      });
    }
  }
  return result;
}

export async function loadOccupancyIntervalsForWindow(
  ctx: QueryCtx,
  params: {
    readonly tables: ReadonlyArray<SpatialTableNode>;
    readonly rangeStartMs: number;
    readonly rangeEndMs: number;
    readonly dateIso: string;
    readonly nowMs: number;
  },
): Promise<ReadonlyArray<ExistingReservationInterval>> {
  const { tables, rangeStartMs, rangeEndMs, dateIso, nowMs } = params;
  // Pad by BOOKING_GAP_MS on both sides so a new booking that lands within
  // 20 minutes of an existing one on the same table still sees that booking.
  const queryLowerBoundMs =
    rangeStartMs - MAX_SEATING_DURATION_MS - 30 * 60 * 1000 - BOOKING_GAP_MS;
  const queryUpperBoundMs = rangeEndMs + BOOKING_GAP_MS;

  const prevDate = shiftIsoDate(dateIso, -1);
  const nextDate = shiftIsoDate(dateIso, 1);

  const touchesLiveRoom = intervalsOverlap(
    rangeStartMs,
    rangeEndMs,
    nowMs - 4 * 60 * 60 * 1000,
    nowMs + 6 * 60 * 60 * 1000,
  );

  const [
    confirmedIndexed,
    seatedIndexed,
    legacyConfirmedPrev,
    legacyConfirmedSame,
    legacyConfirmedNext,
    legacySeatedSame,
    liveSessionIntervals,
  ] = await Promise.all([
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q
          .eq("status", "confirmed")
          .gte("startMs", queryLowerBoundMs)
          .lte("startMs", queryUpperBoundMs),
      )
      .take(WINDOW_QUERY_LIMIT),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q
          .eq("status", "seated")
          .gte("startMs", queryLowerBoundMs)
          .lte("startMs", queryUpperBoundMs),
      )
      .take(WINDOW_QUERY_LIMIT),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_date", (q) =>
        q.eq("status", "confirmed").eq("date", prevDate),
      )
      .take(LEGACY_DATE_SCAN_LIMIT),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_date", (q) =>
        q.eq("status", "confirmed").eq("date", dateIso),
      )
      .take(LEGACY_DATE_SCAN_LIMIT),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_date", (q) =>
        q.eq("status", "confirmed").eq("date", nextDate),
      )
      .take(LEGACY_DATE_SCAN_LIMIT),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_date", (q) =>
        q.eq("status", "seated").eq("date", dateIso),
      )
      .take(LEGACY_DATE_SCAN_LIMIT),
    touchesLiveRoom
      ? loadLiveSessionOccupancyIntervals(ctx, nowMs)
      : Promise.resolve<ReadonlyArray<ExistingReservationInterval>>([]),
  ]);

  const hasLegacyOverflow = (rows: ReadonlyArray<Doc<"reservations">>) =>
    rows.length >= LEGACY_DATE_SCAN_LIMIT &&
    rows.some((row) => row.startMs === undefined || row.endMs === undefined);

  if (
    confirmedIndexed.length >= WINDOW_QUERY_LIMIT ||
    seatedIndexed.length >= WINDOW_QUERY_LIMIT ||
    hasLegacyOverflow(legacyConfirmedPrev) ||
    hasLegacyOverflow(legacyConfirmedSame) ||
    hasLegacyOverflow(legacyConfirmedNext) ||
    hasLegacyOverflow(legacySeatedSame)
  ) {
    throw new Error(
      `[reservationDb] Occupancy query reached its scan limit for ${dateIso}; refusing to book.`,
    );
  }

  const dedupedRows = new Map<Id<"reservations">, Doc<"reservations">>();
  for (const row of [
    ...confirmedIndexed,
    ...seatedIndexed,
    ...legacyConfirmedPrev,
    ...legacyConfirmedSame,
    ...legacyConfirmedNext,
    ...legacySeatedSame,
  ]) {
    if (row.status === "confirmed" || row.status === "seated") {
      dedupedRows.set(row._id, row);
    }
  }

  const intervals: Array<ExistingReservationInterval> = [...liveSessionIntervals];
  const unallocatedLegacy: Array<{
    readonly row: Doc<"reservations">;
    readonly startMs: number;
    readonly endMs: number;
  }> = [];

  for (const row of dedupedRows.values()) {
    const interval = resolveReservationInterval(row);
    if (!interval) {
      continue;
    }
    if (
      !intervalsOverlap(
        interval.startMs,
        interval.endMs,
        queryLowerBoundMs,
        queryUpperBoundMs,
      )
    ) {
      continue;
    }
    if (row.assignedTableNumbers && row.assignedTableNumbers.length > 0) {
      intervals.push({
        id: String(row._id),
        code: row.code,
        assignedTableNumbers: row.assignedTableNumbers,
        startMs: interval.startMs,
        endMs: interval.endMs,
        status: row.status,
      });
    } else {
      unallocatedLegacy.push({
        row,
        startMs: interval.startMs,
        endMs: interval.endMs,
      });
    }
  }

  if (unallocatedLegacy.length > 0) {
    unallocatedLegacy.sort((a, b) => a.row.createdAtMs - b.row.createdAtMs);
    for (const legacy of unallocatedLegacy) {
      const synthetic = allocateTables({
        tables,
        existingBookings: intervals,
        guests: Math.min(20, Math.max(1, Math.round(legacy.row.guests))),
        startMs: legacy.startMs,
        endMs: legacy.endMs,
        preferredZone: legacy.row.seatingZone ?? "any",
      });
      if (synthetic.ok) {
        intervals.push({
          id: String(legacy.row._id),
          code: legacy.row.code,
          assignedTableNumbers: synthetic.tableNumbers,
          startMs: legacy.startMs,
          endMs: legacy.endMs,
          status: legacy.row.status,
        });
      }
    }
  }

  return intervals;
}

export async function loadWindowBookingsForDate(
  ctx: QueryCtx,
  dateIso: string,
  tables: ReadonlyArray<SpatialTableNode>,
  nowMs: number,
  focusWindow?: { readonly startMs: number; readonly endMs: number },
): Promise<ReadonlyArray<ExistingReservationInterval>> {
  const dayStartMs =
    focusWindow?.startMs ??
    cairoLocalDateTimeToUtcMs(dateIso, 12 * 60) ??
    nowMs;
  const dayEndMs =
    focusWindow?.endMs ??
    (cairoLocalDateTimeToUtcMs(dateIso, 23 * 60 + 30) ?? dayStartMs) +
      MAX_SEATING_DURATION_MS;

  return loadOccupancyIntervalsForWindow(ctx, {
    tables,
    rangeStartMs: dayStartMs,
    rangeEndMs: dayEndMs,
    dateIso,
    nowMs,
  });
}

export async function cancelReleaseJobSafely(
  ctx: MutationCtx,
  jobId: Id<"_scheduled_functions"> | undefined,
): Promise<void> {
  if (!jobId) {
    return;
  }
  try {
    await ctx.scheduler.cancel(jobId);
  } catch {
    // Already executed or cancelled
  }
}

export async function generateUniqueReservationCode(
  ctx: MutationCtx,
): Promise<string> {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = generateReservationCode();
    const exists = await ctx.db
      .query("reservations")
      .withIndex("by_code", (q) => q.eq("code", candidate))
      .first();
    if (!exists) {
      return candidate;
    }
  }
  throw new Error("Could not allocate a unique reservation code after retries");
}
