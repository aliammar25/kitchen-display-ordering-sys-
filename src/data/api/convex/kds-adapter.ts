/** Bounded paginated Convex subscriptions for the live kitchen display. */
import { usePaginatedQuery, useQuery } from "convex/react";
import { useCallback } from "react";
import { convexStoreRefs } from "@/data/api/convex/store-refs";

export function useConvexKdsTickets(
  sessionToken: string | null,
  includeServed = true,
) {
  const newTickets = usePaginatedQuery(
    convexStoreRefs.orders.listKdsTicketsPage,
    sessionToken ? { sessionToken, status: "new" } : "skip",
    { initialNumItems: 40 },
  );
  const firingTickets = usePaginatedQuery(
    convexStoreRefs.orders.listKdsTicketsPage,
    sessionToken ? { sessionToken, status: "firing" } : "skip",
    { initialNumItems: 40 },
  );
  const readyTickets = usePaginatedQuery(
    convexStoreRefs.orders.listKdsTicketsPage,
    sessionToken ? { sessionToken, status: "ready" } : "skip",
    { initialNumItems: 40 },
  );
  const timestampedServedTickets = usePaginatedQuery(
    convexStoreRefs.orders.listKdsTicketsPage,
    sessionToken && includeServed
      ? { sessionToken, status: "served", hasServeTimestamp: true }
      : "skip",
    { initialNumItems: 24 },
  );
  const legacyServedTickets = usePaginatedQuery(
    convexStoreRefs.orders.listKdsTicketsPage,
    sessionToken && includeServed
      ? { sessionToken, status: "served", hasServeTimestamp: false }
      : "skip",
    { initialNumItems: 24 },
  );

  const activeStatuses = [
    newTickets.status,
    firingTickets.status,
    readyTickets.status,
  ];
  const servedStatuses = [
    timestampedServedTickets.status,
    legacyServedTickets.status,
  ];

  const loadMoreNewTickets = newTickets.loadMore;
  const loadMoreFiringTickets = firingTickets.loadMore;
  const loadMoreReadyTickets = readyTickets.loadMore;
  const loadMoreTimestampedServedTickets = timestampedServedTickets.loadMore;
  const loadMoreLegacyServedTickets = legacyServedTickets.loadMore;

  const loadMoreActiveOrders = useCallback(() => {
    loadMoreNewTickets(40);
    loadMoreFiringTickets(40);
    loadMoreReadyTickets(40);
  }, [loadMoreFiringTickets, loadMoreNewTickets, loadMoreReadyTickets]);

  const loadMoreServedOrders = useCallback(() => {
    loadMoreTimestampedServedTickets(24);
    loadMoreLegacyServedTickets(24);
  }, [loadMoreLegacyServedTickets, loadMoreTimestampedServedTickets]);

  return {
    activeOrders: [
      ...newTickets.results,
      ...firingTickets.results,
      ...readyTickets.results,
    ],
    servedOrders: [
      ...timestampedServedTickets.results,
      ...legacyServedTickets.results,
    ],
    isLoadingFirstPageActive: activeStatuses.includes("LoadingFirstPage"),
    isLoadingFirstPageServed:
      includeServed && servedStatuses.includes("LoadingFirstPage"),
    hasMoreActiveOrders: activeStatuses.some(
      (status) => status === "CanLoadMore" || status === "LoadingMore",
    ),
    isLoadingMoreActiveOrders: activeStatuses.includes("LoadingMore"),
    loadMoreActiveOrders,
    hasMoreServedOrders:
      includeServed &&
      servedStatuses.some(
        (status) => status === "CanLoadMore" || status === "LoadingMore",
      ),
    isLoadingMoreServedOrders:
      includeServed && servedStatuses.includes("LoadingMore"),
    loadMoreServedOrders,
  };
}

export function useConvexKdsTicketStatus(
  sessionToken: string | null,
  ticketCode: string | null,
) {
  return useQuery(
    convexStoreRefs.orders.getKdsTicketStatus,
    sessionToken && ticketCode ? { sessionToken, ticketCode } : "skip",
  );
}
