import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../_generated/dataModel";
import { emailIdentityKey, evaluateIdentityAbuseAndMismatch } from "./reservationIdentity";

const NOW = Date.UTC(2026, 10, 28, 12, 0, 0);
const SLOT_START = NOW + 4 * 60 * 60 * 1000;
const SLOT_END = SLOT_START + 90 * 60 * 1000;

function makeReservationDoc(
  overrides: Omit<Partial<Doc<"reservations">>, "_id"> & {
    readonly _id: string;
  },
): Doc<"reservations"> {
  return {
    _id: overrides._id as Id<"reservations">,
    _creationTime: overrides.createdAtMs ?? NOW - 60 * 60 * 1000,
    code: overrides.code ?? "RSV-1001",
    memberId: overrides.memberId,
    name: overrides.name ?? "Omar",
    phone: overrides.phone ?? "+201023456789",
    email: overrides.email ?? "omar@example.com",
    date: overrides.date ?? "2026-11-28",
    time: overrides.time ?? "6:00 PM",
    guests: overrides.guests ?? 4,
    startMs: overrides.startMs ?? SLOT_START,
    endMs: overrides.endMs ?? SLOT_END,
    status: overrides.status ?? "confirmed",
    createdAtMs: overrides.createdAtMs ?? NOW - 60 * 60 * 1000,
    updatedAtMs: overrides.updatedAtMs,
  };
}

describe("evaluateIdentityAbuseAndMismatch", () => {
  it("blocks burst booking attempts within the short rate-limit window", () => {
    const linked = [
      makeReservationDoc({ _id: "r1", createdAtMs: NOW - 60_000, status: "cancelled" }),
      makeReservationDoc({ _id: "r2", createdAtMs: NOW - 120_000, status: "cancelled" }),
      makeReservationDoc({ _id: "r3", createdAtMs: NOW - 180_000, status: "cancelled" }),
    ];
    const result = evaluateIdentityAbuseAndMismatch({
      linkedBookings: linked,
      normalizedPhone: "+201023456789",
      cleanedEmail: "omar@example.com",
      cleanedDate: "2026-11-28",
      parsedMinutes: 18 * 60,
      startMs: SLOT_START,
      endMs: SLOT_END,
      now: NOW,
      checkBurstAndCap: true,
    });
    expect(result.ok).toBe(false);
    expect(result.ok ? null : result.errorCode).toBe("rate_limited");
  });

  it("blocks overlapping bookings and only reveals existingCode to the owning member", () => {
    const memberId = "member_1" as Id<"members">;
    const existing = makeReservationDoc({
      _id: "r1",
      code: "RSV-9999",
      memberId,
      startMs: SLOT_START + 15 * 60 * 1000,
      endMs: SLOT_END + 15 * 60 * 1000,
    });

    const ownOverlap = evaluateIdentityAbuseAndMismatch({
      linkedBookings: [existing],
      normalizedPhone: "+201023456789",
      cleanedEmail: "omar@example.com",
      memberId,
      cleanedDate: "2026-11-28",
      parsedMinutes: 18 * 60,
      startMs: SLOT_START,
      endMs: SLOT_END,
      now: NOW,
      checkBurstAndCap: true,
    });
    expect(ownOverlap.ok).toBe(false);
    expect(ownOverlap.ok ? null : ownOverlap.existingCode).toBe("RSV-9999");

    const guestOverlap = evaluateIdentityAbuseAndMismatch({
      linkedBookings: [existing],
      normalizedPhone: "+201023456789",
      cleanedEmail: "omar@example.com",
      cleanedDate: "2026-11-28",
      parsedMinutes: 18 * 60,
      startMs: SLOT_START,
      endMs: SLOT_END,
      now: NOW,
      checkBurstAndCap: true,
    });
    expect(guestOverlap.ok).toBe(false);
    expect(guestOverlap.ok ? null : guestOverlap.existingCode).toBeUndefined();
  });

  it("enforces max 2 active upcoming reservations per identity", () => {
    const futureA = SLOT_START + 24 * 60 * 60 * 1000;
    const futureB = SLOT_START + 48 * 60 * 60 * 1000;
    const result = evaluateIdentityAbuseAndMismatch({
      linkedBookings: [
        makeReservationDoc({ _id: "r1", startMs: futureA, endMs: futureA + 5_400_000 }),
        makeReservationDoc({ _id: "r2", startMs: futureB, endMs: futureB + 5_400_000 }),
      ],
      normalizedPhone: "+201023456789",
      cleanedEmail: "omar@example.com",
      cleanedDate: "2026-11-28",
      parsedMinutes: 18 * 60,
      startMs: SLOT_START,
      endMs: SLOT_END,
      now: NOW,
      checkBurstAndCap: true,
    });
    expect(result.ok).toBe(false);
    expect(result.ok ? null : result.errorCode).toBe("max_active_bookings");
  });

  it("flags cross-contact mismatch and repeated no-shows while allowing valid reschedule via excludeId", () => {
    const futureStart = SLOT_START + 24 * 60 * 60 * 1000;
    const result = evaluateIdentityAbuseAndMismatch({
      linkedBookings: [
        makeReservationDoc({
          _id: "r_self",
          startMs: SLOT_START,
          endMs: SLOT_END,
        }),
        makeReservationDoc({
          _id: "r_other",
          phone: "+201023456789",
          email: "other@example.com",
          startMs: futureStart,
          endMs: futureStart + 5_400_000,
        }),
        makeReservationDoc({
          _id: "r_noshow1",
          status: "no_show",
          updatedAtMs: NOW - 2 * 24 * 60 * 60 * 1000,
        }),
        makeReservationDoc({
          _id: "r_noshow2",
          status: "no_show",
          updatedAtMs: NOW - 3 * 24 * 60 * 60 * 1000,
        }),
      ],
      normalizedPhone: "+201023456789",
      cleanedEmail: "omar@example.com",
      cleanedDate: "2026-11-28",
      parsedMinutes: 18 * 60,
      startMs: SLOT_START,
      endMs: SLOT_END,
      now: NOW,
      excludeId: "r_self" as Id<"reservations">,
      checkBurstAndCap: false,
    });
    expect(result.ok).toBe(true);
    expect(result.ok ? result.identityMismatchFlag : false).toBe(true);
    expect(result.ok ? result.repeatedNoShowFlag : false).toBe(true);
    expect(result.ok ? result.priorNoShowCount : 0).toBe(2);
  });
});

function missed(id: string, phone: string, email: string): Doc<"reservations"> {
  return makeReservationDoc({
    _id: id,
    status: "no_show",
    phone,
    email,
    startMs: NOW - 10 * 24 * 60 * 60 * 1000,
    createdAtMs: NOW - 12 * 24 * 60 * 60 * 1000,
  });
}

function evaluate(linked: ReadonlyArray<Doc<"reservations">>, email: string) {
  return evaluateIdentityAbuseAndMismatch({
    linkedBookings: linked,
    normalizedPhone: "+201023456789",
    cleanedEmail: email,
    cleanedDate: "2026-11-28",
    parsedMinutes: 18 * 60,
    startMs: SLOT_START,
    endMs: SLOT_END,
    now: NOW,
    checkBurstAndCap: true,
  });
}

describe("booking pause after missed bookings", () => {
  it("pauses after two missed bookings on the same inbox, even through a +alias", () => {
    const linked = [
      missed("r1", "+201011111111", "omar@example.com"),
      missed("r2", "+201022222222", "omar@example.com"),
    ];
    const result = evaluate(linked, "omar+2@example.com");
    expect(result.ok ? null : result.errorCode).toBe("booking_paused");
  });

  it("ignores missed bookings reached only through someone else's details", () => {
    const linked = [
      missed("r1", "+201011111111", "stranger@example.com"),
      missed("r2", "+201022222222", "stranger@example.com"),
    ];
    expect(evaluate(linked, "omar@example.com").ok).toBe(true);
  });

  it("does not count excused missed bookings", () => {
    const linked = [
      { ...missed("r1", "+201023456789", "omar@example.com"), noShowExcused: true },
      missed("r2", "+201023456789", "omar@example.com"),
    ];
    expect(evaluate(linked, "omar@example.com").ok).toBe(true);
  });
});

describe("emailIdentityKey", () => {
  it("drops a +alias and case", () => {
    expect(emailIdentityKey(" Omar+Book2@Gmail.com ")).toBe("omar@gmail.com");
    expect(emailIdentityKey("omar@gmail.com")).toBe("omar@gmail.com");
    expect(emailIdentityKey(undefined)).toBeUndefined();
  });
});
