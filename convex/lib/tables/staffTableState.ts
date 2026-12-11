/** Staff-only table state: clearing wipe, the "Being cleared" list, and booking alerts. */
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { requireRole, writeAuditLog } from "../auth/rbac";
import { formatUtcMsToCairoTimeLabel, GRACE_PERIOD_MS, PRE_ARRIVAL_BLOCK_MS } from "../reservations/reservationEngine";
import { isSessionStale } from "./tableHelpers";
import { FINISH_BEFORE_BOOKING_MS } from "./visitIdle";

export async function handleMarkTableReady(
  ctx: MutationCtx,
  args: { readonly sessionToken: string; readonly tableNumber: string },
) {
  const actor = await requireRole(ctx, args.sessionToken, ["floor", "cashier", "admin"]);
  const normalizedTableNumber = args.tableNumber.trim().slice(0, 12);
  const table = await ctx.db
    .query("tables")
    .withIndex("by_number", (q) => q.eq("number", normalizedTableNumber))
    .first();
  const wasClearing = table?.clearingUntilMs !== undefined && table.clearingUntilMs > Date.now();
  if (table && !wasClearing) {
    // Already ready (a colleague tapped first, or the clearing time ran out): nothing to do.
    return { ok: true as const, wasClearing: false };
  }
  if (!table) {
    return {
      ok: false as const,
      wasClearing: false,
      reason: "not_clearing" as const,
      errorEn: "This table is not being cleared right now.",
      errorAr: "الترابيزة دي مش بتتنضف دلوقتي.",
    };
  }
  await ctx.db.patch("tables", table._id, { clearingUntilMs: undefined });
  await writeAuditLog(ctx, {
    actor,
    action: "table.mark_ready",
    targetType: "table",
    targetId: `T${normalizedTableNumber}`,
    summary: `Marked Table T${normalizedTableNumber} ready (was clearing: yes)`,
  });
  return { ok: true as const, wasClearing: true };
}

export async function handleListClearingTables(
  ctx: QueryCtx,
  args: { readonly sessionToken: string },
) {
  await requireRole(ctx, args.sessionToken, ["floor", "cashier", "admin"]);
  const now = Date.now();
  const rows = await ctx.db.query("tables").take(128);
  return rows
    .filter((t) => t.clearingUntilMs !== undefined && t.clearingUntilMs > now)
    .map((t) => ({ tableNumber: t.number, readyAtMs: t.clearingUntilMs! }))
    .toSorted((a, b) => a.readyAtMs - b.readyAtMs);
}

export interface StaffTableAlert {
  readonly tableNumber: string;
  readonly severity: "amber" | "red";
  readonly kind: "should_finish" | "ask_to_finish";
  readonly reservationId: Id<"reservations">;
  readonly bookingStartMs: number;
  readonly finishByMs: number;
  readonly bookingStartLabel: string;
  readonly bookingName: string;
  /** Party size, so staff can set up the right table before they walk in. */
  readonly bookingGuests: number;
  readonly bookingSpecialRequest?: string;
  readonly bookingPhone: string;
}

/**
 * From S-30 a booked table still held by another party is amber; from the
 * finish-by (S-20) it is red. A session linked to the booking is the party
 * itself: no alert.
 */
export async function handleListStaffTableAlerts(
  ctx: QueryCtx,
  args: { readonly sessionToken: string },
) {
  const actor = await requireRole(ctx, args.sessionToken, ["floor", "cashier", "admin"]);
  const now = Date.now();
  const bookings = await ctx.db
    .query("reservations")
    .withIndex("by_status_and_start", (q) =>
      q
        .eq("status", "confirmed")
        .gte("startMs", now - 6 * 60 * 60 * 1000)
        .lte("startMs", now + PRE_ARRIVAL_BLOCK_MS),
    )
    .take(100);
  const alerts: Array<StaffTableAlert> = [];
  const alertedTables = new Set<string>();
  for (const res of bookings) {
    if (res.startMs === undefined || !res.assignedTableNumbers?.length) {
      continue;
    }
    const graceExpiresAtMs = res.graceExpiresAtMs ?? res.startMs + GRACE_PERIOD_MS;
    if (now > graceExpiresAtMs) {
      continue;
    }
    const finishByMs = res.startMs - FINISH_BEFORE_BOOKING_MS;
    for (const tableNumber of res.assignedTableNumbers) {
      if (alertedTables.has(tableNumber)) {
        continue;
      }
      const session = await ctx.db
        .query("tableSessions")
        .withIndex("by_table_and_status", (q) =>
          q.eq("tableNumber", tableNumber).eq("status", "active"),
        )
        .first();
      if (!session || session.reservationId === res._id) {
        continue;
      }
      if (await isSessionStale(ctx, session, now)) {
        continue;
      }
      const pastFinishBy = now >= finishByMs;
      alerts.push({
        tableNumber,
        severity: pastFinishBy ? "red" : "amber",
        kind: pastFinishBy ? "ask_to_finish" : "should_finish",
        reservationId: res._id,
        bookingStartMs: res.startMs,
        finishByMs,
        bookingStartLabel: formatUtcMsToCairoTimeLabel(res.startMs, false),
        bookingName: res.name,
        bookingGuests: res.guests,
        bookingSpecialRequest: res.specialRequest?.trim() || undefined,
        // Floor staff see names, never phone numbers; cashier/admin may call at red.
        bookingPhone: pastFinishBy && actor.role !== "floor" ? res.phone : "",
      });
      alertedTables.add(tableNumber);
    }
  }
  return alerts.toSorted((a, b) => a.bookingStartMs - b.bookingStartMs);
}
