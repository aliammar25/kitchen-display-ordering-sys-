/** Live subscription bridge streaming paid kitchen tickets into the KDS pass. */
import { useMemo, type ReactNode } from "react";
import {
  mapOrderDoc,
  useKraveStore,
  type KitchenOrder,
} from "@/app/store/store-context";
import { useBackendMode, useKdsTicketsQuery } from "@/data/api";

export interface KdsPassFeed {
  readonly isHydratingOrders: boolean;
  readonly isHydratingServedOrders: boolean;
  readonly orders: ReadonlyArray<KitchenOrder>;
  readonly hasMoreActiveOrders: boolean;
  readonly isLoadingMoreActiveOrders: boolean;
  readonly loadMoreActiveOrders: () => void;
  readonly hasMoreServedOrders: boolean;
  readonly isLoadingMoreServedOrders: boolean;
  readonly loadMoreServedOrders: () => void;
}

const EMPTY_TICKET_SET = new Set<string>();
const NOOP = (): void => undefined;

function ConvexKdsFeed({
  children,
}: {
  readonly children: (feed: KdsPassFeed) => ReactNode;
}) {
  const { authSessionToken, account } = useKraveStore();
  const isAuthorized =
    Boolean(authSessionToken) &&
    (account?.role === "kitchen" || account?.role === "admin");

  const kdsTickets = useKdsTicketsQuery(
    isAuthorized && authSessionToken ? authSessionToken : null,
    true,
  );

  const orders = useMemo<ReadonlyArray<KitchenOrder>>(
    () =>
      [...kdsTickets.activeOrders, ...kdsTickets.servedOrders]
        .map((doc) => mapOrderDoc(doc, EMPTY_TICKET_SET))
        .toSorted((a, b) => b.createdAtMs - a.createdAtMs),
    [kdsTickets.activeOrders, kdsTickets.servedOrders],
  );

  const isHydratingOrders =
    isAuthorized && kdsTickets.isLoadingFirstPageActive;
  const isHydratingServedOrders =
    isAuthorized && kdsTickets.isLoadingFirstPageServed;

  return children({
    isHydratingOrders,
    isHydratingServedOrders,
    orders,
    hasMoreActiveOrders: isAuthorized && kdsTickets.hasMoreActiveOrders,
    isLoadingMoreActiveOrders: kdsTickets.isLoadingMoreActiveOrders,
    loadMoreActiveOrders: kdsTickets.loadMoreActiveOrders,
    hasMoreServedOrders: isAuthorized && kdsTickets.hasMoreServedOrders,
    isLoadingMoreServedOrders: kdsTickets.isLoadingMoreServedOrders,
    loadMoreServedOrders: kdsTickets.loadMoreServedOrders,
  });
}

function LocalKdsFeed({
  children,
}: {
  readonly children: (feed: KdsPassFeed) => ReactNode;
}) {
  const { isHydratingOrders, orders } = useKraveStore();
  return children({
    isHydratingOrders,
    isHydratingServedOrders: false,
    orders,
    hasMoreActiveOrders: false,
    isLoadingMoreActiveOrders: false,
    loadMoreActiveOrders: NOOP,
    hasMoreServedOrders: false,
    isLoadingMoreServedOrders: false,
    loadMoreServedOrders: NOOP,
  });
}

export function KdsPassBridge({
  children,
}: {
  readonly children: (feed: KdsPassFeed) => ReactNode;
}) {
  const backendMode = useBackendMode();
  return backendMode.isRemoteActive ? (
    <ConvexKdsFeed>{children}</ConvexKdsFeed>
  ) : (
    <LocalKdsFeed>{children}</LocalKdsFeed>
  );
}
