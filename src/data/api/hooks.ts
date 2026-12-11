/** Provider-agnostic data hooks consumed by UI routes and bridges. */
import {
  createContext,
  createElement,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import {
  useConvexAdminBackend,
  useConvexCashierBackend,
  useConvexCheckoutReturnStatus,
  useConvexFloorBackend,
  useConvexDishReviews,
  useConvexOrderByTicketCode,
  useConvexPaymentsBackend,
  useConvexReservationManage,
  useConvexReviewSummaries,
  useConvexSlotAvailability,
  useConvexStoreBackend,
  type SlotAvailabilityQueryParams,
  type StoreBackendQueryParams,
} from "@/data/api/convex/adapter";
import {
  useConvexKdsTicketStatus,
  useConvexKdsTickets,
} from "@/data/api/convex/kds-adapter";
import type {
  CheckoutReturnStatusAuth,
  DishReviewSummaryDoc,
  OrderLookupAuth,
} from "@/data/api/types";
import {
  useConvexCreateStaffReservation,
  useConvexStaffReservationLookup,
} from "@/data/api/convex/reservation-staff-adapter";
import { useConvexTableSeatChanges } from "@/data/api/convex/table-seat-actions";

const EMPTY_REVIEW_SUMMARIES: ReadonlyMap<string, DishReviewSummaryDoc> =
  new Map();

const DishReviewSummariesContext = createContext<
  ReadonlyMap<string, DishReviewSummaryDoc>
>(EMPTY_REVIEW_SUMMARIES);

export function RemoteDishReviewSummariesProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const rows = useConvexReviewSummaries();

  const map = useMemo(() => {
    const next = new Map<string, DishReviewSummaryDoc>();
    if (!rows) {
      return next;
    }
    for (const row of rows) {
      next.set(row.dishId, row);
    }
    return next;
  }, [rows]);

  return createElement(
    DishReviewSummariesContext.Provider,
    { value: map },
    children,
  );
}

export function useDishReviewSummariesMap(): ReadonlyMap<
  string,
  DishReviewSummaryDoc
> {
  return useContext(DishReviewSummariesContext);
}

export function useStoreBackend(params: StoreBackendQueryParams) {
  return useConvexStoreBackend(params);
}

export function useOrderByTicketCode(
  ticketCode: string,
  auth?: OrderLookupAuth,
) {
  return useConvexOrderByTicketCode(ticketCode, auth);
}

export function useCheckoutReturnStatus(
  paymentIntentId: string | null,
  auth?: CheckoutReturnStatusAuth,
) {
  return useConvexCheckoutReturnStatus(paymentIntentId, auth);
}

export function useKdsTicketsQuery(
  sessionToken: string | null,
  includeServed = true,
) {
  return useConvexKdsTickets(sessionToken, includeServed);
}

export function useKdsTicketStatusQuery(
  sessionToken: string | null,
  ticketCode: string | null,
) {
  return useConvexKdsTicketStatus(sessionToken, ticketCode);
}

export function useCashierBackend(sessionToken: string | null) {
  return useConvexCashierBackend(sessionToken);
}

export function useFloorBackend(sessionToken: string | null) {
  return useConvexFloorBackend(sessionToken);
}

export function useTableSeatChanges(sessionToken: string | null) {
  return useConvexTableSeatChanges(sessionToken);
}

export function useAdminBackend(sessionToken: string | null) {
  return useConvexAdminBackend(sessionToken);
}

export function usePaymentsBackend() {
  return useConvexPaymentsBackend();
}

export function useDishReviewsBackend(
  dishId: string,
  sessionToken?: string,
) {
  return useConvexDishReviews(dishId, sessionToken);
}

export function useSlotAvailabilityBackend(
  params: SlotAvailabilityQueryParams | null,
) {
  return useConvexSlotAvailability(params);
}

export function useReservationManageBackend(token: string) {
  return useConvexReservationManage(token);
}

export function useStaffReservationLookup(
  sessionToken: string | null,
  query: string,
) {
  return useConvexStaffReservationLookup(sessionToken, query);
}

export function useCreateStaffReservation() {
  return useConvexCreateStaffReservation();
}

export type { SlotAvailabilityQueryParams };
