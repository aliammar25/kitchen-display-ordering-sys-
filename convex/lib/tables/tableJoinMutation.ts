/** Rate-limited 4-digit PIN join mutation for adding tablemates to an active session. */
import { isValidDinerId } from "../security/validation";
import type { MutationCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { sanitizeDisplayName } from "../auth/authHelpers";
import { constantTimeEqual, generateRandomHex } from "../security/crypto";
import {
  GLOBAL_PIN_FAIL_LIMIT,
  GLOBAL_PIN_FAIL_WINDOW_MS,
  GLOBAL_PIN_LOCKOUT_MS,
  isSessionStale,
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_TIERS_MS,
  CANCEL_LEAVING,
} from "./tableHelpers";
import { MAADI_FLOOR_TABLE_MAP } from "../reservations/reservationEngine";
import { resolveActiveReservationBlocks } from "./tableReservationBlocks";
import { reattachAuthorizedDiner } from "./tableSessionMutations";
import { activeClearingUntilMs } from "./tableSessionClose";
import { findCallerArrivalBooking, seatLateArrival } from "./arrivalBooking";

export async function handleJoinTableSession(
  ctx: MutationCtx,
  args: {
    readonly tableNumber: string;
    readonly pin: string;
    readonly dinerId: string;
    readonly dinerToken?: string;
    readonly guestName: string;
    readonly avatarId: number;
    readonly sessionToken?: string;
  },
) {
  const now = Date.now();
  const requestedTable = args.tableNumber.trim();
  const atTable = await ctx.db
    .query("tableSessions")
    .withIndex("by_table_and_status", (q) =>
      q.eq("tableNumber", requestedTable).eq("status", "active"),
    )
    .first();
  let session = atTable && !(await isSessionStale(ctx, atTable, now)) ? atTable : null;
  if (!session) {
    const requestedTableDoc = await ctx.db
      .query("tables")
      .withIndex("by_number", (q) => q.eq("number", requestedTable))
      .first();
    const moved = requestedTableDoc?.movedSessionId
      ? await ctx.db.get("tableSessions", requestedTableDoc.movedSessionId)
      : null;
    if (moved && moved.status === "active" && !(await isSessionStale(ctx, moved, now))) {
      session = moved;
    }
  }

  if (!session) {
    const activeBlocks = await resolveActiveReservationBlocks(ctx, now);
    const block = activeBlocks.get(requestedTable);
    if (block) {
      return {
        ok: false as const,
        reason: "table_reserved" as const,
        reservedUntilLabel: block.reservedUntilLabel,
      };
    }
    // Nobody is seated any more, so the PIN is not what failed: say the visit ended.
    return { ok: false as const, reason: "session_ended" as const };
  }
  const activeTableNumber = session.tableNumber;

  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  const rawName = args.guestName.trim() || member?.name || "Guest";
  const cleanedName =
    sanitizeDisplayName(rawName) ||
    "Guest";

  const reattached = await reattachAuthorizedDiner(ctx, session, {
    dinerId: args.dinerId,
    dinerToken: args.dinerToken,
    cleanedName,
    avatarId: args.avatarId,
    member,
    now,
  });
  if (reattached) {
    const existingTable = await ctx.db
      .query("tables")
      .withIndex("by_number", (q) => q.eq("number", activeTableNumber))
      .first();
    return {
      ok: true as const,
      sessionId: session._id,
      tableNumber: activeTableNumber,
      dinerToken: reattached.dinerToken,
      clearingUntilMs: activeClearingUntilMs(existingTable, now),
    };
  }

  if (
    session.globalPinLockedUntilMs &&
    session.globalPinLockedUntilMs > now
  ) {
    return {
      ok: false as const,
      reason: "rate_limited" as const,
      tableThrottled: true,
      retryAfterSec: Math.max(
        1,
        Math.ceil((session.globalPinLockedUntilMs - now) / 1000),
      ),
    };
  }

  const currentFailures = (session.pinFailures ?? []).filter(
    (entry) =>
      entry.dinerId === args.dinerId ||
      (entry.lockedUntilMs !== undefined && entry.lockedUntilMs > now) ||
      (entry.lockoutTier ?? 0) > 0,
  );
  const existingFailure = currentFailures.find(
    (entry) => entry.dinerId === args.dinerId,
  );
  if (
    existingFailure?.lockedUntilMs &&
    existingFailure.lockedUntilMs > now
  ) {
    return {
      ok: false as const,
      reason: "rate_limited" as const,
      lockoutTier: existingFailure.lockoutTier ?? 1,
      retryAfterSec: Math.max(
        1,
        Math.ceil((existingFailure.lockedUntilMs - now) / 1000),
      ),
    };
  }

  const trimmedPin = args.pin.trim();
  if (!/^\d{4}$/.test(trimmedPin)) {
    return { ok: false as const, reason: "invalid_pin" as const };
  }

  if (!constantTimeEqual(session.pin, trimmedPin)) {
    const prevCount =
      existingFailure &&
      (!existingFailure.lockedUntilMs || existingFailure.lockedUntilMs <= now)
        ? existingFailure.count
        : 0;
    const prevTier = existingFailure?.lockoutTier ?? 0;
    const nextCount = prevCount + 1;
    const locked = nextCount >= MAX_PIN_ATTEMPTS;
    const nextTier = locked
      ? Math.min(PIN_LOCKOUT_TIERS_MS.length, prevTier + 1)
      : prevTier;
    const lockoutDurationMs = locked
      ? (PIN_LOCKOUT_TIERS_MS[nextTier - 1] ?? PIN_LOCKOUT_TIERS_MS.at(-1)!)
      : 0;

    const nextEntry = {
      dinerId: args.dinerId,
      count: locked ? 0 : nextCount,
      lockoutTier: nextTier,
      lockedUntilMs: locked ? now + lockoutDurationMs : undefined,
    };
    const otherFailures = currentFailures
      .filter((entry) => entry.dinerId !== args.dinerId)
      .slice(-24);

    const windowExpired =
      !session.globalPinFailWindowStartMs ||
      now - session.globalPinFailWindowStartMs > GLOBAL_PIN_FAIL_WINDOW_MS;
    const nextGlobalCount = windowExpired
      ? 1
      : (session.globalPinFailCount ?? 0) + 1;
    const triggerGlobalLock = nextGlobalCount >= GLOBAL_PIN_FAIL_LIMIT;

    await ctx.db.patch("tableSessions", session._id, {
      pinFailures: [...otherFailures, nextEntry],
      globalPinFailWindowStartMs: windowExpired
        ? now
        : session.globalPinFailWindowStartMs,
      globalPinFailCount: triggerGlobalLock ? 0 : nextGlobalCount,
      globalPinLockedUntilMs: triggerGlobalLock
        ? now + GLOBAL_PIN_LOCKOUT_MS
        : session.globalPinLockedUntilMs,
    });

    if (triggerGlobalLock) {
      return {
        ok: false as const,
        reason: "rate_limited" as const,
        tableThrottled: true,
        retryAfterSec: Math.ceil(GLOBAL_PIN_LOCKOUT_MS / 1000),
      };
    }
    if (locked) {
      return {
        ok: false as const,
        reason: "rate_limited" as const,
        lockoutTier: nextTier,
        retryAfterSec: Math.ceil(lockoutDurationMs / 1000),
      };
    }
    return {
      ok: false as const,
      reason: "invalid_pin" as const,
      attemptsRemaining: Math.max(1, MAX_PIN_ATTEMPTS - nextCount),
    };
  }

  const table = await ctx.db
    .query("tables")
    .withIndex("by_number", (q) => q.eq("number", activeTableNumber))
    .first();
  // The floor map is the source of truth for a table's chairs (as for seat edits).
  const baseSeats = MAADI_FLOOR_TABLE_MAP.get(activeTableNumber)?.seats ?? table?.seats ?? 0;
  const maxSeats = baseSeats + (session.extraSeats ?? 0);
  if (session.diners.length >= maxSeats) {
    return { ok: false as const, reason: "table_full" as const };
  }

  if (!isValidDinerId(args.dinerId) || session.diners.some((d) => d.id === args.dinerId)) {
    return { ok: false as const, reason: "diner_id_conflict" as const };
  }

  const clearedFailures = currentFailures.filter(
    (entry) => entry.dinerId !== args.dinerId,
  );
  const mintedDinerToken = generateRandomHex(24);

  // Half the party sat first and the booker arrives now: seat the booking on this visit,
  // so it is not left "confirmed" and staff are not alerted about their own guests.
  const booking =
    member?.memberId && session.reservationId === undefined
      ? await findCallerArrivalBooking(ctx, { memberId: member.memberId, code: "", now })
      : null;
  const seatsBooking =
    booking !== null && (booking.assignedTableNumbers ?? []).includes(session.tableNumber);

  await ctx.db.patch("tableSessions", session._id, {
    diners: [
      ...session.diners,
      {
        id: args.dinerId,
        dinerToken: mintedDinerToken,
        name: cleanedName,
        avatarId: Math.min(7, Math.max(0, Math.round(args.avatarId))),
        avatarStyle: member?.avatarStyle,
        avatarImageUrl: member?.avatarImageUrl,
        memberId: member?.memberId,
        dietaryNote: member?.dietaryNote || undefined,
        joinedAtMs: now,
      },
    ],
    pinFailures: clearedFailures,
    // Someone sat down, so the table is not empty after all.
    ...CANCEL_LEAVING,
  });
  if (seatsBooking) {
    await seatLateArrival(ctx, booking, now);
    await ctx.db.patch("tableSessions", session._id, {
      reservationId: booking._id,
      reservationCode: booking.code,
    });
  }

  return {
    ok: true as const,
    sessionId: session._id,
    tableNumber: activeTableNumber,
    dinerToken: mintedDinerToken,
    clearingUntilMs: activeClearingUntilMs(table, now),
  };
}
