/** LocalStorage reservation booking and lookup engine for offline demo mode. */
import { FLOOR_TABLES } from "@/data/offline/local-fallback-store";
import type {
  CreateReservationInput,
  FloorTableInfo,
  ReservationActionResult,
  ReservationOccasion,
  SeatingPreference,
  SlotSuggestionItem,
  TableReservation,
  TableSessionState,
} from "@/domain/contracts";
import { normalizeEgyptianMobile } from "@/domain/phone";
import {
  allocateTables,
  cairoLocalDateTimeToUtcMs,
  findNearestAvailableSlots,
  formatMinutesTo12Hour,
  formatUtcMsToCairoTimeLabel,
  getSeatingDurationMinutes,
  GRACE_PERIOD_MS,
  intervalsOverlap,
  isRealIsoDate,
  isWithinOperatingSeatingMinutes,
  MAADI_FLOOR_TABLES,
  MAX_ACTIVE_UPCOMING_RESERVATIONS,
  MAX_BOOKING_HORIZON_MS,
  MAX_PARTY_SIZE,
  MIN_LEAD_TIME_MS,
  MIN_PARTY_SIZE,
  parseTimeSlotToMinutes,
  PRE_ARRIVAL_BLOCK_MS,
  SELF_SERVICE_EDIT_CUTOFF_MS,
  type ExistingReservationInterval,
} from "@/domain/reservation-engine";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateLocalReservationCode(
  existing: ReadonlyArray<TableReservation>,
): string {
  const used = new Set(existing.map((r) => r.id.toUpperCase()));
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    let suffix = "";
    for (const byte of bytes) {
      suffix += CODE_ALPHABET[byte & 31]!;
    }
    const candidate = `KR-${suffix}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `KR-${crypto.randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase()}`;
}

function toExistingIntervals(
  reservations: ReadonlyArray<TableReservation>,
  activeSession?: TableSessionState,
  nowMs?: number,
): ReadonlyArray<ExistingReservationInterval> {
  const intervals: Array<ExistingReservationInterval> = reservations.flatMap(
    (b) =>
      b.assignedTableNumbers?.length
        ? [
            {
              id: b.id,
              code: b.id,
              assignedTableNumbers: b.assignedTableNumbers,
              startMs: b.startMs ?? 0,
              endMs: b.endMs ?? 0,
              status: b.status ?? ("confirmed" as const),
            },
          ]
        : [],
  );

  if (activeSession?.isJoined && activeSession.tableNumber && nowMs) {
    intervals.push({
      id: `local-session:${activeSession.tableNumber}`,
      assignedTableNumbers: [activeSession.tableNumber],
      startMs: nowMs,
      endMs: nowMs + 120 * 60 * 1000,
      status: "seated",
    });
  }
  return intervals;
}

export function computeLocalFloorTables(
  reservations: ReadonlyArray<TableReservation>,
  session: TableSessionState,
  nowMs: number,
): ReadonlyArray<FloorTableInfo> {
  const reservedByTable = new Map<
    string,
    { readonly untilLabel: string; readonly status: "confirmed" | "seated" }
  >();
  for (const res of reservations) {
    if (
      (res.status !== "confirmed" && res.status !== "seated") ||
      !res.assignedTableNumbers?.length ||
      res.startMs === undefined
    ) {
      continue;
    }
    const winStart = res.startMs - PRE_ARRIVAL_BLOCK_MS;
    const winEnd =
      res.status === "seated"
        ? (res.endMs ?? res.startMs + 120 * 60 * 1000)
        : (res.graceExpiresAtMs ?? res.startMs + GRACE_PERIOD_MS);
    if (nowMs >= winStart && nowMs <= winEnd) {
      const untilLabel = formatUtcMsToCairoTimeLabel(winEnd, false);
      for (const num of res.assignedTableNumbers) {
        reservedByTable.set(num, { untilLabel, status: res.status });
      }
    }
  }

  return FLOOR_TABLES.map((table) => {
    if (session.isJoined && session.tableNumber === table.number) {
      return {
        ...table,
        occupied: true,
        reserved: false,
        activePin: session.pin,
        activeDiners: session.diners,
      };
    }
    const block = reservedByTable.get(table.number);
    return {
      ...table,
      occupied: false,
      reserved: Boolean(block),
      reservedStatus: block?.status,
      reservedUntilLabel: block?.untilLabel,
    };
  });
}

function generateLocalManageToken(): string {
  return `${crypto.randomUUID().replaceAll("-", "")}${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

export function buildLocalReservation(
  existing: ReadonlyArray<TableReservation>,
  input: CreateReservationInput,
  nowMs: number,
  activeSession?: TableSessionState,
): ReservationActionResult {
  const cleanedName = input.name.trim().slice(0, 80);
  if (cleanedName.length < 2) {
    return {
      ok: false,
      errorCode: "invalid_name",
      errorEn: "Enter your full name.",
      errorAr: "اكتب اسمك الكامل.",
    };
  }
  const cleanedDate = input.date.trim();
  const minutes = parseTimeSlotToMinutes(input.time);
  if (
    !isRealIsoDate(cleanedDate) ||
    minutes === null ||
    !isWithinOperatingSeatingMinutes(minutes)
  ) {
    return {
      ok: false,
      errorCode: "invalid_slot",
      errorEn:
        "Select a valid reservation date and seating time (12:00 PM to 11:30 PM).",
      errorAr: "اختار تاريخ ووقت حجز صحيح بين 12:00 م و 11:30 م.",
    };
  }
  const startMs = cairoLocalDateTimeToUtcMs(cleanedDate, minutes);
  if (
    startMs === null ||
    startMs < nowMs + MIN_LEAD_TIME_MS ||
    startMs > nowMs + MAX_BOOKING_HORIZON_MS
  ) {
    return {
      ok: false,
      errorCode: "out_of_window",
      errorEn:
        "Online bookings require at least 2 hours notice (up to 30 days ahead). Walk-ins are always welcome!",
      errorAr:
        "الحجز الأونلاين يتطلب ساعتين مقدماً على الأقل (وحتى 30 يوماً). يمكنك دائماً الحضور مباشرة بدون حجز!",
    };
  }
  const normalizedPhone = normalizeEgyptianMobile(input.phone.trim());
  if (!normalizedPhone) {
    return {
      ok: false,
      errorCode: "invalid_phone",
      errorEn: "Enter a real Egyptian mobile number (e.g. 010 2345 6789).",
      errorAr: "اكتب رقم موبايل مصري حقيقي (مثال: 010 2345 6789).",
    };
  }
  if (
    !Number.isInteger(input.guests) ||
    input.guests < MIN_PARTY_SIZE ||
    input.guests > MAX_PARTY_SIZE
  ) {
    return {
      ok: false,
      errorCode: "invalid_guests",
      errorEn: "Party size must be between 1 and 20 guests.",
      errorAr: "عدد الأفراد لازم يكون بين 1 و 20 فرد.",
    };
  }
  const rawEmail = input.email?.trim().toLowerCase().slice(0, 120);
  if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    return {
      ok: false,
      errorCode: "invalid_email",
      errorEn: "Enter a valid email address.",
      errorAr: "اكتب بريد إلكتروني صحيح.",
    };
  }
  const cleanedEmail = rawEmail || undefined;

  const durationMinutes = getSeatingDurationMinutes(input.guests);
  const endMs = startMs + durationMinutes * 60 * 1000;
  const graceExpiresAtMs = startMs + GRACE_PERIOD_MS;

  const linkedActive = existing.filter((b) => {
    const status = b.status ?? "confirmed";
    if (status !== "confirmed" && status !== "seated") {
      return false;
    }
    const existingPhone =
      normalizeEgyptianMobile(b.phone.trim()) ?? b.phone.trim();
    const phoneMatch = existingPhone === normalizedPhone;
    const emailMatch = Boolean(
      cleanedEmail && b.email?.trim().toLowerCase() === cleanedEmail,
    );
    return phoneMatch || emailMatch;
  });

  for (const b of linkedActive) {
    const bStart =
      b.startMs ??
      cairoLocalDateTimeToUtcMs(
        b.date,
        parseTimeSlotToMinutes(b.time) ?? 1200,
      ) ??
      0;
    const bEnd =
      b.endMs ?? bStart + getSeatingDurationMinutes(b.guests) * 60 * 1000;
    if (intervalsOverlap(startMs, endMs, bStart, bEnd)) {
      return {
        ok: false,
        errorCode: "overlapping_booking",
        errorEn:
          "An active reservation already overlaps this seating window for these contact details. Use your manage link to reschedule or pick another time.",
        errorAr:
          "يوجد حجز نشط بالفعل في نفس الفترة لبيانات التواصل دي. استخدم رابط إدارة الحجز للتعديل أو اختار وقت تاني.",
      };
    }
  }

  const activeUpcoming = linkedActive.filter(
    (b) => (b.status ?? "confirmed") === "confirmed" && (b.endMs ?? endMs) > nowMs,
  );
  if (activeUpcoming.length >= MAX_ACTIVE_UPCOMING_RESERVATIONS) {
    return {
      ok: false,
      errorCode: "max_active_bookings",
      errorEn:
        "You already have 2 active upcoming reservations. Edit or cancel one before creating another.",
      errorAr:
        "عندك بالفعل حجزين قادمين مؤكدين. عدّل أو ألغِ واحد منهم قبل ما تعمل حجز جديد.",
    };
  }

  const existingIntervals = toExistingIntervals(existing, activeSession, nowMs);
  const allocation = allocateTables({
    tables: MAADI_FLOOR_TABLES,
    existingBookings: existingIntervals,
    guests: input.guests,
    startMs,
    endMs,
    preferredZone: input.seatingZone ?? "any",
  });

  if (!allocation.ok) {
    const suggestions = findNearestAvailableSlots({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: existingIntervals,
      dateIso: cleanedDate,
      requestedMinutes: minutes,
      guests: input.guests,
      preferredZone: input.seatingZone ?? "any",
      nowMs: nowMs + MIN_LEAD_TIME_MS,
    });
    return {
      ok: false,
      errorCode: "slot_unavailable",
      suggestions: suggestions.map((s) => ({
        time: s.time,
        timeAr: s.timeAr,
        offsetMinutes: s.offsetMinutes,
        zone: s.zone,
        matchedPreference: s.matchedPreference,
      })),
      errorEn: "That time slot is full. Pick one of the nearest available times.",
      errorAr: "الميعاد ده اكتمل. اختار أقرب ميعاد متاح.",
    };
  }

  return {
    ok: true,
    matchedPreference: allocation.matchedPreference,
    reservation: {
      id: generateLocalReservationCode(existing),
      name: cleanedName,
      phone: normalizedPhone,
      email: cleanedEmail,
      date: cleanedDate,
      time: formatMinutesTo12Hour(minutes, false),
      guests: input.guests,
      status: "confirmed",
      assignedTableNumbers: allocation.tableNumbers,
      assignedZone: allocation.zone,
      seatingZone: input.seatingZone ?? "any",
      occasion: input.occasion ?? "none",
      specialRequest: input.specialRequest?.trim().slice(0, 240) ?? "",
      startMs,
      endMs,
      graceExpiresAtMs,
      seatingDurationMinutes: durationMinutes,
      manageToken: generateLocalManageToken(),
      createdAtMs: nowMs,
    },
  };
}

export function computeUpdatedLocalReservation(
  existing: ReadonlyArray<TableReservation>,
  input: {
    readonly token: string;
    readonly date: string;
    readonly time: string;
    readonly guests: number;
    readonly seatingZone?: SeatingPreference;
    readonly occasion?: ReservationOccasion;
    readonly specialRequest?: string;
  },
  nowMs: number,
  activeSession?: TableSessionState,
):
  | {
      readonly ok: true;
      readonly updated: TableReservation;
      readonly matchedPreference: boolean;
    }
  | {
      readonly ok: false;
      readonly errorEn: string;
      readonly errorAr: string;
      readonly suggestions?: ReadonlyArray<SlotSuggestionItem>;
    } {
  const match = existing.find((r) => r.manageToken === input.token);
  if (!match || (match.status ?? "confirmed") !== "confirmed") {
    return {
      ok: false,
      errorEn: "Reservation cannot be edited.",
      errorAr: "لا يمكن تعديل هذا الحجز.",
    };
  }
  if ((match.startMs ?? 0) - nowMs < SELF_SERVICE_EDIT_CUTOFF_MS) {
    return {
      ok: false,
      errorEn: "Online edits close 2 hours before seating.",
      errorAr: "التعديل أونلاين بيقفل قبل ميعاد الجلوس بساعتين.",
    };
  }
  const cleanedDate = input.date.trim();
  const minutes = parseTimeSlotToMinutes(input.time);
  if (
    !isRealIsoDate(cleanedDate) ||
    minutes === null ||
    !isWithinOperatingSeatingMinutes(minutes)
  ) {
    return {
      ok: false,
      errorEn:
        "Select a valid date and seating time (12:00 PM to 11:30 PM).",
      errorAr: "اختار تاريخ ووقت صحيح بين 12:00 م و 11:30 م.",
    };
  }
  if (
    !Number.isInteger(input.guests) ||
    input.guests < MIN_PARTY_SIZE ||
    input.guests > MAX_PARTY_SIZE
  ) {
    return {
      ok: false,
      errorEn: "Party size must be between 1 and 20 guests.",
      errorAr: "عدد الأفراد لازم يكون بين 1 و 20 فرد.",
    };
  }
  const startMs = cairoLocalDateTimeToUtcMs(cleanedDate, minutes);
  if (startMs === null || startMs > nowMs + MAX_BOOKING_HORIZON_MS) {
    return {
      ok: false,
      errorEn: "Bookings are open from today up to 30 days ahead.",
      errorAr: "الحجز متاح من النهاردة ولحد 30 يوم مقدما.",
    };
  }
  if (startMs - nowMs < SELF_SERVICE_EDIT_CUTOFF_MS) {
    return {
      ok: false,
      errorEn: "Rescheduled time must be at least 2 hours from now.",
      errorAr: "لازم الميعاد الجديد يكون بعد ساعتين على الأقل من دلوقتي.",
    };
  }

  const durationMinutes = getSeatingDurationMinutes(input.guests);
  const endMs = startMs + durationMinutes * 60 * 1000;
  const existingIntervals = toExistingIntervals(existing, activeSession, nowMs);
  const allocation = allocateTables({
    tables: MAADI_FLOOR_TABLES,
    existingBookings: existingIntervals,
    guests: input.guests,
    startMs,
    endMs,
    preferredZone: input.seatingZone ?? match.seatingZone ?? "any",
    excludeBookingId: match.id,
  });
  if (!allocation.ok) {
    const suggestions = findNearestAvailableSlots({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: existingIntervals,
      dateIso: cleanedDate,
      requestedMinutes: minutes,
      guests: input.guests,
      preferredZone: input.seatingZone ?? match.seatingZone ?? "any",
      nowMs: nowMs + SELF_SERVICE_EDIT_CUTOFF_MS,
      excludeBookingId: match.id,
    });
    return {
      ok: false,
      errorEn: "That slot is full. Pick one of the nearest times below.",
      errorAr: "الميعاد ده اكتمل. اختار أقرب ميعاد متاح من تحت.",
      suggestions: suggestions.map((s) => ({
        time: s.time,
        timeAr: s.timeAr,
        offsetMinutes: s.offsetMinutes,
        zone: s.zone,
        matchedPreference: s.matchedPreference,
      })),
    };
  }
  return {
    ok: true,
    matchedPreference: allocation.matchedPreference,
    updated: {
      ...match,
      date: cleanedDate,
      time: formatMinutesTo12Hour(minutes, false),
      guests: input.guests,
      assignedTableNumbers: allocation.tableNumbers,
      assignedZone: allocation.zone,
      seatingZone: input.seatingZone ?? match.seatingZone,
      occasion: input.occasion ?? match.occasion,
      specialRequest:
        input.specialRequest !== undefined
          ? input.specialRequest.trim().slice(0, 240)
          : match.specialRequest,
      startMs,
      endMs,
      graceExpiresAtMs: startMs + GRACE_PERIOD_MS,
      seatingDurationMinutes: durationMinutes,
    },
  };
}
