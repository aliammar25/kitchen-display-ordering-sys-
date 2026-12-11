/** Core reservation creation, modification, check-in, and cancellation DB mutations. */
import { internal } from "../../_generated/api";
import type { MutationCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { scheduleReservationReminder } from "../../reservationReminders";
import { writeAuditLog, type AuthenticatedMember } from "../auth/rbac";
import { generateRandomHex } from "../security/crypto";
import {
  cancelReleaseJobSafely,
  collectLinkedIdentityBookings,
  evaluateIdentityAbuseAndMismatch,
  generateUniqueReservationCode,
  loadSpatialFloorTables,
  loadWindowBookingsForDate,
  resolveReservationInterval,
} from "./reservationDb";
import {
  allocateTables,
  cairoLocalDateTimeToUtcMs,
  findNearestAvailableSlots,
  formatMinutesTo12Hour,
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
  type ReservationOccasion,
  type SeatingPreference,
} from "./reservationEngine";
import { isValidEmailAddress, normalizeEgyptianMobile } from "../security/validation";

const SUGGESTION_WINDOW_PADDING_MS = 90 * 60 * 1000;

export async function handleCreateReservation(
  ctx: MutationCtx,
  args: {
    readonly sessionToken?: string;
    readonly staffActor?: AuthenticatedMember;
    readonly name: string;
    readonly phone: string;
    readonly email?: string;
    readonly date: string;
    readonly time: string;
    readonly guests: number;
    readonly occasion?: ReservationOccasion;
    readonly seatingZone?: SeatingPreference;
    readonly specialRequest?: string;
    readonly originUrl?: string;
    readonly locale?: "en" | "ar";
  },
) {
  const now = Date.now();
  const isStaffBooking = Boolean(args.staffActor);
  const cleanedName = args.name.trim().slice(0, 80);
  const cleanedDate = args.date.trim();
  const parsedMinutes = parseTimeSlotToMinutes(args.time);
  const preferredZone: SeatingPreference = args.seatingZone ?? "any";
  const occasion: ReservationOccasion = args.occasion ?? "none";
  const specialRequest = args.specialRequest?.trim().slice(0, 240) ?? "";
  const locale: "en" | "ar" = args.locale === "ar" ? "ar" : "en";

  if (cleanedName.length < 2) {
    return { ok: false as const, errorCode: "invalid_name" as const, errorEn: "Enter your full name.", errorAr: "اكتب اسمك الكامل." };
  }
  if (!isRealIsoDate(cleanedDate) || parsedMinutes === null || !isWithinOperatingSeatingMinutes(parsedMinutes)) {
    return { ok: false as const, errorCode: "invalid_slot" as const, errorEn: "Select a valid reservation date and seating time (12:00 PM to 11:30 PM).", errorAr: "اختار تاريخ ووقت حجز صحيح بين 12:00 م و 11:30 م." };
  }
  const startMs = cairoLocalDateTimeToUtcMs(cleanedDate, parsedMinutes);
  const minStartMs = isStaffBooking ? now : now + MIN_LEAD_TIME_MS;
  if (startMs === null || startMs < minStartMs || startMs > now + MAX_BOOKING_HORIZON_MS) {
    return {
      ok: false as const,
      errorCode: "out_of_window" as const,
      errorEn: isStaffBooking ? "Choose a seating time from now up to 30 days ahead." : "Online bookings require at least 2 hours notice (up to 30 days ahead). Walk-ins are always welcome!",
      errorAr: isStaffBooking ? "اختار ميعاد من دلوقتي ولحد 30 يوم قدام." : "الحجز الأونلاين يتطلب ساعتين مقدماً على الأقل (وحتى 30 يوماً). يمكنك دائماً الحضور مباشرة بدون حجز!",
    };
  }
  const normalizedPhone = normalizeEgyptianMobile(args.phone.trim());
  if (!normalizedPhone) {
    return { ok: false as const, errorCode: "invalid_phone" as const, errorEn: "Enter a real Egyptian mobile number (e.g. 010 2345 6789).", errorAr: "اكتب رقم موبايل مصري حقيقي (مثال: 010 2345 6789)." };
  }
  if (!Number.isInteger(args.guests) || args.guests < MIN_PARTY_SIZE || args.guests > MAX_PARTY_SIZE) {
    return { ok: false as const, errorCode: "invalid_guests" as const, errorEn: "Party size must be between 1 and 20 guests.", errorAr: "عدد الأفراد لازم يكون بين 1 و 20 فرد." };
  }
  const rawEmail = (args.email ?? "").trim().toLowerCase().slice(0, 120);
  if ((!isStaffBooking && !rawEmail) || (rawEmail.length > 0 && !isValidEmailAddress(rawEmail))) {
    return { ok: false as const, errorCode: "invalid_email" as const, errorEn: "Enter a valid email address.", errorAr: "اكتب بريد إلكتروني صحيح." };
  }
  const cleanedEmail = rawEmail || undefined;

  const member = isStaffBooking ? null : await resolveMemberBySessionToken(ctx, args.sessionToken);
  const memberDoc = member?.memberId ? await ctx.db.get("members", member.memberId) : null;
  const seatingDurationMinutes = getSeatingDurationMinutes(args.guests);
  const endMs = startMs + seatingDurationMinutes * 60 * 1000;
  const graceExpiresAtMs = startMs + GRACE_PERIOD_MS;
  const canonicalTime = formatMinutesTo12Hour(parsedMinutes, false);

  const linkedBookings = await collectLinkedIdentityBookings(ctx, {
    normalizedPhone,
    cleanedEmail,
    memberId: member?.memberId,
  });
  const guard = evaluateIdentityAbuseAndMismatch({
    linkedBookings,
    normalizedPhone,
    cleanedEmail,
    memberId: member?.memberId,
    memberNoShowCount: memberDoc?.noShowCount,
    cleanedDate,
    parsedMinutes,
    startMs,
    endMs,
    now,
    checkBurstAndCap: !isStaffBooking,
  });
  if (!guard.ok) {
    return guard;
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
    guests: args.guests,
    startMs,
    endMs,
    preferredZone,
  });

  if (!allocation.ok) {
    const suggestions = findNearestAvailableSlots({
      tables,
      existingBookings,
      dateIso: cleanedDate,
      requestedMinutes: parsedMinutes,
      guests: args.guests,
      preferredZone,
      nowMs: minStartMs,
    });
    return {
      ok: false as const,
      errorCode: "slot_unavailable" as const,
      suggestions: suggestions.map((s) => ({
        time: s.time,
        timeAr: s.timeAr,
        offsetMinutes: s.offsetMinutes,
        zone: s.zone,
        matchedPreference: s.matchedPreference,
      })),
      errorEn: "That time slot is full for your party size. Choose one of the nearest available times below.",
      errorAr: "الميعاد ده اكتمل لعدد الأفراد المطلوب. اختار أقرب ميعاد متاح من تحت.",
    };
  }

  const code = await generateUniqueReservationCode(ctx);
  const manageToken = generateRandomHex(24);
  const reservationId = await ctx.db.insert("reservations", {
    code,
    memberId: member?.memberId,
    name: cleanedName,
    phone: normalizedPhone,
    email: cleanedEmail,
    date: cleanedDate,
    time: canonicalTime,
    guests: args.guests,
    assignedTableNumbers: [...allocation.tableNumbers],
    assignedZone: allocation.zone,
    startMs,
    endMs,
    graceExpiresAtMs,
    seatingDurationMinutes,
    manageToken,
    occasion,
    seatingZone: preferredZone,
    specialRequest,
    identityMismatchFlag: guard.identityMismatchFlag || undefined,
    priorNoShowCount: guard.priorNoShowCount > 0 ? guard.priorNoShowCount : undefined,
    repeatedNoShowFlag: guard.repeatedNoShowFlag || undefined,
    locale,
    status: "confirmed",
    updatedByMemberId: args.staffActor?.memberId,
    createdAtMs: now,
  });

  for (const linkedId of guard.mismatchedLinkedIds) {
    await ctx.db.patch("reservations", linkedId, { identityMismatchFlag: true });
  }

  const releaseJobId = await ctx.scheduler.runAt(
    graceExpiresAtMs,
    internal.reservations.releaseExpiredHold,
    { reservationId },
  );
  await ctx.db.patch("reservations", reservationId, { releaseJobId });

  if (cleanedEmail) {
    await ctx.scheduler.runAfter(
      0,
      internal.authActions.sendReservationConfirmationEmail,
      {
        event: "confirmed",
        locale,
        code,
        name: cleanedName,
        email: cleanedEmail,
        phone: normalizedPhone,
        date: cleanedDate,
        time: canonicalTime,
        guests: args.guests,
        manageToken,
        assignedTableNumbers: [...allocation.tableNumbers],
        assignedZone: allocation.zone,
        seatingDurationMinutes,
        occasion,
        specialRequest: specialRequest || undefined,
        originUrl: args.originUrl,
      },
    );
    await scheduleReservationReminder(ctx, { reservationId, startMs, originUrl: args.originUrl, now });
  }

  if (args.staffActor) {
    await writeAuditLog(ctx, {
      actor: args.staffActor,
      action: "reservation.staff_create",
      targetType: "reservation",
      targetId: code,
      summary: `Booked #${code} for ${cleanedName} (${args.guests} guests, ${cleanedDate} ${canonicalTime}, T${allocation.tableNumbers.join("+")})`,
    });
  }

  return {
    ok: true as const,
    reservationId,
    code,
    manageToken,
    assignedTableNumbers: [...allocation.tableNumbers],
    assignedZone: allocation.zone,
    matchedPreference: allocation.matchedPreference,
    startMs,
    endMs,
    graceExpiresAtMs,
    seatingDurationMinutes,
    occasion,
    seatingZone: preferredZone,
    specialRequest,
    createdAtMs: now,
  };
}

export async function handleUpdateReservationByToken(
  ctx: MutationCtx,
  args: {
    readonly token: string;
    readonly date: string;
    readonly time: string;
    readonly guests: number;
    readonly seatingZone?: SeatingPreference;
    readonly occasion?: ReservationOccasion;
    readonly specialRequest?: string;
    readonly originUrl?: string;
    readonly locale?: "en" | "ar";
  },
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
    return { ok: false as const, errorCode: "not_found" as const, errorEn: "Reservation not found.", errorAr: "الحجز غير موجود." };
  }
  if (match.status !== "confirmed") {
    return { ok: false as const, errorCode: "not_editable" as const, errorEn: "This reservation can no longer be edited.", errorAr: "لا يمكن تعديل هذا الحجز الآن." };
  }

  const now = Date.now();
  const existingStartMs = resolveReservationInterval(match)?.startMs ?? match.startMs ?? 0;
  if (existingStartMs - now < SELF_SERVICE_EDIT_CUTOFF_MS) {
    return {
      ok: false as const,
      errorCode: "cutoff_passed" as const,
      errorEn: "Online edits close 2 hours before your seating time.",
      errorAr: "التعديل أونلاين بيقفل قبل ميعاد الجلوس بساعتين.",
    };
  }

  const cleanedDate = args.date.trim();
  const parsedMinutes = parseTimeSlotToMinutes(args.time);
  if (!isRealIsoDate(cleanedDate) || parsedMinutes === null || !isWithinOperatingSeatingMinutes(parsedMinutes)) {
    return { ok: false as const, errorCode: "invalid_slot" as const, errorEn: "Select a valid date and seating time (12:00 PM to 11:30 PM).", errorAr: "اختار تاريخ ووقت صحيح بين 12:00 م و 11:30 م." };
  }
  if (!Number.isInteger(args.guests) || args.guests < MIN_PARTY_SIZE || args.guests > MAX_PARTY_SIZE) {
    return { ok: false as const, errorCode: "invalid_guests" as const, errorEn: "Party size must be between 1 and 20 guests.", errorAr: "عدد الأفراد لازم يكون بين 1 و 20 فرد." };
  }
  const newStartMs = cairoLocalDateTimeToUtcMs(cleanedDate, parsedMinutes);
  if (newStartMs === null || newStartMs > now + MAX_BOOKING_HORIZON_MS) {
    return { ok: false as const, errorCode: "out_of_window" as const, errorEn: "Bookings are open from today up to 30 days ahead.", errorAr: "الحجز متاح من النهاردة ولحد 30 يوم مقدما." };
  }
  // H6: Enforce 2-hour self-service edit cutoff on BOTH old start time and new start time.
  if (newStartMs - now < SELF_SERVICE_EDIT_CUTOFF_MS) {
    return {
      ok: false as const,
      errorCode: "cutoff_passed" as const,
      errorEn: "Rescheduled time must be at least 2 hours from now.",
      errorAr: "لازم الميعاد الجديد يكون بعد ساعتين على الأقل من دلوقتي.",
    };
  }

  const durationMinutes = getSeatingDurationMinutes(args.guests);
  const newEndMs = newStartMs + durationMinutes * 60 * 1000;
  const newGraceExpiresAtMs = newStartMs + GRACE_PERIOD_MS;
  const canonicalTime = formatMinutesTo12Hour(parsedMinutes, false);
  const preferredZone: SeatingPreference = args.seatingZone ?? match.seatingZone ?? "any";
  const occasion: ReservationOccasion = args.occasion ?? match.occasion ?? "none";
  const specialRequest = args.specialRequest !== undefined ? args.specialRequest.trim().slice(0, 240) : (match.specialRequest ?? "");
  const effectiveLocale: "en" | "ar" = args.locale ?? match.locale ?? "en";

  const normalizedPhone = normalizeEgyptianMobile(match.phone) ?? match.phone;
  const linkedBookings = await collectLinkedIdentityBookings(ctx, {
    normalizedPhone,
    cleanedEmail: match.email?.trim().toLowerCase(),
    memberId: match.memberId,
  });
  const guard = evaluateIdentityAbuseAndMismatch({
    linkedBookings,
    normalizedPhone,
    cleanedEmail: match.email?.trim().toLowerCase(),
    memberId: match.memberId,
    cleanedDate,
    parsedMinutes,
    startMs: newStartMs,
    endMs: newEndMs,
    now,
    excludeId: match._id,
    checkBurstAndCap: false,
  });
  if (!guard.ok) {
    return guard;
  }

  const tables = await loadSpatialFloorTables(ctx);
  const existingBookings = await loadWindowBookingsForDate(
    ctx,
    cleanedDate,
    tables,
    now,
    {
      startMs: newStartMs - SUGGESTION_WINDOW_PADDING_MS,
      endMs: newEndMs + SUGGESTION_WINDOW_PADDING_MS,
    },
  );
  const allocation = allocateTables({
    tables,
    existingBookings,
    guests: args.guests,
    startMs: newStartMs,
    endMs: newEndMs,
    preferredZone,
    excludeBookingId: String(match._id),
  });

  if (!allocation.ok) {
    const suggestions = findNearestAvailableSlots({
      tables,
      existingBookings,
      dateIso: cleanedDate,
      requestedMinutes: parsedMinutes,
      guests: args.guests,
      preferredZone,
      nowMs: now + SELF_SERVICE_EDIT_CUTOFF_MS,
      excludeBookingId: String(match._id),
    });
    return {
      ok: false as const,
      errorCode: "slot_unavailable" as const,
      suggestions: suggestions.map((s) => ({
        time: s.time,
        timeAr: s.timeAr,
        offsetMinutes: s.offsetMinutes,
        zone: s.zone,
        matchedPreference: s.matchedPreference,
      })),
      errorEn: "That time slot is full for your party size. Pick one of the nearest open times below.",
      errorAr: "الميعاد ده اكتمل لعدد الأفراد المطلوب. اختار أقرب ميعاد متاح من تحت.",
    };
  }

  await cancelReleaseJobSafely(ctx, match.releaseJobId);
  const nextReleaseJobId = await ctx.scheduler.runAt(
    newGraceExpiresAtMs,
    internal.reservations.releaseExpiredHold,
    { reservationId: match._id },
  );
  await ctx.db.patch("reservations", match._id, {
    date: cleanedDate,
    time: canonicalTime,
    guests: args.guests,
    assignedTableNumbers: [...allocation.tableNumbers],
    assignedZone: allocation.zone,
    seatingZone: preferredZone,
    occasion,
    specialRequest,
    startMs: newStartMs,
    endMs: newEndMs,
    graceExpiresAtMs: newGraceExpiresAtMs,
    seatingDurationMinutes: durationMinutes,
    locale: effectiveLocale,
    releaseJobId: nextReleaseJobId,
    updatedAtMs: now,
  });

  if (match.email) {
    await ctx.scheduler.runAfter(
      0,
      internal.authActions.sendReservationConfirmationEmail,
      {
        event: "updated",
        locale: effectiveLocale,
        code: match.code,
        name: match.name,
        email: match.email,
        phone: match.phone,
        date: cleanedDate,
        time: canonicalTime,
        guests: args.guests,
        manageToken: match.manageToken,
        assignedTableNumbers: [...allocation.tableNumbers],
        assignedZone: allocation.zone,
        seatingDurationMinutes: durationMinutes,
        occasion,
        specialRequest: specialRequest || undefined,
        originUrl: args.originUrl,
      },
    );
    if (newStartMs !== existingStartMs) {
      await scheduleReservationReminder(ctx, {
        reservationId: match._id,
        startMs: newStartMs,
        previousJobId: match.reminderJobId,
        originUrl: args.originUrl,
        now,
      });
    }
  }

  return {
    ok: true as const,
    code: match.code,
    date: cleanedDate,
    time: canonicalTime,
    guests: args.guests,
    assignedTableNumbers: [...allocation.tableNumbers],
    assignedZone: allocation.zone,
    matchedPreference: allocation.matchedPreference,
    seatingDurationMinutes: durationMinutes,
    graceExpiresAtMs: newGraceExpiresAtMs,
  };
}

type CreateReservationMutationResult = Awaited<
  ReturnType<typeof handleCreateReservation>
>;

// The public `createReservation` action verifies Turnstile before delegating to
// the internal mutation, so it can additionally fail with a bot-check error.
export type CreateReservationResult =
  | CreateReservationMutationResult
  | {
      readonly ok: false;
      readonly errorCode: "bot_check_failed";
      readonly errorEn: string;
      readonly errorAr: string;
    };
