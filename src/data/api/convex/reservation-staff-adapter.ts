/** Convex hooks for staff reservation lookup (by code/phone) and phone booking creation. */
import { useMutation, useQuery } from "convex/react";
import { convexReservationRefs } from "@/data/api/convex/reservation-refs";

export function useConvexStaffReservationLookup(
  sessionToken: string | null,
  query: string,
) {
  const cleaned = query.trim();
  return useQuery(
    convexReservationRefs.lookupStaffReservations,
    sessionToken && cleaned.length >= 3
      ? { sessionToken, query: cleaned }
      : "skip",
  );
}

export function useConvexCreateStaffReservation() {
  return useMutation(convexReservationRefs.createStaffReservation);
}
