/** Low-level table session closing & cart cleanup helpers (cycle-free for order lifecycle). */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { MAADI_FLOOR_TABLE_MAP } from "../reservations/reservationEngine";
import { cancelReleaseJobSafely } from "../reservations/reservationDb";
import { CLEARING_MS } from "./visitIdle";
import { CANCEL_LEAVING } from "./tableHelpers";

export async function deleteAllSessionCartItems(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
): Promise<void> {
  for await (const line of ctx.db
    .query("cartItems")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))) {
    await ctx.db.delete("cartItems", line._id);
  }
}

async function completeLinkedReservationOnClose(
  ctx: MutationCtx,
  reservationId: Id<"reservations"> | undefined,
  now: number,
): Promise<void> {
  if (!reservationId) {
    return;
  }
  const res = await ctx.db.get("reservations", reservationId);
  if (!res || res.status !== "seated") {
    return;
  }
  await cancelReleaseJobSafely(ctx, res.releaseJobId);
  await ctx.db.patch("reservations", res._id, {
    status: "completed",
    releaseJobId: undefined,
    updatedAtMs: now,
  });
}

export async function closeTableSession(
  ctx: MutationCtx,
  session: Pick<Doc<"tableSessions">, "_id" | "tableNumber" | "reservationId">,
  options?: {
    readonly completeLinkedReservation?: boolean;
    readonly now?: number;
    /** Service-day rollover / venue close: the table goes straight to Free, no clearing. */
    readonly skipClearing?: boolean;
  },
): Promise<void> {
  const now = options?.now ?? Date.now();
  await deleteAllSessionCartItems(ctx, session._id);
  await ctx.db.patch("tableSessions", session._id, {
    diners: [],
    status: "closed",
    closedAtMs: now,
    ...CANCEL_LEAVING,
  });
  const clearingUntilMs = (options?.skipClearing ?? false) ? undefined : now + CLEARING_MS;
  const table = await ctx.db
    .query("tables")
    .withIndex("by_number", (q) => q.eq("number", session.tableNumber))
    .first();
  if (table) {
    if (table.activeSessionId === session._id) {
      await ctx.db.patch("tables", table._id, {
        activeSessionId: undefined,
        clearingUntilMs,
      });
    } else if (table.activeSessionId === undefined) {
      // Never mark a table that a newer visit already occupies as being cleared.
      await ctx.db.patch("tables", table._id, { clearingUntilMs });
    }
  } else if (clearingUntilMs !== undefined) {
    // Always create the row when clearing starts, even on canonical-only tables.
    await patchTableRow(ctx, session.tableNumber, { clearingUntilMs });
  }
  if (options?.completeLinkedReservation ?? true) {
    await completeLinkedReservationOnClose(ctx, session.reservationId, now);
  }
}

type TableRowPatch = Partial<
  Pick<Doc<"tables">, "activeSessionId" | "clearingUntilMs" | "movedSessionId">
>;

/** Patch a floor table's row, creating it from the floor map the first time it is needed. */
export async function patchTableRow(
  ctx: MutationCtx,
  tableNumber: string,
  patch: TableRowPatch,
): Promise<void> {
  const table = await ctx.db
    .query("tables")
    .withIndex("by_number", (q) => q.eq("number", tableNumber))
    .first();
  if (table) {
    await ctx.db.patch("tables", table._id, patch);
    return;
  }
  const canonical = MAADI_FLOOR_TABLE_MAP.get(tableNumber);
  await ctx.db.insert("tables", {
    number: tableNumber,
    seats: canonical?.seats ?? 4,
    shape: canonical?.shape ?? "round",
    zone: canonical?.zone,
    x: canonical?.x,
    y: canonical?.y,
    adjacentTo: canonical ? [...canonical.adjacentTo] : [],
    ...patch,
  });
}

/** The table's soft clearing deadline when it is still in the future, else undefined. */
export function activeClearingUntilMs(
  table: { readonly clearingUntilMs?: number } | null | undefined,
  now: number,
): number | undefined {
  return table?.clearingUntilMs !== undefined && table.clearingUntilMs > now
    ? table.clearingUntilMs
    : undefined;
}

/** The table's soft clearing deadline when it is still in the future, else undefined. */
export async function loadClearingUntilMs(
  ctx: MutationCtx,
  tableNumber: string,
  now: number,
): Promise<number | undefined> {
  const table = await ctx.db
    .query("tables")
    .withIndex("by_number", (q) => q.eq("number", tableNumber))
    .first();
  return activeClearingUntilMs(table, now);
}
