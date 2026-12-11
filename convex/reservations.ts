/**
 * Table reservations, live Cairo slot availability, and delivery waitlist endpoints.
 *
 * Why `createReservation` and `joinWaitlist` are Convex `action`s instead of `mutation`s:
 * Both are unauthenticated public forms that write to the DB and send emails via Gmail SMTP.
 * Convex only permits external `fetch()` calls inside actions, so each action first verifies
 * the Cloudflare Turnstile token server-side (`verifyTurnstileToken`) and only then invokes
 * an `internalMutation` (which cannot be called directly by browsers).
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  action,
  internalMutation,
  mutation,
  query,
} from "./_generated/server";
import { verifyTurnstileToken } from "./lib/security/turnstile";
import { resolveMemberBySessionToken } from "./auth";
import { requireRole } from "./lib/auth/rbac";
import {
  loadSpatialFloorTables,
  loadWindowBookingsForDate,
  resolveReservationInterval,
} from "./lib/reservations/reservationDb";
import {
  allocateTables,
  cairoLocalDateTimeToUtcMs,
  findNearestAvailableSlots,
  getSeatingDurationMinutes,
  GRACE_PERIOD_MS,
  isRealIsoDate,
  isWithinOperatingSeatingMinutes,
  MAX_BOOKING_HORIZON_MS,
  MAX_PARTY_SIZE,
  MIN_LEAD_TIME_MS,
  MIN_PARTY_SIZE,
  parseTimeSlotToMinutes,
  SELF_SERVICE_EDIT_CUTOFF_MS,
  type SeatingPreference,
} from "./lib/reservations/reservationEngine";
import {
  handleAdminDeleteReservation,
  handleCancelReservationByMember,
  handleCancelReservationByToken,
  handleSweepExpiredReservations,
  handleUpdateReservationStatus,
} from "./lib/reservations/reservationLifecycle";
import {
  isAssignedTableOccupiedByOther,
  settleNoShowStrike,
} from "./lib/reservations/reservationTableUse";
import {
  handleCreateReservation,
  handleUpdateReservationByToken,
  type CreateReservationResult,
} from "./lib/reservations/reservationMutations";
import {
  handleListAllReservations,
  handleLookupStaffReservations,
} from "./lib/reservations/reservationStaffList";
import {
  reservationOccasionValidator,
  reservationStatusValidator,
  seatingPreferenceValidator,
} from "./validators";

const SUGGESTION_WINDOW_PADDING_MS = 90 * 60 * 1000;

export const checkSlotAvailability = query({
  args: {
    date: v.string(),
    time: v.string(),
    guests: v.number(),
    seatingZone: v.optional(seatingPreferenceValidator),
    excludeToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const cleanedDate = args.date.trim();
    const minutes = parseTimeSlotToMinutes(args.time);
    const guests = Math.round(args.guests);
    const preferredZone: SeatingPreference = args.seatingZone ?? "any";

    if (
      !isRealIsoDate(cleanedDate) ||
      minutes === null ||
      !isWithinOperatingSeatingMinutes(minutes) ||
      guests < MIN_PARTY_SIZE ||
      guests > MAX_PARTY_SIZE
    ) {
      return {
        available: false,
        durationMinutes: getSeatingDurationMinutes(
          Math.min(MAX_PARTY_SIZE, Math.max(MIN_PARTY_SIZE, guests || 2)),
        ),
        suggestions: [],
      };
    }

    const startMs = cairoLocalDateTimeToUtcMs(cleanedDate, minutes);
    const now = Date.now();
    // Both ends of the booking window are enforced here, exactly like the
    // create path does. A slot beyond the horizon can never be booked, so
    // offering it as available would promise something the booking rejects.
    if (
      startMs === null ||
      startMs < now + MIN_LEAD_TIME_MS ||
      startMs > now + MAX_BOOKING_HORIZON_MS
    ) {
      return {
        available: false,
        durationMinutes: getSeatingDurationMinutes(guests),
        suggestions: [],
      };
    }

    const durationMinutes = getSeatingDurationMinutes(guests);
    const endMs = startMs + durationMinutes * 60 * 1000;
    let excludeBookingId: string | undefined;
    if (args.excludeToken?.trim()) {
      const match = await ctx.db
        .query("reservations")
        .withIndex("by_manage_token", (q) =>
          q.eq("manageToken", args.excludeToken!.trim()),
        )
        .first();
      if (match) {
        excludeBookingId = String(match._id);
      }
    }

    const tables = await loadSpatialFloorTables(ctx);
    const existingBookings = await loadWindowBookingsForDate(
      ctx,
      cleanedDate,
      tables,
      now,
      {
        startMs: startMs - SUGGESTION_WINDOW_PADDING_MS,
        endMs: endMs + SUGGESTION_WINDOW_PADDING_MS,
      },
    );

    const allocation = allocateTables({
      tables,
      existingBookings,
      guests,
      startMs,
      endMs,
      preferredZone,
      excludeBookingId,
    });

    if (allocation.ok) {
      return {
        available: true,
        durationMinutes,
        assignedZone: allocation.zone,
        matchedPreference: allocation.matchedPreference,
        tableCount: allocation.tableNumbers.length,
        suggestions: [],
      };
    }

    const suggestions = findNearestAvailableSlots({
      tables,
      existingBookings,
      dateIso: cleanedDate,
      requestedMinutes: minutes,
      guests,
      preferredZone,
      nowMs: now + MIN_LEAD_TIME_MS,
      excludeBookingId,
    });

    return {
      available: false,
      durationMinutes,
      suggestions: suggestions.map((s) => ({
        time: s.time,
        timeAr: s.timeAr,
        offsetMinutes: s.offsetMinutes,
        zone: s.zone,
        matchedPreference: s.matchedPreference,
      })),
    };
  },
});

export const listMyReservations = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    if (!member) {
      return [];
    }
    const rows = await ctx.db
      .query("reservations")
      .withIndex("by_member", (q) => q.eq("memberId", member.memberId))
      .order("desc")
      .filter((q) => q.neq(q.field("status"), "cancelled"))
      .take(25);

    const now = Date.now();
    return rows.map((row) => {
      const interval = resolveReservationInterval(row);
      const startMs = row.startMs ?? interval?.startMs;
      const endMs = row.endMs ?? interval?.endMs;
      const graceExpiresAtMs = row.graceExpiresAtMs ?? (startMs !== undefined ? startMs + GRACE_PERIOD_MS : undefined);
      const status = row.status === "confirmed" && graceExpiresAtMs !== undefined && now > graceExpiresAtMs ? ("no_show" as const) : row.status;
      return { _id: row._id, code: row.code, name: row.name, phone: row.phone, email: row.email, date: row.date, time: row.time, guests: row.guests, status, assignedTableNumbers: row.assignedTableNumbers, assignedZone: row.assignedZone, seatingZone: row.seatingZone, occasion: row.occasion, specialRequest: row.specialRequest, startMs, endMs, graceExpiresAtMs, seatingDurationMinutes: row.seatingDurationMinutes, manageToken: row.manageToken, createdAtMs: row.createdAtMs };
    });
  },
});

export const getReservationByToken = query({
  // clockMinute is a refresh key only (see tables.listFloorTables): edit/cancel cutoffs move with time.
  args: { token: v.string(), clockMinute: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const cleanedToken = args.token.trim();
    if (cleanedToken.length < 16) {
      return null;
    }
    const match = await ctx.db
      .query("reservations")
      .withIndex("by_manage_token", (q) => q.eq("manageToken", cleanedToken))
      .first();
    if (!match) {
      return null;
    }

    const now = Date.now();
    const interval = resolveReservationInterval(match);
    const startMs = interval?.startMs ?? match.startMs ?? now;
    const endMs = interval?.endMs ?? match.endMs ?? startMs + 90 * 60 * 1000;
    const graceExpiresAtMs = match.graceExpiresAtMs ?? startMs + GRACE_PERIOD_MS;
    const seatingDurationMinutes =
      match.seatingDurationMinutes ?? getSeatingDurationMinutes(match.guests);
    const effectiveStatus =
      match.status === "confirmed" && now > graceExpiresAtMs
        ? ("no_show" as const)
        : match.status;
    const isConfirmed = effectiveStatus === "confirmed";

    return {
      code: match.code,
      name: match.name,
      phone: match.phone,
      email: match.email,
      date: match.date,
      time: match.time,
      guests: match.guests,
      status: effectiveStatus,
      assignedTableNumbers: match.assignedTableNumbers ?? [],
      assignedZone: match.assignedZone ?? "indoor",
      seatingZone: match.seatingZone ?? "any",
      occasion: match.occasion ?? "none",
      specialRequest: match.specialRequest ?? "",
      startMs,
      endMs,
      graceExpiresAtMs,
      seatingDurationMinutes,
      canEdit: isConfirmed && startMs - now >= SELF_SERVICE_EDIT_CUTOFF_MS,
      canCancel: isConfirmed && now <= graceExpiresAtMs,
      createdAtMs: match.createdAtMs,
      updatedAtMs: match.updatedAtMs,
    };
  },
});

// Exposed as an action because Turnstile verification needs `fetch`, which
// Convex only allows in actions. The write itself stays in an internal mutation.
export const createReservation = action({
  args: {
    sessionToken: v.optional(v.string()),
    name: v.string(),
    phone: v.string(),
    email: v.string(),
    date: v.string(),
    time: v.string(),
    guests: v.number(),
    occasion: v.optional(reservationOccasionValidator),
    seatingZone: v.optional(seatingPreferenceValidator),
    specialRequest: v.optional(v.string()),
    originUrl: v.optional(v.string()),
    locale: v.optional(v.union(v.literal("en"), v.literal("ar"))),
    turnstileToken: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<CreateReservationResult> => {
    const verified = await verifyTurnstileToken(
      args.turnstileToken,
      "reserve",
    );
    if (!verified) {
      return {
        ok: false as const,
        errorCode: "bot_check_failed" as const,
        errorEn: "Bot check failed. Please retry.",
        errorAr: "فشل التحقق من البوت. حاول مرة أخرى.",
      };
    }
    return ctx.runMutation(
      internal.reservationsInternal.createReservationInternal,
      {
        sessionToken: args.sessionToken,
        name: args.name,
        phone: args.phone,
        email: args.email,
        date: args.date,
        time: args.time,
        guests: args.guests,
        occasion: args.occasion,
        seatingZone: args.seatingZone,
        specialRequest: args.specialRequest,
        originUrl: args.originUrl,
        locale: args.locale,
      },
    );
  },
});

export const updateReservationByToken = mutation({
  args: {
    token: v.string(),
    date: v.string(),
    time: v.string(),
    guests: v.number(),
    seatingZone: v.optional(seatingPreferenceValidator),
    occasion: v.optional(reservationOccasionValidator),
    specialRequest: v.optional(v.string()),
    originUrl: v.optional(v.string()),
    locale: v.optional(v.union(v.literal("en"), v.literal("ar"))),
  },
  handler: async (ctx, args) => handleUpdateReservationByToken(ctx, args),
});

export const cancelReservation = mutation({
  args: {
    sessionToken: v.optional(v.string()),
    code: v.string(),
    originUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => handleCancelReservationByMember(ctx, args),
});

export const cancelReservationByToken = mutation({
  args: {
    token: v.string(),
    originUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => handleCancelReservationByToken(ctx, args),
});

export const releaseExpiredHold = internalMutation({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const res = await ctx.db.get("reservations", args.reservationId);
    if (!res || res.status !== "confirmed") {
      return { released: false as const };
    }
    const now = Date.now();
    const effectiveGraceMs =
      res.graceExpiresAtMs ??
      (res.startMs !== undefined ? res.startMs + 20 * 60 * 1000 : undefined);
    if (effectiveGraceMs !== undefined && now + 1000 < effectiveGraceMs) {
      const nextJobId = await ctx.scheduler.runAt(
        effectiveGraceMs,
        internal.reservations.releaseExpiredHold,
        { reservationId: res._id },
      );
      await ctx.db.patch("reservations", res._id, {
        graceExpiresAtMs: effectiveGraceMs,
        releaseJobId: nextJobId,
      });
      return { released: false as const, rescheduled: true as const };
    }
    if (await isAssignedTableOccupiedByOther(ctx, res, now)) {
      // Table still held by another party: staff handle it, never a no-show.
      // The periodic sweep re-checks once the table frees.
      return { released: false as const, deferred: true as const };
    }
    await ctx.db.patch("reservations", res._id, {
      status: "no_show",
      releaseJobId: undefined,
      updatedAtMs: now,
    });
    // Same rule as the sweep: if someone sat at the booked table around its time (very
    // likely the party, without their code), the booking lapses without a strike.
    await settleNoShowStrike(ctx, res, now);
    return { released: true as const, code: res.code };
  },
});

export const sweepExpiredReservationsInternal = internalMutation({
  args: {},
  handler: (ctx) => handleSweepExpiredReservations(ctx),
});

export const joinWaitlist = action({
  args: { email: v.string(), turnstileToken: v.optional(v.string()) },
  handler: async (
    ctx,
    args,
  ): Promise<{ readonly ok: boolean; readonly alreadyJoined: boolean }> => {
    const verified = await verifyTurnstileToken(
      args.turnstileToken,
      "waitlist",
    );
    if (!verified) {
      return { ok: false as const, alreadyJoined: false };
    }
    return ctx.runMutation(internal.reservationsInternal.joinWaitlistInternal, {
      email: args.email,
    });
  },
});

export const listAllReservations = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(reservationStatusValidator),
    date: v.optional(v.string()),
  },
  // Floor staff may read the list (contact details are blanked for them); changing
  // a booking still needs cashier or admin.
  handler: (ctx, args) => handleListAllReservations(ctx, args),
});

export const lookupStaffReservations = query({
  args: {
    sessionToken: v.string(),
    query: v.string(),
  },
  handler: (ctx, args) => handleLookupStaffReservations(ctx, args),
});

export const createStaffReservation = mutation({
  args: {
    sessionToken: v.string(),
    name: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    date: v.string(),
    time: v.string(),
    guests: v.number(),
    occasion: v.optional(reservationOccasionValidator),
    seatingZone: v.optional(seatingPreferenceValidator),
    specialRequest: v.optional(v.string()),
    originUrl: v.optional(v.string()),
    locale: v.optional(v.union(v.literal("en"), v.literal("ar"))),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, [
      "cashier",
      "admin",
    ]);
    return handleCreateReservation(ctx, { ...args, staffActor: actor });
  },
});

export const updateReservationStatus = mutation({
  args: {
    sessionToken: v.string(),
    code: v.string(),
    status: reservationStatusValidator,
    tableNumber: v.optional(v.string()),
  },
  handler: async (ctx, args) => handleUpdateReservationStatus(ctx, args),
});

export const adminDeleteReservation = mutation({
  args: {
    sessionToken: v.string(),
    code: v.string(),
  },
  handler: async (ctx, args) => handleAdminDeleteReservation(ctx, args),
});
