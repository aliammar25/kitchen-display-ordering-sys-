/** Keeps the Undo banner in sync with the server ticket status across KDS screens. */
import { useEffect } from "react";
import { useBackendMode, useKdsTicketStatusQuery } from "@/data/api";
import type { KitchenOrder } from "@/domain/contracts";
import { KdsUndoBannerView } from "@/features/kds/KdsUndoBanner";
import type { KdsUndoBanner } from "@/features/kds/useKdsActions";

interface KdsUndoBannerBridgeProps {
  readonly banner: KdsUndoBanner | null;
  readonly localOrders: ReadonlyArray<KitchenOrder>;
  readonly sessionToken: string | null;
  readonly isAr: boolean;
  readonly isUndoPending: boolean;
  readonly isUndoBlocked: boolean;
  readonly onBannerInvalidated: (orderId: string) => void;
  readonly onUndo: () => void;
}

export function KdsUndoBannerBridge(props: KdsUndoBannerBridgeProps) {
  const backendMode = useBackendMode();
  return backendMode.isRemoteActive ? (
    <RemoteKdsUndoBannerBridge {...props} />
  ) : (
    <LocalKdsUndoBannerBridge {...props} />
  );
}

function RemoteKdsUndoBannerBridge({
  banner,
  sessionToken,
  onBannerInvalidated,
  ...props
}: KdsUndoBannerBridgeProps) {
  const ticket = useKdsTicketStatusQuery(sessionToken, banner?.orderId ?? null);
  const isStatusLoading =
    banner !== null && sessionToken !== null && ticket === undefined;
  const isTicketServed = banner !== null && ticket?.status === "served";
  const liveBanner =
    sessionToken !== null && (isTicketServed || isStatusLoading)
      ? banner
      : null;

  useEffect(() => {
    if (
      banner &&
      (sessionToken === null ||
        (ticket !== undefined && ticket?.status !== "served"))
    ) {
      onBannerInvalidated(banner.orderId);
    }
  }, [banner, onBannerInvalidated, sessionToken, ticket]);

  return (
    <KdsUndoBannerView
      {...props}
      banner={liveBanner}
      isUndoBlocked={props.isUndoBlocked || isStatusLoading}
    />
  );
}

function LocalKdsUndoBannerBridge({
  banner,
  localOrders,
  onBannerInvalidated,
  ...props
}: KdsUndoBannerBridgeProps) {
  const ticket = banner
    ? localOrders.find((order) => order.id === banner.orderId)
    : undefined;
  const liveBanner = ticket?.status === "served" ? banner : null;

  useEffect(() => {
    if (banner && ticket?.status !== "served") {
      onBannerInvalidated(banner.orderId);
    }
  }, [banner, onBannerInvalidated, ticket]);

  return <KdsUndoBannerView {...props} banner={liveBanner} />;
}
