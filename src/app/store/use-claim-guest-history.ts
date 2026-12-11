/** Automatically claims anonymous orders and bookings after a guest signs in. */
import { useEffect, useRef } from "react";

interface TrackingTokenEntry {
  readonly ticketCode: string;
  readonly trackingToken: string;
}

interface UseClaimGuestHistoryParams {
  readonly sessionToken: string | null;
  readonly memberId: string | null;
  readonly activeSessionId: string | undefined;
  readonly activeDinerToken: string | null;
  readonly hasUnlinkedActiveSeat: boolean;
  readonly trackingTokenEntries: ReadonlyArray<TrackingTokenEntry>;
  readonly guestFavorites: ReadonlyArray<string>;
  readonly onClearGuestFavorites: () => void;
  readonly claimGuestHistory: (args: {
    readonly sessionToken: string;
    readonly activeSessionId?: string;
    readonly dinerToken?: string;
    readonly trackingTokens?: ReadonlyArray<TrackingTokenEntry>;
    readonly guestFavorites?: ReadonlyArray<string>;
  }) => Promise<{ readonly ok: boolean }>;
}

export function useClaimGuestHistory({
  sessionToken,
  memberId,
  activeSessionId,
  activeDinerToken,
  hasUnlinkedActiveSeat,
  trackingTokenEntries,
  guestFavorites,
  onClearGuestFavorites,
  claimGuestHistory,
}: UseClaimGuestHistoryParams) {
  const lastAttemptKeyRef = useRef<string>("");

  useEffect(() => {
    if (!sessionToken || !memberId) {
      lastAttemptKeyRef.current = "";
      return;
    }

    const hasOrdersToClaim = trackingTokenEntries.length > 0;
    const hasFavsToMerge = guestFavorites.length > 0;
    const shouldLinkSeat = Boolean(
      hasUnlinkedActiveSeat && activeSessionId && activeDinerToken,
    );

    const claimKey = [
      memberId,
      shouldLinkSeat ? `${activeSessionId}:${activeDinerToken}` : "",
      trackingTokenEntries.map((e) => e.ticketCode).join(","),
      guestFavorites.join(","),
    ].join("|");

    if (lastAttemptKeyRef.current === claimKey) {
      return;
    }
    lastAttemptKeyRef.current = claimKey;

    let cancelled = false;
    void claimGuestHistory({
      sessionToken,
      activeSessionId: shouldLinkSeat ? activeSessionId : undefined,
      dinerToken: shouldLinkSeat ? (activeDinerToken ?? undefined) : undefined,
      trackingTokens: hasOrdersToClaim ? trackingTokenEntries : undefined,
      guestFavorites: hasFavsToMerge ? guestFavorites : undefined,
    })
      .then((res) => {
        if (!cancelled && res.ok && hasFavsToMerge) {
          onClearGuestFavorites();
        }
      })
      .catch(() => {
        if (!cancelled && lastAttemptKeyRef.current === claimKey) {
          lastAttemptKeyRef.current = "";
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeDinerToken,
    activeSessionId,
    claimGuestHistory,
    guestFavorites,
    hasUnlinkedActiveSeat,
    memberId,
    onClearGuestFavorites,
    sessionToken,
    trackingTokenEntries,
  ]);
}
