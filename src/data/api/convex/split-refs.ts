/** Convex references for taking dishes out of a split and bag-line removal requests. */
import { makeFunctionReference } from "convex/server";

type SeatAuth = {
  readonly tableNumber: string;
  readonly dinerToken?: string;
  readonly sessionToken?: string;
};

export type RequestOutcome =
  | { readonly ok: true; readonly deadlineMs: number | null }
  | { readonly ok: false; readonly reason: string };

export const convexSplitRefs = {
  takeOutDishes: makeFunctionReference<
    "mutation",
    SeatAuth & { readonly ticketCode: string; readonly targetDinerId: string },
    RequestOutcome
  >("tableSeats:takeOutDishes"),
  keepMyDishes: makeFunctionReference<
    "mutation",
    SeatAuth & { readonly ticketCode: string },
    { readonly ok: boolean }
  >("tableSeats:keepMyDishes"),
  askToRemoveBagLine: makeFunctionReference<
    "mutation",
    SeatAuth & { readonly itemId: string },
    RequestOutcome
  >("tableSeats:askToRemoveBagLine"),
  keepBagLine: makeFunctionReference<
    "mutation",
    SeatAuth & { readonly itemId: string },
    { readonly ok: boolean; readonly reason?: string }
  >("tableSeats:keepBagLine"),
} as const;
