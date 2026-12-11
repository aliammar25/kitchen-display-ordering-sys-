/** Typed Convex function references for reservation and waitlist operations. */
import { makeFunctionReference } from "convex/server";
import type {
  CancelReservationByTokenResult,
  CreateReservationMutationResult,
  IdentityMismatchDetailsDoc,
  ManageReservationDoc,
  ReservationDoc,
  SlotAvailabilityDoc,
  StaffReservationDoc,
  UpdateReservationByTokenResult,
  UpdateReservationStatusResult,
} from "@/data/api/types";
import type {
  ReservationOccasion,
  ReservationStatus,
  SeatingPreference,
} from "@/domain/contracts";

export const convexReservationRefs = {
  checkSlotAvailability: makeFunctionReference<
    "query",
    {
      readonly date: string;
      readonly time: string;
      readonly guests: number;
      readonly seatingZone?: SeatingPreference;
      readonly excludeToken?: string;
    },
    SlotAvailabilityDoc
  >("reservations:checkSlotAvailability"),
  listMyReservations: makeFunctionReference<
    "query",
    { readonly sessionToken?: string },
    ReadonlyArray<ReservationDoc>
  >("reservations:listMyReservations"),
  getReservationByToken: makeFunctionReference<
    "query",
    { readonly token: string; readonly clockMinute?: number },
    ManageReservationDoc | null
  >("reservations:getReservationByToken"),
  listAllReservations: makeFunctionReference<
    "query",
    {
      readonly sessionToken: string;
      readonly status?: ReservationStatus;
      readonly date?: string;
    },
    ReadonlyArray<StaffReservationDoc>
  >("reservations:listAllReservations"),
  lookupStaffReservations: makeFunctionReference<
    "query",
    {
      readonly sessionToken: string;
      readonly query: string;
    },
    ReadonlyArray<StaffReservationDoc>
  >("reservations:lookupStaffReservations"),
  createStaffReservation: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly name: string;
      readonly phone: string;
      readonly email?: string;
      readonly date: string;
      readonly time: string;
      readonly guests: number;
      readonly occasion?: ReservationOccasion;
      readonly seatingZone?: SeatingPreference;
      readonly specialRequest?: string;
      readonly originUrl?: string;
      readonly locale?: "en" | "ar";
    },
    CreateReservationMutationResult
  >("reservations:createStaffReservation"),
  updateReservationStatus: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly code: string;
      readonly status: ReservationStatus;
      readonly tableNumber?: string;
    },
    UpdateReservationStatusResult
  >("reservations:updateReservationStatus"),
  adminDeleteReservation: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken: string;
      readonly code: string;
    },
    | { readonly ok: true }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >("reservations:adminDeleteReservation"),
  createReservation: makeFunctionReference<
    "action",
    {
      readonly sessionToken?: string;
      readonly name: string;
      readonly phone: string;
      readonly email: string;
      readonly date: string;
      readonly time: string;
      readonly guests: number;
      readonly occasion?: ReservationOccasion;
      readonly seatingZone?: SeatingPreference;
      readonly specialRequest?: string;
      readonly originUrl?: string;
      readonly locale?: "en" | "ar";
      readonly turnstileToken?: string;
    },
    CreateReservationMutationResult
  >("reservations:createReservation"),
  updateReservationByToken: makeFunctionReference<
    "mutation",
    {
      readonly token: string;
      readonly date: string;
      readonly time: string;
      readonly guests: number;
      readonly seatingZone?: SeatingPreference;
      readonly occasion?: ReservationOccasion;
      readonly specialRequest?: string;
      readonly originUrl?: string;
      readonly locale?: "en" | "ar";
    },
    UpdateReservationByTokenResult
  >("reservations:updateReservationByToken"),
  cancelReservationByToken: makeFunctionReference<
    "mutation",
    { readonly token: string; readonly originUrl?: string },
    CancelReservationByTokenResult
  >("reservations:cancelReservationByToken"),
  joinWaitlist: makeFunctionReference<
    "action",
    { readonly email: string; readonly turnstileToken?: string },
    { readonly ok: boolean; readonly alreadyJoined: boolean }
  >("reservations:joinWaitlist"),
  cancelReservation: makeFunctionReference<
    "mutation",
    {
      readonly sessionToken?: string;
      readonly code: string;
      readonly originUrl?: string;
    },
    { readonly ok: boolean }
  >("reservations:cancelReservation"),
};

export const convexReservationMismatchRefs = {
  getIdentityMismatchDetails: makeFunctionReference<
    "query",
    { readonly sessionToken: string; readonly reservationId: string },
    IdentityMismatchDetailsDoc | null
  >("reservationMismatch:getIdentityMismatchDetails"),
};
