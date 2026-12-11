/** Cashier and admin seat changes on an occupied table (live backend only). */
import { useMutation } from "convex/react";
import { useCallback, useMemo } from "react";
import { convexTableSeatRefs, type SeatRef } from "@/data/api/convex/table-seat-refs";

/** Only what the server checks: the merge dialog's seats also carry dish counts. */
function seatRefOnly(seat: SeatRef): SeatRef {
  return { slot: seat.slot, name: seat.name, joinedAtMs: seat.joinedAtMs };
}

export type SeatChangeResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason:
        | "no_active_session"
        | "max_extra_seats"
        | "no_extra_seats"
        | "seats_taken"
        | "failed";
    };

export interface TableSeatChanges {
  /** Adds a seat for this visit when more guests arrive. */
  readonly add: (tableNumber: string) => Promise<SeatChangeResult>;
  /** Takes back an added seat that nobody sits in. */
  readonly remove: (tableNumber: string) => Promise<SeatChangeResult>;
  /** A guest rejoined on another phone: their old seat's dishes and bills move to the new one. */
  readonly merge: (tableNumber: string, oldSeat: SeatRef, newSeat: SeatRef) => Promise<boolean>;
}

const KNOWN_REASONS = new Set([
  "no_active_session",
  "max_extra_seats",
  "no_extra_seats",
  "seats_taken",
]);

export function useConvexTableSeatChanges(sessionToken: string | null): TableSeatChanges {
  const mAdd = useMutation(convexTableSeatRefs.addTableSeat);
  const mRemove = useMutation(convexTableSeatRefs.removeTableSeat);
  const mMerge = useMutation(convexTableSeatRefs.mergeTableSeats);

  const run = useCallback(
    async (
      mutate: typeof mAdd | typeof mRemove,
      tableNumber: string,
    ): Promise<SeatChangeResult> => {
      if (!sessionToken) {
        return { ok: false, reason: "failed" };
      }
      try {
        const res = await mutate({ sessionToken, tableNumber });
        if (res.ok) {
          return { ok: true };
        }
        return {
          ok: false,
          reason: KNOWN_REASONS.has(res.reason)
            ? (res.reason as Exclude<SeatChangeResult, { ok: true }>["reason"])
            : "failed",
        };
      } catch {
        return { ok: false, reason: "failed" };
      }
    },
    [sessionToken],
  );

  return useMemo(
    () => ({
      add: (tableNumber: string) => run(mAdd, tableNumber),
      remove: (tableNumber: string) => run(mRemove, tableNumber),
      merge: async (tableNumber: string, oldSeat: SeatRef, newSeat: SeatRef) => {
        if (!sessionToken) {
          return false;
        }
        try {
          return (await mMerge({ sessionToken, tableNumber, oldSeat: seatRefOnly(oldSeat), newSeat: seatRefOnly(newSeat) })).ok;
        } catch {
          return false;
        }
      },
    }),
    [mAdd, mMerge, mRemove, run, sessionToken],
  );
}
