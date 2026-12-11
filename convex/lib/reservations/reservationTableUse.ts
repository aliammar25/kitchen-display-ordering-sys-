/** Whether a booking's tables are, or were around its start, used by someone at the table. */
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { isSessionStale } from "../tables/tableHelpers";
import {
  formatUtcMsToCairoTimeLabel,
  GRACE_PERIOD_MS,
  type TableZone,
} from "./reservationEngine";
import { scheduleReservationEmail } from "./reservationEmailJobs";
import { loadNextBookingForTable } from "../tables/nextBooking";
import { resolveActiveReservationBlocks } from "../tables/tableReservationBlocks";
import { validateStaffSeatReanchor } from "./reservationState";

/**
 * True when any assigned table is held by an active, non-stale session that is
 * not this booking. Such a booking is never marked no-show: staff handle it,
 * and the party is not punished for waiting at the door.
 */
export async function isAssignedTableOccupiedByOther(
  ctx: QueryCtx | MutationCtx,
  reservation: Pick<Doc<"reservations">, "_id" | "assignedTableNumbers">,
  now: number,
): Promise<boolean> {
  for (const tableNumber of reservation.assignedTableNumbers ?? []) {
    const sessions = await ctx.db
      .query("tableSessions")
      .withIndex("by_table_and_status", (q) =>
        q.eq("tableNumber", tableNumber).eq("status", "active"),
      )
      .take(10);
    for (const session of sessions) {
      if (session.reservationId === reservation._id) {
        continue;
      }
      if (!(await isSessionStale(ctx, session, now))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * True when someone else's visit at one of the booking's tables overlapped its hold
 * (start to start + grace): either a party already sitting there when the booking began,
 * or a party that came and sat without its code. The booking still lapses, but nobody
 * gets a no-show strike for it.
 */
export async function wasTableUsedAroundBooking(
  ctx: MutationCtx,
  reservation: Pick<Doc<"reservations">, "_id" | "assignedTableNumbers">,
  startMs: number,
  holdEndMs: number,
): Promise<boolean> {
  for (const tableNumber of reservation.assignedTableNumbers ?? []) {
    for (const status of ["active", "closed"] as const) {
      const recent = await ctx.db
        .query("tableSessions")
        .withIndex("by_table_and_status", (q) =>
          q.eq("tableNumber", tableNumber).eq("status", status),
        )
        .order("desc")
        .take(20);
      const overlapped = recent.some(
        (session) =>
          session.reservationId !== reservation._id &&
          session.openedAtMs <= holdEndMs &&
          (session.closedAtMs === undefined || session.closedAtMs >= startMs),
      );
      if (overlapped) {
        return true;
      }
    }
  }
  return false;
}

/** A visit linked to this booking is still going (food cooking, guests at the table). */
export async function hasLiveLinkedSession(
  ctx: MutationCtx,
  reservation: Pick<Doc<"reservations">, "_id" | "assignedTableNumbers">,
  now: number,
): Promise<boolean> {
  for (const tableNumber of reservation.assignedTableNumbers ?? []) {
    const sessions = await ctx.db
      .query("tableSessions")
      .withIndex("by_table_and_status", (q) =>
        q.eq("tableNumber", tableNumber).eq("status", "active"),
      )
      .take(10);
    for (const session of sessions) {
      if (session.reservationId === reservation._id && !(await isSessionStale(ctx, session, now))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * After a booking lapses to no-show: strike the member, unless someone sat at the booked
 * table around its time (very likely the party without its code). Then the booking is
 * marked excused, so it never counts toward the booking pause either.
 */
export async function settleNoShowStrike(
  ctx: MutationCtx,
  row: Doc<"reservations">,
  now: number,
): Promise<void> {
  if (row.startMs !== undefined) {
    const holdEndMs = row.graceExpiresAtMs ?? row.startMs + GRACE_PERIOD_MS;
    if (await wasTableUsedAroundBooking(ctx, row, row.startMs, holdEndMs)) {
      await ctx.db.patch("reservations", row._id, { noShowExcused: true });
      return;
    }
  }
  const member = row.memberId ? await ctx.db.get("members", row.memberId) : null;
  if (member) {
    await ctx.db.patch("members", member._id, {
      noShowCount: (member.noShowCount ?? 0) + 1,
      lastNoShowAtMs: now,
    });
  }
  // Tell the guest straight away, with the two-strikes rule, so a pause never comes as a
  // surprise. Old rows caught up by a late sweep get no email.
  if (row.startMs !== undefined && now - row.startMs < 6 * 60 * 60 * 1000) {
    await scheduleReservationEmail(ctx, row, "missed");
  }
}

/** Undo a no-show (staff correction or a late arrival): take back the strike if one was given. */
export async function revokeNoShowStrike(
  ctx: MutationCtx,
  row: Pick<Doc<"reservations">, "_id" | "memberId" | "noShowExcused">,
): Promise<void> {
  if (row.noShowExcused) {
    await ctx.db.patch("reservations", row._id, { noShowExcused: undefined });
    return;
  }
  const member = row.memberId ? await ctx.db.get("members", row.memberId) : null;
  if (member && (member.noShowCount ?? 0) > 0) {
    await ctx.db.patch("members", member._id, { noShowCount: (member.noShowCount ?? 0) - 1 });
  }
}

export interface StaffTableReanchor {
  readonly tableNumber: string;
  readonly zone: TableZone;
}

export type StaffSeatTableCheck =
  | { readonly ok: true; readonly reanchor: StaffTableReanchor | null }
  | { readonly ok: false; readonly errorCode: string; readonly errorEn: string; readonly errorAr: string };

/** Validates an optional staff table override and ensures target tables have no live walk-in session. */
export async function checkTablesForStaffSeat(
  ctx: MutationCtx,
  match: Doc<"reservations">,
  requestedTable: string | undefined,
  now: number,
): Promise<StaffSeatTableCheck> {
  let reanchor: StaffTableReanchor | null = null;
  const trimmed = requestedTable?.trim();
  const activeBlocks = await resolveActiveReservationBlocks(ctx, now);
  if (trimmed) {
    const nextBooking = await loadNextBookingForTable(ctx, trimmed, now, {
      excludeReservationId: match._id,
    });
    const blockOnTarget = activeBlocks.get(trimmed);
    const check = validateStaffSeatReanchor({
      targetTableNumber: trimmed,
      guests: match.guests,
      assignedTableNumbers: match.assignedTableNumbers,
      seatingDurationMinutes: match.seatingDurationMinutes,
      now,
      nextBookingStartMs: nextBooking?.startMs ?? null,
      nextBookingStartLabelEn: nextBooking ? formatUtcMsToCairoTimeLabel(nextBooking.startMs, false) : undefined,
      nextBookingStartLabelAr: nextBooking ? formatUtcMsToCairoTimeLabel(nextBooking.startMs, true) : undefined,
      heldByOtherBooking: blockOnTarget !== undefined && blockOnTarget.reservationId !== match._id,
    });
    if (!check.ok) {
      return check;
    }
    if (check.moved) {
      reanchor = { tableNumber: check.tableNumber, zone: check.zone };
    }
  }

  const tablesToSeat = reanchor ? [reanchor.tableNumber] : (match.assignedTableNumbers ?? []);
  for (const tableNum of tablesToSeat) {
    const blockOnTable = activeBlocks.get(tableNum);
    if (blockOnTable !== undefined && blockOnTable.reservationId !== match._id) {
      return {
        ok: false,
        errorCode: "table_booked",
        errorEn: `Table T${tableNum} is currently held for another booking (#${blockOnTable.reservedForCode}). Pick another table first.`,
        errorAr: `ترابيزة T${tableNum} محجوزة حالياً لحجز تاني (#${blockOnTable.reservedForCode}). اختار ترابيزة تانية الأول.`,
      };
    }
    const liveSessions = await ctx.db
      .query("tableSessions")
      .withIndex("by_table_and_status", (q) => q.eq("tableNumber", tableNum).eq("status", "active"))
      .take(10);
    for (const liveSession of liveSessions) {
      if (liveSession.reservationId !== match._id && !(await isSessionStale(ctx, liveSession, now))) {
        return {
          ok: false,
          errorCode: "table_occupied",
          errorEn: `Table T${tableNum} still has an active walk-in session. Close Table T${tableNum} first before seating.`,
          errorAr: `ترابيزة T${tableNum} عليها جلسة نشطة حالياً. اقفل ترابيزة T${tableNum} الأول قبل التسكين.`,
        };
      }
    }
  }
  return { ok: true, reanchor };
}
