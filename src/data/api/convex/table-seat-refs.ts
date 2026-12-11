/** Convex function references for adding and removing seats during a table visit. */
import { makeFunctionReference } from "convex/server";

/** A seat by its position at the table and the name shown on it. */
export interface SeatRef {
  readonly slot: number;
  readonly name: string;
  readonly joinedAtMs?: number;
}

export const convexTableSeatRefs = {
  addTableSeat: makeFunctionReference<
    "mutation",
    { readonly sessionToken: string; readonly tableNumber: string },
    | { readonly ok: true; readonly extraSeats: number }
    | {
        readonly ok: false;
        readonly reason: "no_active_session" | "max_extra_seats";
      }
  >("tableSeats:addTableSeat"),
  removeTableSeat: makeFunctionReference<
    "mutation",
    { readonly sessionToken: string; readonly tableNumber: string },
    | { readonly ok: true; readonly extraSeats: number }
    | {
        readonly ok: false;
        readonly reason: "no_active_session" | "no_extra_seats" | "seats_taken";
      }
  >("tableSeats:removeTableSeat"),
  mergeTableSeats: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly tableNumber: string;
      readonly oldSeat: SeatRef;
      readonly newSeat: SeatRef;
    },
    { readonly ok: boolean; readonly reason?: "no_visit" | "seats_changed" }
  >("tables:mergeTableSeats"),
  removeEmptySeat: makeFunctionReference<
    "mutation",
    {
      readonly tableNumber: string;
      readonly targetDinerId: string;
      readonly dinerToken?: string;
      readonly sessionToken?: string;
    },
    | { readonly ok: true }
    | {
        readonly ok: false;
        readonly reason:
          | "no_active_session"
          | "not_allowed"
          | "use_leave"
          | "seat_in_use"
          | "last_seat";
      }
  >("tableSeats:removeEmptySeat"),
} as const;
