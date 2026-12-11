/** Pure reservation state constants, transition checks, and staff table re-anchor rules. */
import {
  BOOKING_GAP_MS,
  getSeatingDurationMinutes,
  GRACE_PERIOD_MS,
  MAADI_FLOOR_TABLE_MAP,
  type ReservationStatus,
  type TableZone,
} from "./reservationTime";

export interface ReservationTransitionCheckInput {
  readonly from: ReservationStatus;
  readonly to: ReservationStatus;
  readonly graceExpiresAtMs?: number;
  readonly now: number;
  readonly actor?: "guest" | "staff";
}

export type ReservationTransitionResult =
  | { readonly ok: true; readonly needsReleaseJob: boolean }
  | {
      readonly ok: false;
      readonly errorCode: "invalid_transition" | "grace_expired";
      readonly errorEn: string;
      readonly errorAr: string;
    };

export interface StaffSeatReanchorInput {
  readonly targetTableNumber: string;
  readonly guests: number;
  readonly assignedTableNumbers?: ReadonlyArray<string>;
  readonly seatingDurationMinutes?: number;
  readonly now: number;
  readonly nextBookingStartMs: number | null;
  readonly nextBookingStartLabelEn?: string;
  readonly nextBookingStartLabelAr?: string;
  readonly heldByOtherBooking?: boolean;
}

export type StaffSeatReanchorResult =
  | {
      readonly ok: true;
      readonly tableNumber: string;
      readonly zone: TableZone;
      readonly moved: boolean;
    }
  | {
      readonly ok: false;
      readonly errorCode: "invalid_table" | "table_too_small" | "booking_conflict";
      readonly errorEn: string;
      readonly errorAr: string;
    };

const ALLOWED_TRANSITIONS: Readonly<
  Record<ReservationStatus, ReadonlyArray<ReservationStatus>>
> = {
  confirmed: ["seated", "cancelled", "no_show"],
  seated: ["completed"],
  no_show: ["confirmed"],
  cancelled: [],
  completed: [],
};

/**
 * Enforces explicit, auditable reservation lifecycle transitions (H7):
 * - confirmed -> seated | cancelled | no_show (grace gate applies to guests; staff may seat/cancel after grace)
 * - seated    -> completed (cannot cancel mid-meal; close via table/complete)
 * - no_show   -> confirmed (within grace only) | seated (staff only, even after grace)
 * - cancelled -> terminal
 * - completed -> terminal
 */
export function validateReservationTransition(
  input: ReservationTransitionCheckInput,
): ReservationTransitionResult {
  const { from, to, graceExpiresAtMs, now } = input;
  const isStaff = input.actor === "staff";
  if (from === to) {
    return { ok: true, needsReleaseJob: false };
  }

  const allowed = ALLOWED_TRANSITIONS[from];
  const staffLateSeat = isStaff && from === "no_show" && to === "seated";
  if (!allowed.includes(to) && !staffLateSeat) {
    if (from === "seated" && to === "cancelled") {
      return {
        ok: false,
        errorCode: "invalid_transition",
        errorEn:
          "Seated parties cannot be cancelled mid-meal. Complete the reservation or close their table instead.",
        errorAr:
          "لا يمكن إلغاء حجز تم تسكينه بالفعل أثناء الجلوس. قم بإنهاء الحجز أو إغلاق الترابيزة بدلاً من ذلك.",
      };
    }
    return {
      ok: false,
      errorCode: "invalid_transition",
      errorEn: `Cannot transition reservation from "${from}" to "${to}".`,
      errorAr: "لا يمكن تغيير حالة الحجز إلى هذه الحالة من وضعه الحالي.",
    };
  }

  // Guests cannot self-seat or cancel after the 20-minute hold; staff can handle late walk-ins and phone cancels.
  if (
    !isStaff &&
    from === "confirmed" &&
    (to === "seated" || to === "cancelled") &&
    graceExpiresAtMs !== undefined &&
    graceExpiresAtMs <= now
  ) {
    return {
      ok: false,
      errorCode: "grace_expired",
      errorEn:
        to === "seated"
          ? "Cannot seat a reservation after its 20-minute hold window has expired."
          : "Cannot cancel a reservation after its 20-minute hold window has expired.",
      errorAr:
        to === "seated"
          ? "لا يمكن تسكين حجز بعد انتهاء مهلة الـ 20 دقيقة."
          : "لا يمكن إلغاء حجز بعد انتهاء مهلة الـ 20 دقيقة.",
    };
  }

  if (
    from === "confirmed" &&
    to === "no_show" &&
    graceExpiresAtMs !== undefined &&
    graceExpiresAtMs - GRACE_PERIOD_MS > now
  ) {
    // Before the booked time the guest is not late; a guest who called off is a cancel.
    return {
      ok: false,
      errorCode: "invalid_transition",
      errorEn: "This booking hasn't started yet. If the guest called to cancel, cancel it instead.",
      errorAr: "الحجز ده لسه وقته ماجاش. لو الضيف كلّمك عشان يلغي، الغيه بدل كده.",
    };
  }

  if (from === "no_show" && to === "confirmed") {
    if (graceExpiresAtMs !== undefined && graceExpiresAtMs <= now) {
      return {
        ok: false,
        errorCode: "grace_expired",
        errorEn:
          "Cannot reinstate a no-show reservation after its 20-minute grace window has expired.",
        errorAr:
          "لا يمكن إعادة تأكيد حجز لم يحضر بعد انتهاء مهلة الـ 20 دقيقة.",
      };
    }
    return { ok: true, needsReleaseJob: true };
  }

  return { ok: true, needsReleaseJob: false };
}

/**
 * Checks whether staff may seat a booking on an alternate table: it must exist, seat the whole
 * party, not be held right now by another booking, and leave room before the table's next booking.
 */
export function validateStaffSeatReanchor(
  input: StaffSeatReanchorInput,
): StaffSeatReanchorResult {
  const target = input.targetTableNumber.trim();
  const table = MAADI_FLOOR_TABLE_MAP.get(target);
  if (!table) {
    return {
      ok: false,
      errorCode: "invalid_table",
      errorEn: `Table T${target} does not exist.`,
      errorAr: `ترابيزة T${target} مش موجودة.`,
    };
  }
  const assigned = input.assignedTableNumbers ?? [];
  if (table.seats < input.guests) {
    return {
      ok: false,
      errorCode: "table_too_small",
      errorEn: `Table T${target} only seats ${table.seats}, not enough for ${input.guests} guests.`,
      errorAr: `ترابيزة T${target} بتكفي ${table.seats} أفراد بس، ومش هتكفي ${input.guests} أفراد.`,
    };
  }
  if (assigned.length === 1 && assigned[0] === target) {
    return { ok: true, tableNumber: target, zone: table.zone, moved: false };
  }
  if (input.heldByOtherBooking) {
    return {
      ok: false,
      errorCode: "booking_conflict",
      errorEn: `Table T${target} is already held by another booking.`,
      errorAr: `ترابيزة T${target} محجوزة لحجز تاني دلوقتي.`,
    };
  }
  const stayMs =
    (input.seatingDurationMinutes ?? getSeatingDurationMinutes(input.guests)) * 60 * 1000;
  if (
    input.nextBookingStartMs !== null &&
    input.nextBookingStartMs < input.now + stayMs + BOOKING_GAP_MS
  ) {
    const timeEn = input.nextBookingStartLabelEn ? ` at ${input.nextBookingStartLabelEn}` : "";
    const timeAr = input.nextBookingStartLabelAr ? ` الساعة ${input.nextBookingStartLabelAr}` : "";
    return {
      ok: false,
      errorCode: "booking_conflict",
      errorEn: `Table T${target} has another booking${timeEn}, so this party wouldn't finish in time.`,
      errorAr: `ترابيزة T${target} عليها حجز تاني${timeAr}، والضيوف مش هيلحقوا يخلصوا قبله.`,
    };
  }
  return { ok: true, tableNumber: target, zone: table.zone, moved: true };
}
