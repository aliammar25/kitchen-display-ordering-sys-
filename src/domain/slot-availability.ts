/** Client-side filter for which reservation times are still bookable on a chosen Cairo date. */
import {
  cairoLocalDateTimeToUtcMs,
  MIN_LEAD_TIME_MS,
  OPERATING_TIME_SLOTS,
  type OperatingTimeSlot,
} from "@/domain/reservation-time";

export interface ReservationTimeAvailability {
  readonly availableTimeSlots: ReadonlyArray<OperatingTimeSlot>;
  readonly todayHasBookableSlots: boolean;
}

export function getReservationTimeAvailability(
  todayIso: string,
  selectedDateIso: string,
  nowMs: number,
): ReservationTimeAvailability {
  const todaySlots = OPERATING_TIME_SLOTS.filter((slot) => {
    const slotMs = cairoLocalDateTimeToUtcMs(todayIso, slot.minutes);
    return slotMs !== null && slotMs >= nowMs + MIN_LEAD_TIME_MS;
  });

  return {
    availableTimeSlots:
      selectedDateIso === todayIso ? todaySlots : OPERATING_TIME_SLOTS,
    todayHasBookableSlots: todaySlots.length > 0,
  };
}
