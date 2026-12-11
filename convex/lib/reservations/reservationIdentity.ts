/** Anti-abuse reservation identity checks preventing duplicate bookings and repeat no-shows. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { resolveReservationInterval } from "./reservationDb";
import {
  BURST_RATE_LIMIT_MAX_BOOKINGS,
  BURST_RATE_LIMIT_WINDOW_MS,
  formatMinutesTo12Hour,
  intervalsOverlap,
  MAX_ACTIVE_UPCOMING_RESERVATIONS,
  NO_SHOW_FLAG_THRESHOLD,
  NO_SHOW_FLAG_WINDOW_MS,
  NO_SHOW_PAUSE_MS,
  NO_SHOW_PAUSE_THRESHOLD,
  NO_SHOW_PAUSE_WINDOW_MS,
} from "./reservationEngine";
import { normalizeEgyptianMobile } from "../security/validation";

/** Same inbox for matching: lower case, without a "+tag" alias (name+2@gmail.com is name@gmail.com). */
export function emailIdentityKey(email: string | undefined): string | undefined {
  const cleaned = email?.trim().toLowerCase();
  if (!cleaned) {
    return undefined;
  }
  const at = cleaned.lastIndexOf("@");
  const plus = cleaned.indexOf("+");
  return plus > 0 && plus < at ? `${cleaned.slice(0, plus)}${cleaned.slice(at)}` : cleaned;
}

export async function collectLinkedIdentityBookings(
  ctx: QueryCtx,
  keys: {
    readonly normalizedPhone: string;
    readonly cleanedEmail?: string;
    readonly memberId?: Id<"members">;
  },
): Promise<ReadonlyArray<Doc<"reservations">>> {
  const seen = new Map<Id<"reservations">, Doc<"reservations">>();
  const addRows = (rows: ReadonlyArray<Doc<"reservations">>) => {
    for (const row of rows) {
      seen.set(row._id, row);
    }
  };

  const initialQueries: Array<Promise<Array<Doc<"reservations">>>> = [
    ctx.db
      .query("reservations")
      .withIndex("by_phone", (q) => q.eq("phone", keys.normalizedPhone))
      .order("desc")
      .take(40),
  ];
  if (keys.cleanedEmail) {
    initialQueries.push(
      ctx.db
        .query("reservations")
        .withIndex("by_email", (q) => q.eq("email", keys.cleanedEmail!))
        .order("desc")
        .take(40),
    );
  }
  const baseEmail = emailIdentityKey(keys.cleanedEmail);
  if (baseEmail && baseEmail !== keys.cleanedEmail) {
    initialQueries.push(
      ctx.db
        .query("reservations")
        .withIndex("by_email", (q) => q.eq("email", baseEmail))
        .order("desc")
        .take(40),
    );
  }
  if (keys.memberId) {
    initialQueries.push(
      ctx.db
        .query("reservations")
        .withIndex("by_member", (q) => q.eq("memberId", keys.memberId!))
        .order("desc")
        .take(40),
    );
  }

  for (const rows of await Promise.all(initialQueries)) {
    addRows(rows);
  }

  const extraPhones = new Set<string>();
  const extraEmails = new Set<string>();
  const extraMembers = new Set<Id<"members">>();
  for (const row of seen.values()) {
    if (row.status !== "confirmed" && row.status !== "seated") {
      continue;
    }
    const normRowPhone = normalizeEgyptianMobile(row.phone) ?? row.phone;
    if (normRowPhone !== keys.normalizedPhone && extraPhones.size < 3) {
      extraPhones.add(normRowPhone);
    }
    const rowEmail = row.email?.trim().toLowerCase();
    if (rowEmail && rowEmail !== keys.cleanedEmail && extraEmails.size < 3) {
      extraEmails.add(rowEmail);
    }
    if (
      row.memberId &&
      row.memberId !== keys.memberId &&
      extraMembers.size < 2
    ) {
      extraMembers.add(row.memberId);
    }
  }

  const hopQueries: Array<Promise<Array<Doc<"reservations">>>> = [];
  for (const phone of extraPhones) {
    hopQueries.push(
      ctx.db
        .query("reservations")
        .withIndex("by_phone", (q) => q.eq("phone", phone))
        .order("desc")
        .take(25),
    );
  }
  for (const email of extraEmails) {
    hopQueries.push(
      ctx.db
        .query("reservations")
        .withIndex("by_email", (q) => q.eq("email", email))
        .order("desc")
        .take(25),
    );
  }
  for (const memberId of extraMembers) {
    hopQueries.push(
      ctx.db
        .query("reservations")
        .withIndex("by_member", (q) => q.eq("memberId", memberId))
        .order("desc")
        .take(25),
    );
  }
  if (hopQueries.length > 0) {
    for (const rows of await Promise.all(hopQueries)) {
      addRows(rows);
    }
  }
  return [...seen.values()];
}

export type IdentityGuardResult =
  | {
      readonly ok: true;
      readonly identityMismatchFlag: boolean;
      readonly mismatchedLinkedIds: ReadonlyArray<Id<"reservations">>;
      readonly priorNoShowCount: number;
      readonly repeatedNoShowFlag: boolean;
    }
  | {
      readonly ok: false;
      readonly errorCode:
        | "rate_limited"
        | "overlapping_booking"
        | "max_active_bookings"
        | "booking_paused";
      readonly existingCode?: string;
      /** booking_paused: when online booking opens again for these contact details. */
      readonly pausedUntilMs?: number;
      readonly errorEn: string;
      readonly errorAr: string;
    };

export function evaluateIdentityAbuseAndMismatch(params: {
  readonly linkedBookings: ReadonlyArray<Doc<"reservations">>;
  readonly normalizedPhone: string;
  readonly cleanedEmail?: string;
  readonly memberId?: Id<"members">;
  readonly memberNoShowCount?: number;
  readonly cleanedDate: string;
  readonly parsedMinutes: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly now: number;
  readonly excludeId?: Id<"reservations">;
  readonly checkBurstAndCap: boolean;
}): IdentityGuardResult {
  const {
    linkedBookings,
    normalizedPhone,
    cleanedEmail,
    memberId,
    memberNoShowCount,
    cleanedDate,
    parsedMinutes,
    startMs,
    endMs,
    now,
    excludeId,
    checkBurstAndCap,
  } = params;

  if (checkBurstAndCap) {
    const recentBurstCount = linkedBookings.filter(
      (b) => now - b.createdAtMs < BURST_RATE_LIMIT_WINDOW_MS,
    ).length;
    if (recentBurstCount >= BURST_RATE_LIMIT_MAX_BOOKINGS) {
      return {
        ok: false,
        errorCode: "rate_limited",
        errorEn:
          "Too many booking attempts in a short time. Please wait a few minutes before booking again.",
        errorAr:
          "عملت محاولات حجز كتير في وقت قصير. استنى كام دقيقة وجرب تاني.",
      };
    }
  }

  if (checkBurstAndCap) {
    // Only bookings that share this phone, inbox or account count, never ones reached
    // through a second hop, so a stranger's missed bookings can't pause this guest.
    const callerEmailKey = emailIdentityKey(cleanedEmail);
    const directBookings = linkedBookings.filter(
      (b) =>
        (normalizeEgyptianMobile(b.phone) ?? b.phone) === normalizedPhone ||
        (callerEmailKey !== undefined && emailIdentityKey(b.email) === callerEmailKey) ||
        (memberId !== undefined && b.memberId === memberId),
    );
    const pausedUntilMs = noShowPauseUntilMs(directBookings, now);
    if (pausedUntilMs !== null) {
      const untilOptions = { timeZone: "Africa/Cairo", day: "numeric", month: "short" } as const;
      const untilLabel = new Date(pausedUntilMs).toLocaleDateString("en-GB", untilOptions);
      const untilLabelAr = new Date(pausedUntilMs).toLocaleDateString("ar-EG-u-nu-latn", untilOptions);
      return {
        ok: false,
        errorCode: "booking_paused",
        pausedUntilMs,
        errorEn: `Online booking is paused for these details until ${untilLabel} after two missed bookings. Please call us to book.`,
        errorAr: `الحجز أونلاين متوقف لبيانات التواصل دي لحد ${untilLabelAr} بسبب حجزين اتفوّتوا. من فضلك كلمنا تليفونيًا للحجز.`,
      };
    }
  }

  const canonicalTime = formatMinutesTo12Hour(parsedMinutes, false);
  const canonicalTimeAr = formatMinutesTo12Hour(parsedMinutes, true);
  const activeUpcoming: Array<Doc<"reservations">> = [];
  let historicalNoShows = 0;

  for (const booking of linkedBookings) {
    if (booking._id === excludeId) {
      continue;
    }
    if (
      booking.status === "no_show" &&
      !booking.noShowExcused &&
      now - (booking.updatedAtMs ?? booking.createdAtMs) <= NO_SHOW_FLAG_WINDOW_MS
    ) {
      historicalNoShows += 1;
      continue;
    }
    if (booking.status !== "confirmed" && booking.status !== "seated") {
      continue;
    }
    const interval = resolveReservationInterval(booking);
    if (!interval) {
      continue;
    }
    if (intervalsOverlap(startMs, endMs, interval.startMs, interval.endMs)) {
      const callerOwnsExisting = Boolean(
        memberId && booking.memberId && booking.memberId === memberId,
      );
      if (callerOwnsExisting) {
        return {
          ok: false,
          errorCode: "overlapping_booking",
          existingCode: booking.code,
          errorEn: `You already have an active reservation (#${booking.code}) overlapping ${cleanedDate} at ${canonicalTime}.`,
          errorAr: `عندك حجز نشط فعلا (#${booking.code}) بيتعارض مع يوم ${cleanedDate} الساعة ${canonicalTimeAr}.`,
        };
      }
      return {
        ok: false,
        errorCode: "overlapping_booking",
        errorEn:
          "An active reservation already overlaps this seating window for these contact details. Use your manage link to reschedule or pick another time.",
        errorAr:
          "يوجد حجز نشط بالفعل في نفس الفترة لبيانات التواصل دي. استخدم رابط إدارة الحجز للتعديل أو اختار وقت تاني.",
      };
    }
    if (booking.status === "confirmed" && interval.endMs > now) {
      activeUpcoming.push(booking);
    }
  }

  if (
    checkBurstAndCap &&
    activeUpcoming.length >= MAX_ACTIVE_UPCOMING_RESERVATIONS
  ) {
    return {
      ok: false,
      errorCode: "max_active_bookings",
      errorEn:
        "You already have 2 active upcoming reservations. Edit or cancel an existing booking before creating another.",
      errorAr:
        "عندك بالفعل حجزين قادمين مؤكدين. عدّل أو ألغِ واحد منهم قبل ما تعمل حجز جديد.",
    };
  }

  let hasIdentityMismatch = false;
  const mismatchedOwnedIds: Array<Id<"reservations">> = [];
  for (const booking of activeUpcoming) {
    const bPhone = normalizeEgyptianMobile(booking.phone) ?? booking.phone;
    const bEmail = booking.email?.trim().toLowerCase();
    const samePhoneDiffEmail =
      bPhone === normalizedPhone &&
      Boolean(cleanedEmail && bEmail && bEmail !== cleanedEmail);
    const sameEmailDiffPhone =
      Boolean(cleanedEmail && bEmail && bEmail === cleanedEmail) &&
      bPhone !== normalizedPhone;
    const sameMemberDiffContact =
      Boolean(memberId && booking.memberId === memberId) &&
      (bPhone !== normalizedPhone ||
        Boolean(cleanedEmail && bEmail && bEmail !== cleanedEmail));
    if (samePhoneDiffEmail || sameEmailDiffPhone || sameMemberDiffContact) {
      hasIdentityMismatch = true;
      if (memberId && booking.memberId === memberId) {
        mismatchedOwnedIds.push(booking._id);
      }
    }
  }

  const priorNoShowCount = Math.max(historicalNoShows, memberNoShowCount ?? 0);

  return {
    ok: true,
    identityMismatchFlag: hasIdentityMismatch,
    mismatchedLinkedIds: mismatchedOwnedIds,
    priorNoShowCount,
    repeatedNoShowFlag: priorNoShowCount >= NO_SHOW_FLAG_THRESHOLD,
  };
}

/**
 * Two struck no-shows (not excused) within 90 days pause online booking for 30 days
 * after the latest one. Null when booking is open.
 */
export function noShowPauseUntilMs(
  linkedBookings: ReadonlyArray<
    Pick<Doc<"reservations">, "status" | "noShowExcused" | "startMs" | "createdAtMs">
  >,
  now: number,
): number | null {
  const missedAt = linkedBookings
    .flatMap((b) => {
      const atMs = b.startMs ?? b.createdAtMs;
      const counts =
        b.status === "no_show" && !b.noShowExcused && now - atMs <= NO_SHOW_PAUSE_WINDOW_MS;
      return counts ? [atMs] : [];
    })
    .toSorted((a, b) => b - a);
  if (missedAt.length < NO_SHOW_PAUSE_THRESHOLD) {
    return null;
  }
  const pausedUntilMs = missedAt[0]! + NO_SHOW_PAUSE_MS;
  return now < pausedUntilMs ? pausedUntilMs : null;
}
