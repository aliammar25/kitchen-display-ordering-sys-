/**
 * Staff table actions: close-and-release a table (its orders are reconciled and it is
 * freed for cleaning), or move a seated party to another table.
 */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { requireRole, writeAuditLog } from "../auth/rbac";
import { reconcileOrdersForClosingSession } from "../orders/orderLifecycle";
import { isOrderMidCapture } from "../orders/orderLifecycleRules";
import { MAADI_FLOOR_TABLE_MAP } from "../reservations/reservationEngine";
import { loadNextBookingForTable } from "./nextBooking";
import { MAX_EXTRA_SEATS } from "./seatUsage";
import {
  CANCEL_LEAVING,
  getVisitReleaseInfo,
  isSessionStale,
  migrateDinerIdentity,
} from "./tableHelpers";
import { resolveActiveReservationBlocks } from "./tableReservationBlocks";
import { closeTableSession, patchTableRow } from "./tableSessionClose";
import { closeStaleSession } from "./tableSessionMutations";
import { CLEARING_MS, EXTENSION_MS, isWalkInAllowed, MAX_EXTENSIONS, NO_ORDER_MS } from "./visitIdle";
import { findUpcomingOtherBooking } from "./tableLeaving";

export async function handleForceCloseTableSession(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly tableNumber: string;
    readonly reason?: string;
    /** The live session the caller's dialog saw; a stale dialog must not close a new party. */
    readonly expectedSessionId?: Id<"tableSessions">;
  },
) {
  const actor = await requireRole(ctx, args.sessionToken, [
    "floor",
    "cashier",
    "admin",
  ]);
  const normalizedTableNumber = args.tableNumber.trim().slice(0, 12);
  const now = Date.now();

  const activeSessions = await ctx.db
    .query("tableSessions")
    .withIndex("by_table_and_status", (q) =>
      q.eq("tableNumber", normalizedTableNumber).eq("status", "active"),
    )
    .take(10);

  const table = await ctx.db
    .query("tables")
    .withIndex("by_number", (q) => q.eq("number", normalizedTableNumber))
    .first();

  const candidateSessionIds = [
    ...new Set([
      ...activeSessions.map((session) => session._id),
      ...(table?.activeSessionId ? [table.activeSessionId] : []),
    ]),
  ];

  if (
    args.expectedSessionId !== undefined &&
    !activeSessions.some((session) => session._id === args.expectedSessionId)
  ) {
    return {
      ok: false as const,
      closedCount: 0,
      reason: "session_changed" as const,
      errorEn: "This table changed since you opened the dialog. Check the table again before closing it.",
      errorAr: "الترابيزة دي اتغيرت من ساعة ما فتحت الشاشة. راجع الترابيزة تاني قبل ما تقفلها.",
    };
  }
  for (const sessionId of candidateSessionIds) {
    if (await sessionHasCapturingOrder(ctx, sessionId)) {
      return { ok: false as const, closedCount: 0, reason: "capture_in_progress" as const };
    }
  }

  if (actor.role === "floor") {
    // Closing over food in the kitchen or an open bill cancels or refunds it: cashier work.
    for (const sessionId of candidateSessionIds) {
      if (await sessionHasOpenOrder(ctx, sessionId)) {
        return { ok: false as const, closedCount: 0, reason: "orders_open" as const };
      }
    }
  }

  const closedSessionIds = new Set<string>();
  let closedCount = 0;
  for (const session of activeSessions) {
    const reconciled = await reconcileOrdersForClosingSession(ctx, session._id, {
      mode: "table_closed",
      actor,
      now,
    });
    if (reconciled.hasCapturingOrder) {
      return { ok: false as const, closedCount, reason: "capture_in_progress" as const };
    }
    await closeTableSession(ctx, session, { now });
    closedSessionIds.add(session._id);
    closedCount += 1;
  }

  if (table && table.activeSessionId !== undefined) {
    const orphan = closedSessionIds.has(table.activeSessionId)
      ? null
      : await ctx.db.get("tableSessions", table.activeSessionId);
    if (orphan && orphan.status === "active") {
      // A session the table still points at under another number: close it too.
      const reconciled = await reconcileOrdersForClosingSession(ctx, orphan._id, {
        mode: "table_closed",
        actor,
        now,
      });
      if (reconciled.hasCapturingOrder) {
        return { ok: false as const, closedCount, reason: "capture_in_progress" as const };
      }
      await closeTableSession(ctx, orphan, { now });
      closedCount += 1;
    }
    await ctx.db.patch("tables", table._id, { activeSessionId: undefined });
  }

  const note = args.reason?.trim().slice(0, 120);
  await writeAuditLog(ctx, {
    actor,
    action: "table.force_close",
    targetType: "table",
    targetId: `T${normalizedTableNumber}`,
    summary: note
      ? `Force-closed Table T${normalizedTableNumber} (${closedCount} session) — ${note}`
      : `Force-closed Table T${normalizedTableNumber} (${closedCount} session)`,
  });

  return { ok: true as const, closedCount, reason: undefined };
}

async function sessionHasCapturingOrder(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<boolean> {
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    if (isOrderMidCapture(order)) {
      return true;
    }
  }
  return false;
}

/** Any order on the visit still in progress (waiting, cooking, ready). A served, unpaid share
 * survives the close on the order itself, so it does not block floor staff. */
async function sessionHasOpenOrder(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<boolean> {
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    if (order.status !== "served" && order.status !== "cancelled") {
      return true;
    }
  }
  return false;
}

type MoveRefusal =
  | { readonly ok: false; readonly reason: "no_visit" | "unknown_table" | "occupied" | "too_small" }
  | { readonly ok: false; readonly reason: "booked"; readonly label: string };

/**
 * Move the party at one table to another free table: the visit, its bag, its orders
 * (the kitchen ticket shows the new number), any card payment in progress and its booking
 * all follow. The old table goes to cleaning. Floor staff follow booking rules like a
 * walk-in; cashier and admin may seat over them, as when opening a table.
 */
export async function handleMoveTableSession(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly fromTable: string;
    readonly toTable: string;
  },
): Promise<{ readonly ok: true; readonly toTable: string } | MoveRefusal> {
  const actor = await requireRole(ctx, args.sessionToken, ["floor", "cashier", "admin"]);
  const from = args.fromTable.trim().slice(0, 12);
  const to = args.toTable.trim().slice(0, 12);
  const now = Date.now();
  const target = MAADI_FLOOR_TABLE_MAP.get(to);
  if (from === to || target === undefined) {
    return { ok: false, reason: "unknown_table" };
  }
  const session = await activeVisitAt(ctx, from);
  if (session === null || (await isSessionStale(ctx, session, now))) {
    return { ok: false, reason: "no_visit" };
  }
  const occupant = await activeVisitAt(ctx, to);
  if (occupant !== null && !(await isSessionStale(ctx, occupant, now))) {
    return { ok: false, reason: "occupied" };
  }

  const extraSeatsNeeded = Math.max(0, session.diners.length - target.seats);
  if (extraSeatsNeeded > MAX_EXTRA_SEATS) {
    return { ok: false, reason: "too_small" };
  }
  if (actor.role === "floor") {
    const block = (await resolveActiveReservationBlocks(ctx, now)).get(to);
    if (block !== undefined && block.reservationId !== session.reservationId) {
      return { ok: false, reason: "booked", label: block.reservedUntilLabel };
    }
    const next = await loadNextBookingForTable(ctx, to, now, {
      excludeReservationId: session.reservationId,
    });
    if (next !== null && !isWalkInAllowed({ now, finishByMs: next.finishByMs })) {
      return { ok: false, reason: "booked", label: next.startLabel };
    }
  }

  if (occupant !== null) {
    const closed = await closeStaleSession(ctx, occupant, now);
    if (!closed) {
      return { ok: false, reason: "occupied" };
    }
  }
  await ctx.db.patch("tableSessions", session._id, {
    tableNumber: to,
    extraSeats: extraSeatsNeeded > 0 ? extraSeatsNeeded : undefined,
    ...CANCEL_LEAVING,
  });
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", session._id))) {
    await ctx.db.patch("orders", order._id, { tableNumber: to });
  }
  for await (const checkout of ctx.db
    .query("pendingCheckouts")
    .withIndex("by_session_and_status", (q) =>
      q.eq("sessionId", session._id).eq("status", "pending"),
    )) {
    await ctx.db.patch("pendingCheckouts", checkout._id, { tableNumber: to });
  }
  await moveBookingTable(ctx, session.reservationId, from, to, now);
  await patchTableRow(ctx, from, {
    activeSessionId: undefined,
    clearingUntilMs: now + CLEARING_MS,
    movedSessionId: session._id,
  });
  await patchTableRow(ctx, to, { activeSessionId: session._id, movedSessionId: undefined });

  await writeAuditLog(ctx, {
    actor,
    action: "table.move",
    targetType: "table",
    targetId: `T${from}`,
    summary: `Moved the party at Table T${from} to Table T${to}`,
  });
  return { ok: true, toTable: to };
}

/**
 * A party still waiting to order (a friend is on the way): floor staff keep the table
 * 15 more minutes. Only before the first plate is served; after that guests ask themselves.
 */
export async function handleHoldTableForFirstOrder(
  ctx: MutationCtx,
  args: { readonly sessionToken: string; readonly tableNumber: string },
): Promise<
  | { readonly ok: true; readonly releaseAtMs: number }
  | { readonly ok: false; readonly reason: "no_visit" | "not_waiting" | "ordered" | "limit" | "booked" }
> {
  const actor = await requireRole(ctx, args.sessionToken, ["floor", "cashier", "admin"]);
  const now = Date.now();
  const session = await activeVisitAt(ctx, args.tableNumber.trim().slice(0, 12));
  if (session === null || (await isSessionStale(ctx, session, now))) {
    return { ok: false, reason: "no_visit" };
  }
  const release = await getVisitReleaseInfo(ctx, session);
  if (release?.releaseMode !== "no_order") {
    return { ok: false, reason: "not_waiting" };
  }
  // An unpaid counter order also reads as "no order yet" on the clock; it has its own pay-by.
  const orders = await ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", session._id))
    .collect();
  if (orders.some((order) => order.status !== "cancelled")) {
    return { ok: false, reason: "ordered" };
  }
  const staffHoldUntilMs = Math.max(release.releaseAtMs, now) + EXTENSION_MS;
  // Same allowance as guests after a meal: two lots of 15 minutes, never over a booking.
  if (staffHoldUntilMs > session.openedAtMs + NO_ORDER_MS + MAX_EXTENSIONS * EXTENSION_MS) {
    return { ok: false, reason: "limit" };
  }
  const finishByMs = (await findUpcomingOtherBooking(ctx, session, now))?.finishByMs;
  if (finishByMs !== undefined && staffHoldUntilMs > finishByMs) {
    return { ok: false, reason: "booked" };
  }
  await ctx.db.patch("tableSessions", session._id, { staffHoldUntilMs, ...CANCEL_LEAVING });
  await writeAuditLog(ctx, {
    actor,
    action: "table.hold",
    targetType: "table",
    targetId: `T${session.tableNumber}`,
    summary: `Kept Table T${session.tableNumber} 15 more minutes before a first order`,
  });
  return { ok: true, releaseAtMs: staffHoldUntilMs };
}

/**
 * A guest whose phone died rejoined on another phone and got a new seat: the cashier
 * says it is the same person. The old seat's dishes, orders, bill shares and payments in
 * progress move to the new seat, and the old seat is freed. Seats are named by position
 * and name together, so a seat that changed in the meantime is never merged by mistake.
 */
interface SeatRef {
  readonly slot: number;
  readonly name: string;
  readonly joinedAtMs?: number;
}

function isSameSeat(diner: { readonly name: string; readonly joinedAtMs?: number }, seat: SeatRef): boolean {
  return diner.name === seat.name && (seat.joinedAtMs === undefined || diner.joinedAtMs === seat.joinedAtMs);
}

export async function handleMergeTableSeats(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly tableNumber: string;
    readonly oldSeat: SeatRef;
    readonly newSeat: SeatRef;
  },
): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: "no_visit" | "seats_changed" }> {
  const actor = await requireRole(ctx, args.sessionToken, ["cashier", "admin"]);
  const now = Date.now();
  const tableNumber = args.tableNumber.trim().slice(0, 12);
  const session = await activeVisitAt(ctx, tableNumber);
  if (session === null || (await isSessionStale(ctx, session, now))) {
    return { ok: false, reason: "no_visit" };
  }
  const oldDiner = session.diners[args.oldSeat.slot];
  const newDiner = session.diners[args.newSeat.slot];
  if (
    oldDiner === undefined ||
    newDiner === undefined ||
    args.oldSeat.slot === args.newSeat.slot ||
    !isSameSeat(oldDiner, args.oldSeat) ||
    !isSameSeat(newDiner, args.newSeat)
  ) {
    return { ok: false, reason: "seats_changed" };
  }
  for await (const order of ctx.db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", session._id))) {
    const oldShare = order.splitShares?.find((s) => s.dinerId === oldDiner.id);
    const newShare = order.splitShares?.find((s) => s.dinerId === newDiner.id);
    if (
      oldShare &&
      newShare &&
      (oldShare.paid ||
        newShare.paid ||
        oldShare.stripePaymentIntentId !== undefined ||
        newShare.stripePaymentIntentId !== undefined ||
        oldShare.holdStatus !== undefined ||
        newShare.holdStatus !== undefined)
    ) {
      return { ok: false, reason: "seats_changed" };
    }
  }
  await migrateDinerIdentity(ctx, session._id, oldDiner.id, newDiner.id, newDiner.name);
  const merged = {
    ...newDiner,
    memberId: newDiner.memberId ?? oldDiner.memberId,
    dietaryNote: newDiner.dietaryNote ?? oldDiner.dietaryNote,
    // Same person since they first sat down: earlier orders stay theirs.
    joinedAtMs: oldDiner.joinedAtMs ?? newDiner.joinedAtMs,
  };
  await ctx.db.patch("tableSessions", session._id, {
    diners: session.diners.flatMap((d) => (d.id === oldDiner.id ? [] : d.id === newDiner.id ? [merged] : [d])),
    ...CANCEL_LEAVING,
  });
  await writeAuditLog(ctx, {
    actor,
    action: "table.merge_seats",
    targetType: "table",
    targetId: `T${tableNumber}`,
    summary: `Table T${tableNumber}: ${oldDiner.name}'s old seat moved to their new phone (${newDiner.name})`,
  });
  return { ok: true };
}

async function activeVisitAt(
  ctx: MutationCtx,
  tableNumber: string,
): Promise<Doc<"tableSessions"> | null> {
  return ctx.db
    .query("tableSessions")
    .withIndex("by_table_and_status", (q) =>
      q.eq("tableNumber", tableNumber).eq("status", "active"),
    )
    .first();
}

/** A booked party keeps its booking on the table it now sits at. */
async function moveBookingTable(
  ctx: MutationCtx,
  reservationId: Id<"reservations"> | undefined,
  from: string,
  to: string,
  now: number,
): Promise<void> {
  const booking = reservationId ? await ctx.db.get("reservations", reservationId) : null;
  const tables = booking?.assignedTableNumbers ?? [];
  if (booking === null || !tables.includes(from)) {
    return;
  }
  const moved = [...new Set(tables.map((n) => (n === from ? to : n)))];
  await ctx.db.patch("reservations", booking._id, {
    assignedTableNumbers: moved,
    assignedZone: moved.length === 1 ? MAADI_FLOOR_TABLE_MAP.get(to)?.zone : booking.assignedZone,
    updatedAtMs: now,
  });
}
