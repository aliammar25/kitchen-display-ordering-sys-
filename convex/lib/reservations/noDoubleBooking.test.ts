import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  allocateTables,
  BOOKING_GAP_MS,
  getSeatingDurationMinutes,
  intervalsOverlap,
  MAADI_FLOOR_TABLES,
  type ExistingReservationInterval,
  type SeatingPreference,
} from "./reservationEngine";

// 12:00 PM Cairo on a service day; slots every 30 minutes until 11:30 PM.
const dayStartMs = Date.parse("2026-12-13T12:00:00+02:00");
const SLOT_MS = 30 * 60 * 1000;

const request = fc.record({
  slot: fc.integer({ min: 0, max: 23 }),
  guests: fc.integer({ min: 1, max: 12 }),
  zone: fc.constantFrom<SeatingPreference>("any", "indoor", "patio", "chef-counter", "private"),
});

describe("reservations never double-book a table", () => {
  it("property: bookings accepted one after another never share a table at overlapping times", () => {
    fc.assert(
      fc.property(fc.array(request, { minLength: 1, maxLength: 60 }), (requests) => {
        const accepted: Array<ExistingReservationInterval> = [];
        for (const [index, r] of requests.entries()) {
          const startMs = dayStartMs + r.slot * SLOT_MS;
          const endMs = startMs + getSeatingDurationMinutes(r.guests) * 60 * 1000;
          const result = allocateTables({
            tables: MAADI_FLOOR_TABLES,
            existingBookings: accepted,
            guests: r.guests,
            startMs,
            endMs,
            preferredZone: r.zone,
          });
          if (result.ok) {
            accepted.push({
              id: `b${index}`,
              assignedTableNumbers: result.tableNumbers,
              startMs,
              endMs,
              status: "confirmed",
            });
          }
        }
        for (const [i, a] of accepted.entries()) {
          for (const b of accepted.slice(i + 1)) {
            const shareTable = a.assignedTableNumbers.some((t) => b.assignedTableNumbers.includes(t));
            if (shareTable && intervalsOverlap(a.startMs, a.endMs, b.startMs, b.endMs)) {
              return false;
            }
          }
        }
        return true;
      }),
      { numRuns: 400 },
    );
  });

  it("refuses a second party for the only table left at that time", () => {
    const startMs = dayStartMs + 16 * SLOT_MS; // 8:00 PM
    const endMs = startMs + 90 * 60 * 1000;
    const everyTable: ExistingReservationInterval = {
      id: "full-house",
      assignedTableNumbers: MAADI_FLOOR_TABLES.map((t) => t.number),
      startMs,
      endMs,
      status: "seated",
    };
    const result = allocateTables({
      tables: MAADI_FLOOR_TABLES,
      existingBookings: [everyTable],
      guests: 2,
      startMs: startMs + 30 * 60 * 1000,
      endMs: endMs + 30 * 60 * 1000,
    });
    expect(result.ok).toBe(false);
  });

  it("requires a 20-minute gap after an existing booking on the only table", () => {
    const onlyTable = [MAADI_FLOOR_TABLES[4]!];
    const existing: ExistingReservationInterval = {
      id: "early",
      assignedTableNumbers: ["5"],
      startMs: dayStartMs + 12 * SLOT_MS,
      endMs: dayStartMs + 12 * SLOT_MS + 90 * 60 * 1000,
      status: "confirmed",
    };
    const tooClose = allocateTables({
      tables: onlyTable,
      existingBookings: [existing],
      guests: 2,
      startMs: existing.endMs + 10 * 60 * 1000,
      endMs: existing.endMs + 100 * 60 * 1000,
    });
    expect(tooClose.ok).toBe(false);
    const withGap = allocateTables({
      tables: onlyTable,
      existingBookings: [existing],
      guests: 2,
      startMs: existing.endMs + BOOKING_GAP_MS,
      endMs: existing.endMs + BOOKING_GAP_MS + 90 * 60 * 1000,
    });
    expect(withGap.ok).toBe(true);
  });

  it("requires a 20-minute gap before an existing booking on the only table", () => {
    const onlyTable = [MAADI_FLOOR_TABLES[4]!];
    const existing: ExistingReservationInterval = {
      id: "late",
      assignedTableNumbers: ["5"],
      startMs: dayStartMs + 12 * SLOT_MS,
      endMs: dayStartMs + 12 * SLOT_MS + 90 * 60 * 1000,
      status: "confirmed",
    };
    const tooClose = allocateTables({
      tables: onlyTable,
      existingBookings: [existing],
      guests: 2,
      startMs: existing.startMs - 100 * 60 * 1000,
      endMs: existing.startMs - 10 * 60 * 1000,
    });
    expect(tooClose.ok).toBe(false);
    const withGap = allocateTables({
      tables: onlyTable,
      existingBookings: [existing],
      guests: 2,
      startMs: existing.startMs - BOOKING_GAP_MS - 90 * 60 * 1000,
      endMs: existing.startMs - BOOKING_GAP_MS,
    });
    expect(withGap.ok).toBe(true);
  });
});
