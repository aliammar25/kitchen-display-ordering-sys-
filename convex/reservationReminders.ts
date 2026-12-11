/** Day-of reminder emails for confirmed bookings, with a cancel link. */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { getCairoServiceDayKey } from "./lib/core/venueTime";
import { cancelReleaseJobSafely } from "./lib/reservations/reservationDb";
import { cairoLocalDateTimeToUtcMs } from "./lib/reservations/reservationTime";

const MORNING_REMINDER_MINUTES = 10 * 60;
const FALLBACK_LEAD_MS = 3 * 60 * 60 * 1000;
const SHORT_FALLBACK_LEAD_MS = 60 * 60 * 1000;
/** Under this much time before the booking, a late-running reminder is skipped. */
const LATE_REMINDER_CUTOFF_MS = 15 * 60 * 1000;
const MIN_REMINDER_NOTICE_MS = 15 * 60 * 1000;

/**
 * 10:00 AM Cairo on the booking's service day (late-night bookings count as the evening before).
 * Booked the same day after that: 3 h before, else 60 min before. Nothing if under 15 min away.
 */
export function reminderSendAtMs(startMs: number, now: number): number | null {
  const morningMs = cairoLocalDateTimeToUtcMs(getCairoServiceDayKey(startMs), MORNING_REMINDER_MINUTES);
  const earliestMs = now + MIN_REMINDER_NOTICE_MS;
  if (morningMs !== null && morningMs >= earliestMs && morningMs < startMs) {
    return morningMs;
  }
  const fallbackMs = startMs - FALLBACK_LEAD_MS;
  if (fallbackMs >= earliestMs) {
    return fallbackMs;
  }
  const shortFallbackMs = startMs - SHORT_FALLBACK_LEAD_MS;
  return shortFallbackMs >= earliestMs ? shortFallbackMs : null;
}

/** Queue the day-of reminder, replacing any earlier one so a booking never gets two. */
export async function scheduleReservationReminder(
  ctx: MutationCtx,
  params: {
    readonly reservationId: Id<"reservations">;
    readonly startMs: number;
    readonly previousJobId?: Id<"_scheduled_functions">;
    readonly originUrl?: string;
    readonly now: number;
  },
): Promise<void> {
  await cancelReleaseJobSafely(ctx, params.previousJobId);
  const sendAtMs = reminderSendAtMs(params.startMs, params.now);
  const reminderJobId =
    sendAtMs === null
      ? undefined
      : await ctx.scheduler.runAt(sendAtMs, internal.reservationReminders.sendReminderIfStillDue, {
          reservationId: params.reservationId,
          expectedStartMs: params.startMs,
          originUrl: params.originUrl,
        });
  await ctx.db.patch("reservations", params.reservationId, { reminderJobId });
}

/** Sends only if the booking is still confirmed at the same time (edits queue a new one). */
export const sendReminderIfStillDue = internalMutation({
  args: {
    reservationId: v.id("reservations"),
    expectedStartMs: v.number(),
    originUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const res = await ctx.db.get("reservations", args.reservationId);
    if (!res || res.status !== "confirmed" || res.startMs !== args.expectedStartMs || !res.email) {
      return { sent: false };
    }
    // A job that runs late must not remind a party whose table time has nearly come.
    if (Date.now() > args.expectedStartMs - LATE_REMINDER_CUTOFF_MS) {
      return { sent: false };
    }
    await ctx.scheduler.runAfter(0, internal.authActions.sendReservationConfirmationEmail, {
      event: "reminder",
      locale: res.locale,
      code: res.code,
      name: res.name,
      email: res.email,
      phone: res.phone,
      date: res.date,
      time: res.time,
      guests: res.guests,
      manageToken: res.manageToken,
      assignedTableNumbers: res.assignedTableNumbers,
      assignedZone: res.assignedZone,
      seatingDurationMinutes: res.seatingDurationMinutes,
      occasion: res.occasion,
      specialRequest: res.specialRequest,
      originUrl: args.originUrl,
    });
    return { sent: true };
  },
});
