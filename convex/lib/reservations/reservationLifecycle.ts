/** Reservation status transition validation (confirmed, seated, completed, cancelled, no-show). */
import { internal } from "../../_generated/api";
import type { MutationCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { requireRole, writeAuditLog } from "../auth/rbac";
import { cancelReleaseJobSafely, resolveReservationInterval } from "./reservationDb";
import { scheduleReservationEmail } from "./reservationEmailJobs";
import { GRACE_PERIOD_MS, type ReservationStatus, type TableZone } from "./reservationEngine";
import { closeLinkedSessionsForReservation } from "./reservationSessionClose";
import { validateReservationTransition } from "./reservationState";
import {
  checkTablesForStaffSeat,
  hasLiveLinkedSession,
  isAssignedTableOccupiedByOther,
  revokeNoShowStrike,
  settleNoShowStrike,
} from "./reservationTableUse";

export async function handleCancelReservationByMember(
  ctx: MutationCtx,
  args: {
    readonly sessionToken?: string;
    readonly code: string;
    readonly originUrl?: string;
  },
) {
  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  if (!member) {
    return { ok: false as const };
  }
  const normalizedCode = args.code.trim().toUpperCase();
  const candidates = await ctx.db
    .query("reservations")
    .withIndex("by_code", (q) => q.eq("code", normalizedCode))
    .take(4);
  const ownedMatches = candidates.filter(
    (row) => row.memberId === member.memberId,
  );
  if (ownedMatches.length !== 1) {
    return { ok: false as const };
  }
  const match = ownedMatches[0]!;
  if (match.status !== "confirmed") {
    return { ok: false as const };
  }
  const now = Date.now();
  const interval = resolveReservationInterval(match);
  const startMs = interval?.startMs ?? match.startMs;
  const graceExpiresAtMs =
    match.graceExpiresAtMs ??
    (startMs !== undefined ? startMs + GRACE_PERIOD_MS : undefined);
  if (graceExpiresAtMs !== undefined && now > graceExpiresAtMs) {
    return { ok: false as const };
  }
  await cancelReleaseJobSafely(ctx, match.releaseJobId);
  await ctx.db.patch("reservations", match._id, {
    status: "cancelled",
    releaseJobId: undefined,
    updatedAtMs: now,
  });
  await scheduleReservationEmail(ctx, match, "cancelled", args.originUrl);
  return { ok: true as const };
}

export async function handleCancelReservationByToken(
  ctx: MutationCtx,
  args: { readonly token: string; readonly originUrl?: string },
) {
  const cleanedToken = args.token.trim();
  const match =
    cleanedToken.length >= 16
      ? await ctx.db
          .query("reservations")
          .withIndex("by_manage_token", (q) => q.eq("manageToken", cleanedToken))
          .first()
      : null;
  if (!match) {
    return {
      ok: false as const,
      errorEn: "Reservation not found.",
      errorAr: "الحجز غير موجود.",
    };
  }
  if (match.status !== "confirmed") {
    return {
      ok: false as const,
      errorEn: "Only active confirmed reservations can be cancelled.",
      errorAr: "يمكن إلغاء الحجوزات المؤكدة النشطة فقط.",
    };
  }
  const now = Date.now();
  const interval = resolveReservationInterval(match);
  const startMs = interval?.startMs ?? match.startMs ?? now;
  const graceExpiresAtMs = match.graceExpiresAtMs ?? startMs + GRACE_PERIOD_MS;
  if (now > graceExpiresAtMs) {
    return {
      ok: false as const,
      errorEn: "The cancellation window for this booking has passed.",
      errorAr: "انتهت فترة إلغاء هذا الحجز.",
    };
  }

  await cancelReleaseJobSafely(ctx, match.releaseJobId);
  await ctx.db.patch("reservations", match._id, {
    status: "cancelled",
    releaseJobId: undefined,
    updatedAtMs: now,
  });
  await scheduleReservationEmail(ctx, match, "cancelled", args.originUrl);
  return { ok: true as const, code: match.code };
}

interface StaffTableReanchor {
  readonly tableNumber: string;
  readonly zone: TableZone;
}

export async function handleUpdateReservationStatus(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly code: string;
    readonly status: ReservationStatus;
    readonly tableNumber?: string;
  },
) {
  const actor = await requireRole(ctx, args.sessionToken, [
    "cashier",
    "admin",
  ]);
  const normalizedCode = args.code.trim().toUpperCase();
  const matches = await ctx.db
    .query("reservations")
    .withIndex("by_code", (q) => q.eq("code", normalizedCode))
    .take(2);
  if (matches.length !== 1) {
    return {
      ok: false as const,
      errorEn:
        matches.length === 0
          ? "Reservation not found."
          : "Ambiguous reservation code detected. Contact admin.",
      errorAr:
        matches.length === 0
          ? "الحجز غير موجود."
          : "يوجد تكرار في كود الحجز. راجع الإدارة.",
    };
  }
  const match = matches[0]!;
  const prevStatus = match.status;
  const now = Date.now();
  const interval = resolveReservationInterval(match);
  const derivedGraceExpiresAtMs =
    match.graceExpiresAtMs ??
    (interval ? interval.startMs + GRACE_PERIOD_MS : undefined);

  const check = validateReservationTransition({
    from: prevStatus,
    to: args.status,
    graceExpiresAtMs: derivedGraceExpiresAtMs,
    now,
    actor: "staff",
  });
  if (!check.ok) {
    return {
      ok: false as const,
      errorCode: check.errorCode,
      errorEn: check.errorEn,
      errorAr: check.errorAr,
    };
  }

  if (prevStatus === "seated" && args.status === "seated") {
    // Already seated (a colleague's tap or a stale dialog): never silently move the party.
    return { ok: true as const };
  }
  let reanchor: StaffTableReanchor | null = null;
  if (args.status === "seated") {
    const tableCheck = await checkTablesForStaffSeat(ctx, match, args.tableNumber, now);
    if (!tableCheck.ok) {
      return {
        ok: false as const,
        errorCode: tableCheck.errorCode,
        errorEn: tableCheck.errorEn,
        errorAr: tableCheck.errorAr,
      };
    }
    reanchor = tableCheck.reanchor;
  }

  if (
    args.status === "no_show" &&
    prevStatus !== "no_show" &&
    (await isAssignedTableOccupiedByOther(ctx, match, now))
  ) {
    // Another party still sits at the booked table: the guest may be waiting for it.
    return {
      ok: false as const,
      errorCode: "table_occupied" as const,
      errorEn: "The booked table is still in use by another party. Free it first; this guest may be waiting.",
      errorAr: "الترابيزة المحجوزة لسه عليها ضيوف تانيين. فضّيها الأول، الضيف ده ممكن يكون مستني.",
    };
  }

  let nextReleaseJobId = match.releaseJobId;
  if (args.status !== "confirmed") {
    await cancelReleaseJobSafely(ctx, match.releaseJobId);
    nextReleaseJobId = undefined;
  } else if (
    check.needsReleaseJob &&
    // Older rows have no stored grace time; use the derived one the check used.
    derivedGraceExpiresAtMs !== undefined &&
    derivedGraceExpiresAtMs > now
  ) {
    nextReleaseJobId = await ctx.scheduler.runAt(
      derivedGraceExpiresAtMs,
      internal.reservations.releaseExpiredHold,
      { reservationId: match._id },
    );
  }

  if (reanchor) {
    await ctx.db.patch("reservations", match._id, {
      status: args.status,
      releaseJobId: nextReleaseJobId,
      assignedTableNumbers: [reanchor.tableNumber],
      assignedZone: reanchor.zone,
      updatedByMemberId: actor.memberId,
      updatedAtMs: now,
    });
  } else {
    await ctx.db.patch("reservations", match._id, {
      status: args.status,
      releaseJobId: nextReleaseJobId,
      updatedByMemberId: actor.memberId,
      updatedAtMs: now,
    });
  }

  if (args.status === "no_show" && prevStatus !== "no_show") {
    await settleNoShowStrike(ctx, match, now);
  } else if (prevStatus === "no_show" && args.status !== "no_show") {
    // Staff undid a no-show: take it back off the guest's record.
    await revokeNoShowStrike(ctx, match);
  }
  if (args.status === "completed") {
    await closeLinkedSessionsForReservation(ctx, match._id, now, { actor });
  }
  if (args.status === "cancelled" && prevStatus !== "cancelled") {
    await scheduleReservationEmail(ctx, match, "cancelled");
  }

  const isLateStaffAction =
    prevStatus !== args.status &&
    derivedGraceExpiresAtMs !== undefined &&
    derivedGraceExpiresAtMs <= now &&
    (args.status === "seated" || args.status === "cancelled");
  const prevTables = match.assignedTableNumbers?.map((t) => `T${t}`).join("+");
  const tableNote = reanchor
    ? ` at T${reanchor.tableNumber}${prevTables ? ` (moved from ${prevTables})` : ""}`
    : "";
  const lateNote = isLateStaffAction ? " (after grace)" : "";
  await writeAuditLog(ctx, {
    actor,
    action: isLateStaffAction
      ? args.status === "seated"
        ? "reservation.late_seat"
        : "reservation.late_cancel"
      : "reservation.status",
    targetType: "reservation",
    targetId: match.code,
    summary: `Reservation #${match.code} (${match.name}) ${prevStatus} -> ${args.status}${tableNote}${lateNote}`,
  });
  return { ok: true as const };
}

export async function handleAdminDeleteReservation(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly code: string;
  },
) {
  const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
  const normalizedCode = args.code.trim().toUpperCase();
  const matches = await ctx.db
    .query("reservations")
    .withIndex("by_code", (q) => q.eq("code", normalizedCode))
    .take(2);

  if (matches.length !== 1) {
    return {
      ok: false as const,
      errorEn: "Reservation not found.",
      errorAr: "الحجز غير موجود.",
    };
  }

  const match = matches[0]!;
  const now = Date.now();
  await cancelReleaseJobSafely(ctx, match.releaseJobId);
  if (match.status === "seated") {
    await closeLinkedSessionsForReservation(ctx, match._id, now, { actor });
  }
  await ctx.db.delete("reservations", match._id);

  await writeAuditLog(ctx, {
    actor,
    action: "reservation.admin_delete",
    targetType: "reservation",
    targetId: match.code,
    summary: `Permanently deleted reservation #${match.code} (${match.name}, ${match.date} ${match.time}, ${match.guests} guests, was ${match.status})`,
  });

  return { ok: true as const };
}

const SWEEP_RESERVATION_BATCH_LIMIT = 100;
const SEATED_STALE_GRACE_MS = 4 * 60 * 60 * 1000;

/**
 * Periodic reconciliation sweep:
 * - Queries timestamped expired rows separately from legacy `startMs === undefined` rows
 *   so malformed legacy records can never starve modern reservations.
 * - Marks expired `confirmed` rows as `no_show` (recording member no-show), backfills
 *   derived timestamps on valid future legacy rows, and completes stale `seated` rows.
 */
export async function handleSweepExpiredReservations(
  ctx: MutationCtx,
  now = Date.now(),
): Promise<{ readonly expiredNoShows: number; readonly completedSeated: number }> {
  const confirmedCutoffMs = now - GRACE_PERIOD_MS;
  const seatedCutoffMs = now - SEATED_STALE_GRACE_MS;

  const [
    confirmedExpiredIndexed,
    confirmedLegacy,
    seatedExpiredIndexed,
    seatedLegacy,
  ] = await Promise.all([
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q
          .eq("status", "confirmed")
          .gte("startMs", 0)
          .lte("startMs", confirmedCutoffMs),
      )
      .take(SWEEP_RESERVATION_BATCH_LIMIT),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q.eq("status", "confirmed").eq("startMs", undefined),
      )
      .take(SWEEP_RESERVATION_BATCH_LIMIT),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q
          .eq("status", "seated")
          .gte("startMs", 0)
          .lte("startMs", seatedCutoffMs),
      )
      .take(SWEEP_RESERVATION_BATCH_LIMIT),
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q.eq("status", "seated").eq("startMs", undefined),
      )
      .take(SWEEP_RESERVATION_BATCH_LIMIT),
  ]);

  let expiredNoShows = 0;
  for (const row of [...confirmedExpiredIndexed, ...confirmedLegacy]) {
    const interval = resolveReservationInterval(row);
    const startMs = row.startMs ?? interval?.startMs;
    const endMs = row.endMs ?? interval?.endMs;
    const graceExpiresAtMs =
      row.graceExpiresAtMs ??
      (startMs !== undefined ? startMs + GRACE_PERIOD_MS : undefined);
    if (graceExpiresAtMs === undefined) {
      continue;
    }
    if (now <= graceExpiresAtMs) {
      // Backfill valid legacy future rows so they exit the startMs=undefined bucket.
      if (row.startMs === undefined && startMs !== undefined) {
        await ctx.db.patch("reservations", row._id, {
          startMs,
          endMs,
          graceExpiresAtMs,
          updatedAtMs: now,
        });
      }
      continue;
    }
    if (await isAssignedTableOccupiedByOther(ctx, row, now)) {
      continue;
    }
    await cancelReleaseJobSafely(ctx, row.releaseJobId);
    await ctx.db.patch("reservations", row._id, {
      status: "no_show",
      releaseJobId: undefined,
      startMs,
      endMs,
      graceExpiresAtMs,
      updatedAtMs: now,
    });
    await settleNoShowStrike(ctx, { ...row, startMs }, now);
    expiredNoShows += 1;
  }

  let completedSeated = 0;
  for (const row of [...seatedExpiredIndexed, ...seatedLegacy]) {
    const interval = resolveReservationInterval(row);
    const startMs = row.startMs ?? interval?.startMs;
    const endMs = row.endMs ?? interval?.endMs;
    if (endMs === undefined) {
      continue;
    }
    if (now <= endMs + SEATED_STALE_GRACE_MS) {
      if (row.startMs === undefined && startMs !== undefined) {
        await ctx.db.patch("reservations", row._id, {
          startMs,
          endMs,
          updatedAtMs: now,
        });
      }
      continue;
    }
    if (await hasLiveLinkedSession(ctx, row, now)) {
      // Still eating (or food still cooking): complete it when that visit closes.
      continue;
    }
    await cancelReleaseJobSafely(ctx, row.releaseJobId);
    await ctx.db.patch("reservations", row._id, {
      status: "completed",
      releaseJobId: undefined,
      startMs,
      endMs,
      updatedAtMs: now,
    });
    await closeLinkedSessionsForReservation(ctx, row._id, now, { keepLiveSessions: true });
    completedSeated += 1;
  }

  return { expiredNoShows, completedSeated };
}
