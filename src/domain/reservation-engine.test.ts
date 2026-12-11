/** Tests for Reservation engine. */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { generateReservationCode } from "../../convex/lib/security/crypto";
import { buildReservationTicketEmail } from "../../convex/lib/reservations/reservationEmail";
import {
  allocateTables as convexAllocateTables,
  cairoLocalDateTimeToUtcMs as convexCairoLocalDateTimeToUtcMs,
  findNearestAvailableSlots as convexFindNearestAvailableSlots,
  formatMinutesTo12Hour as convexFormatMinutesTo12Hour,
  formatUtcMsToCairoTimeLabel as convexFormatUtcMsToCairoTimeLabel,
  isRealIsoDate as convexIsRealIsoDate,
  isWithinOperatingSeatingMinutes as convexIsWithinOperatingSeatingMinutes,
  MAADI_FLOOR_TABLES as CONVEX_MAADI_FLOOR_TABLES,
  MAX_BOOKING_HORIZON_MS as CONVEX_MAX_BOOKING_HORIZON_MS,
  parseTimeSlotToMinutes as convexParseTimeSlotToMinutes,
} from "../../convex/lib/reservations/reservationEngine";
import { validateReservationTransition } from "../../convex/lib/reservations/reservationState";
import {
  buildLocalReservation,
  computeUpdatedLocalReservation,
} from "@/data/offline/local-reservations";
import {
  allocateTables,
  cairoLocalDateTimeToUtcMs,
  findNearestAvailableSlots,
  formatMinutesTo12Hour,
  formatUtcMsToCairoTimeLabel,
  getSeatingDurationMinutes,
  GRACE_PERIOD_MINUTES,
  intervalsOverlap,
  isContiguousSameZone,
  isRealIsoDate,
  isWithinOperatingSeatingMinutes,
  MAADI_FLOOR_TABLES,
  MAX_BOOKING_HORIZON_DAYS,
  MAX_BOOKING_HORIZON_MS,
  parseTimeSlotToMinutes,
  type ExistingReservationInterval,
  type SeatingPreference,
} from "@/domain/reservation-engine";

describe("Maadi Spatial Floor Plan Graph Invariants", () => {
  it("contains 12 unique tables with strictly symmetric same-zone adjacency and zero self-loops", () => {
    expect(MAADI_FLOOR_TABLES).toHaveLength(12);
    const byNum = new Map(MAADI_FLOOR_TABLES.map((t) => [t.number, t]));
    expect(byNum.size).toBe(12);

    for (const table of MAADI_FLOOR_TABLES) {
      expect(table.adjacentTo).not.toContain(table.number);
      for (const adjNum of table.adjacentTo) {
        const neighbor = byNum.get(adjNum);
        expect(neighbor).toBeDefined();
        expect(neighbor!.zone).toBe(table.zone);
        expect(neighbor!.adjacentTo).toContain(table.number);
      }
    }
  });

  it("stays in exact parity with convex/lib/reservationEngine.ts", () => {
    expect(CONVEX_MAADI_FLOOR_TABLES).toEqual(MAADI_FLOOR_TABLES);
  });
});

describe("Seating Duration, Operating Hours & Cairo Timezone", () => {
  it("applies 90 min for 1-4 guests and 120 min for 5-20 guests with 20 min grace", () => {
    expect(GRACE_PERIOD_MINUTES).toBe(20);
    for (let g = 1; g <= 4; g += 1) {
      expect(getSeatingDurationMinutes(g)).toBe(90);
    }
    for (let g = 5; g <= 20; g += 1) {
      expect(getSeatingDurationMinutes(g)).toBe(120);
    }
  });

  it("parses and formats 12h and 24h slot times accurately", () => {
    expect(parseTimeSlotToMinutes("12:00 PM")).toBe(720);
    expect(parseTimeSlotToMinutes("8:00 PM")).toBe(1200);
    expect(parseTimeSlotToMinutes("23:30")).toBe(1410);
    expect(parseTimeSlotToMinutes("13:99")).toBeNull();
    expect(formatMinutesTo12Hour(720, false)).toBe("12:00 PM");
    expect(formatMinutesTo12Hour(1200, true)).toBe("8:00 م");
    expect(isWithinOperatingSeatingMinutes(720)).toBe(true);
    expect(isWithinOperatingSeatingMinutes(1410)).toBe(true);
    expect(isWithinOperatingSeatingMinutes(690)).toBe(false);
    expect(isWithinOperatingSeatingMinutes(1440)).toBe(false);
  });

  it("converts Cairo local dates across winter (UTC+2) and summer DST (UTC+3)", () => {
    const winterMs = cairoLocalDateTimeToUtcMs("2026-11-27", 20 * 60)!;
    expect(winterMs).toBe(Date.UTC(2026, 10, 27, 18, 0));
    expect(formatUtcMsToCairoTimeLabel(winterMs, false)).toBe("8:00 PM");

    const summerMs = cairoLocalDateTimeToUtcMs("2026-07-15", 20 * 60)!;
    expect(summerMs).toBe(Date.UTC(2026, 6, 15, 17, 0));
    expect(formatUtcMsToCairoTimeLabel(summerMs, false)).toBe("8:00 PM");
  });

  it("uses half-open interval overlap so back-to-back seatings do not conflict", () => {
    const start1 = cairoLocalDateTimeToUtcMs("2026-11-28", 18 * 60)!;
    const end1 = start1 + 90 * 60 * 1000;
    const start2 = end1;
    const end2 = start2 + 90 * 60 * 1000;
    expect(intervalsOverlap(start1, end1, start2, end2)).toBe(false);
    expect(intervalsOverlap(start1, end1, end1 - 1, end2)).toBe(true);
  });
});

describe("Spatial Table Allocation Algorithm", () => {
  const slotStart = cairoLocalDateTimeToUtcMs("2026-11-28", 20 * 60)!;
  const slotEnd90 = slotStart + 90 * 60 * 1000;
  const slotEnd120 = slotStart + 120 * 60 * 1000;

  it("seats every party size from 1 to 20 on contiguous same-zone tables", () => {
    for (let guests = 1; guests <= 20; guests += 1) {
      const endMs = slotStart + getSeatingDurationMinutes(guests) * 60 * 1000;
      const result = allocateTables({
        tables: MAADI_FLOOR_TABLES,
        existingBookings: [],
        guests,
        startMs: slotStart,
        endMs,
      });
      expect(result.ok).toBe(true);
      const assigned = result.ok ? result : null;
      expect(assigned?.totalSeats ?? 0).toBeGreaterThanOrEqual(guests);
      expect(
        isContiguousSameZone(assigned?.tableNumbers ?? [], MAADI_FLOOR_TABLES),
      ).toBe(true);
      expect(
        convexAllocateTables({
          tables: CONVEX_MAADI_FLOOR_TABLES,
          existingBookings: [],
          guests,
          startMs: slotStart,
          endMs,
        }),
      ).toEqual(result);
    }
  });

  it("picks smallest fitting single table first and respects preferred zone", () => {
    const resPatio2 = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: [],
      guests: 2,
      startMs: slotStart,
      endMs: slotEnd90,
      preferredZone: "patio",
    });
    expect(resPatio2).toMatchObject({
      ok: true,
      tableNumbers: ["1"],
      zone: "patio",
      wastedSeats: 0,
      matchedPreference: true,
      combined: false,
    });

    const resIndoor8 = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: [],
      guests: 8,
      startMs: slotStart,
      endMs: slotEnd120,
      preferredZone: "indoor",
    });
    expect(resIndoor8).toMatchObject({
      ok: true,
      tableNumbers: ["8"],
      zone: "indoor",
      wastedSeats: 0,
      matchedPreference: true,
      combined: false,
    });
  });

  it("combines contiguous same-zone tables for 12, 14, and 20 guests minimizing waste & table count", () => {
    const res12 = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: [],
      guests: 12,
      startMs: slotStart,
      endMs: slotEnd120,
    });
    expect(res12).toMatchObject({
      ok: true,
      tableNumbers: ["6", "7"],
      zone: "indoor",
      totalSeats: 12,
      wastedSeats: 0,
      combined: true,
    });

    const res14 = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: [],
      guests: 14,
      startMs: slotStart,
      endMs: slotEnd120,
    });
    expect(res14).toMatchObject({
      ok: true,
      tableNumbers: ["7", "8"],
      zone: "indoor",
      totalSeats: 14,
      wastedSeats: 0,
      combined: true,
    });

    const res20 = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: [],
      guests: 20,
      startMs: slotStart,
      endMs: slotEnd120,
    });
    expect(res20).toMatchObject({
      ok: true,
      tableNumbers: ["11", "12"],
      zone: "private",
      totalSeats: 20,
      wastedSeats: 0,
      combined: true,
    });
  });

  it("NEVER combines disconnected tables when a middle bridge table is booked", () => {
    const bookings: Array<ExistingReservationInterval> = [
      {
        id: "b1",
        assignedTableNumbers: ["6", "7"],
        startMs: slotStart,
        endMs: slotEnd120,
        status: "confirmed",
      },
      {
        id: "b2",
        assignedTableNumbers: ["11", "12"],
        startMs: slotStart,
        endMs: slotEnd120,
        status: "confirmed",
      },
      {
        id: "b3",
        assignedTableNumbers: ["2", "3"],
        startMs: slotStart,
        endMs: slotEnd120,
        status: "confirmed",
      },
    ];

    const res10 = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: bookings,
      guests: 10,
      startMs: slotStart,
      endMs: slotEnd120,
    });
    expect(res10).toEqual({ ok: false, reason: "no_capacity" });

    const cancelledBookings: Array<ExistingReservationInterval> = bookings.map(
      (b) => ({ ...b, status: "no_show" as const }),
    );
    const res10Freed = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: cancelledBookings,
      guests: 10,
      startMs: slotStart,
      endMs: slotEnd120,
    });
    expect(res10Freed.ok).toBe(true);
  });

  it("excludes the booking being edited so self-reallocation keeps its own tables", () => {
    const existing: Array<ExistingReservationInterval> = [
      {
        id: "res-self",
        code: "RES-1111",
        assignedTableNumbers: ["11", "12"],
        startMs: slotStart,
        endMs: slotEnd120,
        status: "confirmed",
      },
      {
        id: "res-other",
        code: "RES-2222",
        assignedTableNumbers: ["6", "7", "8"],
        startMs: slotStart,
        endMs: slotEnd120,
        status: "confirmed",
      },
    ];
    expect(
      allocateTables({
        tables: MAADI_FLOOR_TABLES,
        existingBookings: existing,
        guests: 20,
        startMs: slotStart,
        endMs: slotEnd120,
      }).ok,
    ).toBe(false);

    const edited = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: existing,
      guests: 18,
      startMs: slotStart,
      endMs: slotEnd120,
      excludeBookingId: "res-self",
    });
    expect(edited).toMatchObject({
      ok: true,
      tableNumbers: ["11", "12"],
      zone: "private",
    });
  });

  it("suggests nearest available slots (±30, ±60, ±90 min) within operating hours", () => {
    const dateIso = "2026-11-28";
    const nowMs = cairoLocalDateTimeToUtcMs("2026-11-27", 12 * 60)!;
    const blockStart = cairoLocalDateTimeToUtcMs(dateIso, 19 * 60)!;
    const blockEnd = blockStart + 120 * 60 * 1000;
    const fullHouse: Array<ExistingReservationInterval> = [
      {
        id: "block-all",
        assignedTableNumbers: MAADI_FLOOR_TABLES.map((t) => t.number),
        startMs: blockStart,
        endMs: blockEnd,
        status: "confirmed",
      },
    ];

    const suggestions = findNearestAvailableSlots({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: fullHouse,
      dateIso,
      requestedMinutes: 20 * 60,
      guests: 4,
      preferredZone: "indoor",
      nowMs,
    });
    expect(suggestions.map((s) => s.time)).toEqual(["9:30 PM"]);
    expect(
      convexFindNearestAvailableSlots({
        tables: CONVEX_MAADI_FLOOR_TABLES,
        existingBookings: fullHouse,
        dateIso,
        requestedMinutes: 20 * 60,
        guests: 4,
        preferredZone: "indoor",
        nowMs,
      }),
    ).toEqual(suggestions);
  });

  it("never suggests slots outside 12:00 PM – 11:30 PM operating hours", () => {
    const dateIso = "2026-11-28";
    const nowMs = cairoLocalDateTimeToUtcMs("2026-11-27", 12 * 60)!;
    const suggestionsLate = findNearestAvailableSlots({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: [],
      dateIso,
      requestedMinutes: 23 * 60 + 30,
      guests: 2,
      nowMs,
    });
    for (const slot of suggestionsLate) {
      expect(slot.minutes).toBeGreaterThanOrEqual(12 * 60);
      expect(slot.minutes).toBeLessThanOrEqual(23 * 60 + 30);
    }
  });

  it("property test: any random subset of busy tables NEVER yields disconnected, cross-zone, or under-capacity allocations", () => {
    const zones: ReadonlyArray<SeatingPreference> = [
      "any",
      "indoor",
      "patio",
      "chef-counter",
      "private",
    ];
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.subarray(MAADI_FLOOR_TABLES.map((t) => t.number)),
        fc.constantFrom(...zones),
        (guests, busyTableNumbers, preferredZone) => {
          const endMs = slotStart + getSeatingDurationMinutes(guests) * 60 * 1000;
          const busySet = new Set(busyTableNumbers);
          const bookings: Array<ExistingReservationInterval> =
            busyTableNumbers.length > 0
              ? [
                  {
                    id: "busy",
                    assignedTableNumbers: busyTableNumbers,
                    startMs: slotStart,
                    endMs,
                    status: "confirmed",
                  },
                ]
              : [];

          const res = allocateTables({
            tables: MAADI_FLOOR_TABLES,
            existingBookings: bookings,
            guests,
            startMs: slotStart,
            endMs,
            preferredZone,
          });

          if (!res.ok) {
            return true;
          }
          return (
            res.totalSeats >= guests &&
            res.wastedSeats === res.totalSeats - guests &&
            isContiguousSameZone(res.tableNumbers, MAADI_FLOOR_TABLES) &&
            res.tableNumbers.every((num) => !busySet.has(num))
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("Time-Helper Parity Across Egypt DST & Copy Horizons (M4, L3)", () => {
  it("matches convex/lib/reservationTime across DST spring-forward, fall-back, winter & summer", () => {
    expect(MAX_BOOKING_HORIZON_DAYS).toBe(30);
    expect(MAX_BOOKING_HORIZON_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(CONVEX_MAX_BOOKING_HORIZON_MS).toBe(MAX_BOOKING_HORIZON_MS);

    const testDates: ReadonlyArray<string> = [
      "2026-01-15",
      "2026-04-23",
      "2026-04-24",
      "2026-04-25",
      "2026-07-15",
      "2026-10-29",
      "2026-10-30",
      "2026-11-28",
    ];
    const testMinutes: ReadonlyArray<number> = [720, 930, 1200, 1380, 1410];

    for (const iso of testDates) {
      expect(convexIsRealIsoDate(iso)).toBe(isRealIsoDate(iso));
      for (const mins of testMinutes) {
        const clientUtc = cairoLocalDateTimeToUtcMs(iso, mins);
        const serverUtc = convexCairoLocalDateTimeToUtcMs(iso, mins);
        expect(serverUtc).toBe(clientUtc);
        expect(clientUtc).not.toBeNull();
        expect(convexFormatUtcMsToCairoTimeLabel(clientUtc!, false)).toBe(
          formatUtcMsToCairoTimeLabel(clientUtc!, false),
        );
        expect(convexFormatUtcMsToCairoTimeLabel(clientUtc!, true)).toBe(
          formatUtcMsToCairoTimeLabel(clientUtc!, true),
        );
        expect(convexFormatMinutesTo12Hour(mins, false)).toBe(
          formatMinutesTo12Hour(mins, false),
        );
        expect(convexFormatMinutesTo12Hour(mins, true)).toBe(
          formatMinutesTo12Hour(mins, true),
        );
        expect(convexIsWithinOperatingSeatingMinutes(mins)).toBe(
          isWithinOperatingSeatingMinutes(mins),
        );
      }
    }

    const rawInputs: ReadonlyArray<string> = [
      "12:00 PM",
      "8:30 PM",
      "11:30 PM",
      "12:00",
      "23:30",
      "24:00",
      "bad",
    ];
    for (const raw of rawInputs) {
      expect(convexParseTimeSlotToMinutes(raw)).toBe(parseTimeSlotToMinutes(raw));
    }
  });
});

describe("Reservation State Machine, Codes & Bilingual Emails (H3, H7, M7)", () => {
  it("enforces explicit transition rules and blocks mid-meal seated cancellations", () => {
    const now = Date.UTC(2026, 10, 28, 18, 0);
    expect(
      validateReservationTransition({ from: "confirmed", to: "seated", now }).ok,
    ).toBe(true);
    expect(
      validateReservationTransition({ from: "confirmed", to: "cancelled", now })
        .ok,
    ).toBe(true);
    expect(
      validateReservationTransition({ from: "confirmed", to: "no_show", now })
        .ok,
    ).toBe(true);
    expect(
      validateReservationTransition({ from: "seated", to: "completed", now }).ok,
    ).toBe(true);
    expect(
      validateReservationTransition({ from: "seated", to: "cancelled", now }).ok,
    ).toBe(false);
    expect(
      validateReservationTransition({ from: "cancelled", to: "confirmed", now })
        .ok,
    ).toBe(false);
    expect(
      validateReservationTransition({ from: "completed", to: "confirmed", now })
        .ok,
    ).toBe(false);
    expect(
      validateReservationTransition({
        from: "no_show",
        to: "confirmed",
        graceExpiresAtMs: now + 5 * 60 * 1000,
        now,
      }),
    ).toEqual({ ok: true, needsReleaseJob: true });
    expect(
      validateReservationTransition({
        from: "no_show",
        to: "confirmed",
        graceExpiresAtMs: now - 1000,
        now,
      }).ok,
    ).toBe(false);
  });

  it("generates unambiguous 6-char KR-XXXXXX codes server-side", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      const code = generateReservationCode();
      expect(code).toMatch(/^KR-[A-HJ-NP-Z2-9]{6}$/);
      seen.add(code);
    }
    expect(seen.size).toBe(40);
  });

  it("renders bilingual EN & AR-EG lifecycle emails and escapes single quotes", () => {
    const arUpdated = buildReservationTicketEmail({
      event: "updated",
      locale: "ar",
      code: "KR-AB34CD",
      name: "O'Brien أحمد",
      phone: "01023456789",
      date: "2026-11-28",
      time: "8:00 PM",
      guests: 4,
      logoUrl: "https://krave.ahmedhesham.workers.dev/logos/krave-logo.png",
      manageUrl: "https://krave.ahmedhesham.workers.dev/reserve/manage/abc",
      assignedTableNumbers: ["5"],
      assignedZone: "indoor",
      specialRequest: "Kid's chair",
    });
    expect(arUpdated.html).toContain('<html lang="ar-EG" dir="rtl">');
    expect(arUpdated.html).toContain("O&#39;Brien");
    expect(arUpdated.html).toContain("Kid&#39;s chair");
    expect(arUpdated.subject).toContain("تم تحديث حجزك");

    const enCancelled = buildReservationTicketEmail({
      event: "cancelled",
      locale: "en",
      code: "KR-AB34CD",
      name: "Nadine",
      phone: "01023456789",
      date: "2026-11-28",
      time: "8:00 PM",
      guests: 4,
      logoUrl: "https://krave.ahmedhesham.workers.dev/logos/krave-logo.png",
      manageUrl: "https://krave.ahmedhesham.workers.dev/reserve/manage/abc",
    });
    expect(enCancelled.html).toContain('<html lang="en" dir="ltr">');
    expect(enCancelled.subject).toContain("Cancelled:");
  });
});

describe("Local-Mode Reservation Parity & Dual 2h Edit Cutoff (M5, H6)", () => {
  const nowMs = cairoLocalDateTimeToUtcMs("2026-11-28", 16 * 60)!;

  it("enforces operating hours, 2h lead, Egyptian mobile canonicalization & redacted overlaps", () => {
    const tooSoon = buildLocalReservation(
      [],
      {
        name: "Karim Hassan",
        phone: "+20 106 482 9153",
        email: "karim@example.com",
        date: "2026-11-28",
        time: "5:30 PM",
        guests: 4,
      },
      nowMs,
    );
    expect(tooSoon).toMatchObject({
      ok: false,
      errorCode: "out_of_window",
    });

    const invalidPhone = buildLocalReservation(
      [],
      {
        name: "Karim Hassan",
        phone: "01000000000",
        email: "karim@example.com",
        date: "2026-11-28",
        time: "8:00 PM",
        guests: 4,
      },
      nowMs,
    );
    expect(invalidPhone.ok).toBe(false);

    const outOfHours = buildLocalReservation(
      [],
      {
        name: "Karim Hassan",
        phone: "+20 106 482 9153",
        email: "karim@example.com",
        date: "2026-11-28",
        time: "9:00 AM",
        guests: 4,
      },
      nowMs,
    );
    expect(outOfHours.ok).toBe(false);

    const first = buildLocalReservation(
      [],
      {
        name: "Karim Hassan",
        phone: "+20 106 482 9153",
        email: "karim@example.com",
        date: "2026-11-28",
        time: "8:00 PM",
        guests: 4,
      },
      nowMs,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    expect(first.reservation.phone).toBe("01064829153");
    expect(first.reservation.id).toMatch(/^KR-[A-HJ-NP-Z2-9]{6}$/);

    const dup = buildLocalReservation(
      [first.reservation],
      {
        name: "Someone Else",
        phone: "010 6482 9153",
        email: "karim@example.com",
        date: "2026-11-28",
        time: "8:30 PM",
        guests: 2,
      },
      nowMs,
    );
    expect(dup.ok).toBe(false);
    const dupErrorCode = !dup.ok ? dup.existingCode : "unexpected";
    const dupErrorEn = !dup.ok ? dup.errorEn : "";
    expect(dupErrorCode).toBeUndefined();
    expect(dupErrorEn).not.toContain(first.reservation.id);

    const tooSoonEdit = computeUpdatedLocalReservation(
      [first.reservation],
      {
        token: first.reservation.manageToken!,
        date: "2026-11-28",
        time: "5:00 PM",
        guests: 4,
      },
      nowMs,
    );
    expect(tooSoonEdit.ok).toBe(false);

    const validEdit = computeUpdatedLocalReservation(
      [first.reservation],
      {
        token: first.reservation.manageToken!,
        date: "2026-11-28",
        time: "9:00 PM",
        guests: 6,
      },
      nowMs,
    );
    expect(validEdit.ok).toBe(true);
    const updatedDuration = validEdit.ok
      ? validEdit.updated.seatingDurationMinutes
      : 0;
    const updatedTime = validEdit.ok ? validEdit.updated.time : "";
    expect(updatedDuration).toBe(120);
    expect(updatedTime).toBe("9:00 PM");
  });
});
