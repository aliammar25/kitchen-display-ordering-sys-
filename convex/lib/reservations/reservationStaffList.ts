/**
 * The staff booking list (`listAllReservations`) and lookup (`lookupStaffReservations`).
 *
 * Unfiltered staff views load today's (Cairo service day) + upcoming confirmed and
 * seated bookings via date-indexed queries, sorted ascending by arrival time so
 * tonight's arrivals always sit at the top even when hundreds of rows exist. Recent
 * completed/cancelled/no-show rows follow only as a small tail.
 *
 * Floor staff may read the list so they can greet arriving parties by name, with
 * phone and email blanked. Cashier and admin keep full contact details and phone lookup.
 */
import type { Doc } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { requireRole, type MemberRole } from "../auth/rbac";
import { getCairoServiceDayKey } from "../core/venueTime";
import type { ReservationStatus } from "./reservationTime";

export const STAFF_RESERVATION_LIST_MAX = 200;
export const STAFF_RESERVATION_UPCOMING_MAX = 150;
export const STAFF_RESERVATION_SEATED_MAX = 50;
export const STAFF_RESERVATION_PAST_TAIL_MAX = 100;
export const STAFF_RESERVATION_LOOKUP_MAX = 25;

export function canReadReservationContact(role: MemberRole): boolean {
  return role !== "floor";
}

interface ReservationContact {
  readonly phone: string;
  readonly email?: string;
}

/**
 * Drops a booking's phone and email for floor staff, leaving the rest of the row as
 * it was. Returns a copy so callers never mutate a database document.
 */
export function redactReservationContact<T extends ReservationContact>(
  row: T,
  includeContact: boolean,
): T {
  if (includeContact) {
    return row;
  }
  return { ...row, phone: "", email: undefined };
}

export interface StaffReservationSortRow {
  readonly _id: string;
  readonly date: string;
  readonly status: ReservationStatus;
  readonly startMs?: number;
  readonly createdAtMs: number;
}

function compareStartAsc(
  a: StaffReservationSortRow,
  b: StaffReservationSortRow,
): number {
  if (a.startMs !== undefined && b.startMs !== undefined && a.startMs !== b.startMs) {
    return a.startMs - b.startMs;
  }
  const dateCmp = a.date.localeCompare(b.date);
  return dateCmp !== 0
    ? dateCmp
    : (a.startMs ?? a.createdAtMs) - (b.startMs ?? b.createdAtMs);
}

function compareStartDesc(
  a: StaffReservationSortRow,
  b: StaffReservationSortRow,
): number {
  return compareStartAsc(b, a);
}

/**
 * Orders active (confirmed/seated) bookings ascending by start time so tonight's
 * arrivals sit at the top, followed by at most `pastTailMax` recent past rows
 * sorted newest-first. Deduplicates by `_id` with active rows taking precedence.
 */
export function orderStaffReservations<T extends StaffReservationSortRow>(
  activeRows: ReadonlyArray<T>,
  pastRows: ReadonlyArray<T>,
  pastTailMax: number = STAFF_RESERVATION_PAST_TAIL_MAX,
): Array<T> {
  const seen = new Set<string>();
  const uniqueActive: Array<T> = [];
  for (const row of activeRows) {
    if (!seen.has(row._id)) {
      seen.add(row._id);
      uniqueActive.push(row);
    }
  }
  const uniquePast: Array<T> = [];
  for (const row of pastRows) {
    if (!seen.has(row._id)) {
      seen.add(row._id);
      uniquePast.push(row);
    }
  }
  uniqueActive.sort(compareStartAsc);
  uniquePast.sort(compareStartDesc);
  return [...uniqueActive, ...uniquePast.slice(0, Math.max(0, pastTailMax))];
}

export interface ParsedStaffReservationLookup {
  readonly code: string | null;
  readonly phone: string | null;
}

/**
 * Extracts exact-match lookup keys (booking code and/or normalized Egyptian mobile)
 * from a staff search box query.
 */
export function parseStaffReservationLookup(
  rawQuery: string,
): ParsedStaffReservationLookup {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 3) {
    return { code: null, phone: null };
  }
  const phoneDigits = trimmed.replaceAll(/[\s()-]/g, "");
  const phoneMatch = /^(?:\+?20)?0?(1[0125]\d{8})$/.exec(phoneDigits);
  if (phoneMatch) {
    return { code: null, phone: `0${phoneMatch[1]}` };
  }
  const stripped = trimmed.replace(/^#+/, "");
  const compactCode = stripped.replaceAll(/\s+/g, "").toUpperCase();
  const looksLikeCode =
    /^[A-Z0-9-]{4,24}$/.test(compactCode) &&
    (compactCode.startsWith("KR-") || (!/\s/.test(stripped) && /\d/.test(compactCode)));
  return { code: looksLikeCode ? compactCode : null, phone: null };
}

function toStaffReservationRow(
  row: Doc<"reservations">,
  includeContact: boolean,
) {
  return redactReservationContact(
    {
      _id: row._id,
      code: row.code,
      name: row.name,
      phone: row.phone,
      email: row.email,
      date: row.date,
      time: row.time,
      guests: row.guests,
      status: row.status,
      assignedTableNumbers: row.assignedTableNumbers,
      assignedZone: row.assignedZone,
      seatingZone: row.seatingZone,
      occasion: row.occasion,
      specialRequest: row.specialRequest,
      startMs: row.startMs,
      endMs: row.endMs,
      graceExpiresAtMs: row.graceExpiresAtMs,
      seatingDurationMinutes: row.seatingDurationMinutes,
      identityMismatchFlag: row.identityMismatchFlag,
      priorNoShowCount: row.priorNoShowCount,
      repeatedNoShowFlag: row.repeatedNoShowFlag,
      createdAtMs: row.createdAtMs,
      updatedAtMs: row.updatedAtMs,
    },
    includeContact,
  );
}

export async function handleListAllReservations(
  ctx: QueryCtx,
  args: {
    readonly sessionToken: string;
    readonly status?: ReservationStatus;
    readonly date?: string;
  },
) {
  const actor = await requireRole(ctx, args.sessionToken, [
    "floor",
    "cashier",
    "admin",
  ]);
  const includeContact = canReadReservationContact(actor.role);
  const cleanedDate = args.date?.trim();
  const todayKey = getCairoServiceDayKey(Date.now());

  if (args.status && cleanedDate) {
    const rows = await ctx.db
      .query("reservations")
      .withIndex("by_status_and_date", (q) =>
        q.eq("status", args.status!).eq("date", cleanedDate),
      )
      .order("asc")
      .take(STAFF_RESERVATION_LIST_MAX);
    return rows
      .toSorted(compareStartAsc)
      .map((row) => toStaffReservationRow(row, includeContact));
  }

  if (cleanedDate) {
    const rows = await ctx.db
      .query("reservations")
      .withIndex("by_date", (q) => q.eq("date", cleanedDate))
      .order("asc")
      .take(STAFF_RESERVATION_LIST_MAX);
    return rows
      .toSorted(compareStartAsc)
      .map((row) => toStaffReservationRow(row, includeContact));
  }

  if (args.status) {
    if (args.status === "confirmed") {
      const rows = await ctx.db
        .query("reservations")
        .withIndex("by_status_and_date", (q) =>
          q.eq("status", "confirmed").gte("date", todayKey),
        )
        .order("asc")
        .take(STAFF_RESERVATION_UPCOMING_MAX);
      return rows
        .toSorted(compareStartAsc)
        .map((row) => toStaffReservationRow(row, includeContact));
    }
    if (args.status === "seated") {
      const rows = await ctx.db
        .query("reservations")
        .withIndex("by_status_and_date", (q) => q.eq("status", "seated"))
        .order("asc")
        .take(STAFF_RESERVATION_SEATED_MAX);
      return rows
        .toSorted(compareStartAsc)
        .map((row) => toStaffReservationRow(row, includeContact));
    }
    const pastRows = await ctx.db
      .query("reservations")
      .withIndex("by_status_and_date", (q) => q.eq("status", args.status!))
      .order("desc")
      .take(STAFF_RESERVATION_PAST_TAIL_MAX);
    return pastRows
      .toSorted(compareStartDesc)
      .map((row) => toStaffReservationRow(row, includeContact));
  }

  // Unfiltered staff board: today's (Cairo service day) + upcoming confirmed and
  // all live seated bookings via indexes, followed by a small tail of recent past rows.
  const [confirmedRows, seatedRows, completedRows, noShowRows, cancelledRows] =
    await Promise.all([
      ctx.db
        .query("reservations")
        .withIndex("by_status_and_date", (q) =>
          q.eq("status", "confirmed").gte("date", todayKey),
        )
        .order("asc")
        .take(STAFF_RESERVATION_UPCOMING_MAX),
      ctx.db
        .query("reservations")
        .withIndex("by_status_and_date", (q) => q.eq("status", "seated"))
        .order("asc")
        .take(STAFF_RESERVATION_SEATED_MAX),
      ctx.db
        .query("reservations")
        .withIndex("by_status_and_date", (q) => q.eq("status", "completed"))
        .order("desc")
        .take(STAFF_RESERVATION_PAST_TAIL_MAX),
      ctx.db
        .query("reservations")
        .withIndex("by_status_and_date", (q) => q.eq("status", "no_show"))
        .order("desc")
        .take(STAFF_RESERVATION_PAST_TAIL_MAX),
      ctx.db
        .query("reservations")
        .withIndex("by_status_and_date", (q) => q.eq("status", "cancelled"))
        .order("desc")
        .take(STAFF_RESERVATION_PAST_TAIL_MAX),
    ]);

  return orderStaffReservations(
    [...seatedRows, ...confirmedRows],
    [...completedRows, ...noShowRows, ...cancelledRows],
    STAFF_RESERVATION_PAST_TAIL_MAX,
  ).map((row) => toStaffReservationRow(row, includeContact));
}

export async function handleLookupStaffReservations(
  ctx: QueryCtx,
  args: {
    readonly sessionToken: string;
    readonly query: string;
  },
) {
  const actor = await requireRole(ctx, args.sessionToken, [
    "floor",
    "cashier",
    "admin",
  ]);
  const includeContact = canReadReservationContact(actor.role);
  const parsed = parseStaffReservationLookup(args.query);
  if (!parsed.code && !(includeContact && parsed.phone)) {
    return [];
  }

  const queries: Array<Promise<Array<Doc<"reservations">>>> = [];
  if (parsed.code) {
    queries.push(
      ctx.db
        .query("reservations")
        .withIndex("by_code", (q) => q.eq("code", parsed.code!))
        .take(10),
    );
  }
  if (includeContact && parsed.phone) {
    queries.push(
      ctx.db
        .query("reservations")
        .withIndex("by_phone", (q) => q.eq("phone", parsed.phone!))
        .order("desc")
        .take(STAFF_RESERVATION_LOOKUP_MAX),
    );
  }

  const matched = (await Promise.all(queries)).flat();
  const active: Array<Doc<"reservations">> = [];
  const past: Array<Doc<"reservations">> = [];
  for (const row of matched) {
    if (row.status === "confirmed" || row.status === "seated") {
      active.push(row);
    } else {
      past.push(row);
    }
  }
  return orderStaffReservations(
    active,
    past,
    STAFF_RESERVATION_LOOKUP_MAX,
  ).map((row) => toStaffReservationRow(row, includeContact));
}
