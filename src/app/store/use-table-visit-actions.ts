/** Table-visit state and actions: the visit release clock, reminders, and "We've all left". */
import { useCallback, useMemo } from "react";
import type {
  AnnounceLeavingResult,
  ExtendTableVisitUiResult,
} from "@/app/store/types";
import type {
  ActiveTableSessionDoc,
  ExtendTableVisitResult,
} from "@/data/api/types";

type SeatAuthArgs = {
  readonly tableNumber: string;
  readonly dinerToken?: string;
  readonly sessionToken?: string;
};

type ExtendArgs = {
  readonly sessionId: string;
  readonly dinerToken?: string;
  readonly sessionToken?: string;
};

export function useTableVisitActions(params: {
  readonly activeSession: ActiveTableSessionDoc | null | undefined;
  readonly activeTableNumber: string | null;
  readonly activeDinerToken: string | null | undefined;
  readonly sessionToken: string | null | undefined;
  readonly confirmStillAtTableMutation: (args: SeatAuthArgs) => Promise<{ readonly ok: boolean }>;
  readonly announceTableLeavingMutation: (args: SeatAuthArgs) => Promise<AnnounceLeavingResult>;
  readonly extendTableVisitMutation?: (args: ExtendArgs) => Promise<ExtendTableVisitResult>;
}) {
  const { activeSession, activeTableNumber, activeDinerToken, sessionToken } = params;
  const { confirmStillAtTableMutation, announceTableLeavingMutation, extendTableVisitMutation } = params;

  const seatArgs = useCallback(
    (tableNumber: string): SeatAuthArgs => ({
      tableNumber,
      dinerToken: activeDinerToken ?? undefined,
      sessionToken: sessionToken ?? undefined,
    }),
    [activeDinerToken, sessionToken],
  );

  const confirmStillAtTable = useCallback(async () => {
    if (!activeTableNumber) {
      return false;
    }
    try {
      return (await confirmStillAtTableMutation(seatArgs(activeTableNumber))).ok;
    } catch {
      return false;
    }
  }, [activeTableNumber, confirmStillAtTableMutation, seatArgs]);

  const announceTableLeaving = useCallback(async (): Promise<AnnounceLeavingResult> => {
    if (!activeTableNumber) {
      return { ok: false, reason: "not_seated" };
    }
    try {
      return await announceTableLeavingMutation(seatArgs(activeTableNumber));
    } catch {
      return { ok: false };
    }
  }, [activeTableNumber, announceTableLeavingMutation, seatArgs]);

  const extendTableVisit = useCallback(async (): Promise<ExtendTableVisitUiResult> => {
    const sessionId = activeSession?.session._id;
    if (!sessionId || !extendTableVisitMutation) {
      return { ok: false, reason: "session_closed" };
    }
    try {
      const res = await extendTableVisitMutation({
        sessionId,
        dinerToken: activeDinerToken ?? undefined,
        sessionToken: sessionToken ?? undefined,
      });
      return res.ok
        ? { ok: true, releaseAtMs: res.releaseAtMs }
        : { ok: false, reason: res.reason };
    } catch {
      return { ok: false, reason: "session_closed" };
    }
  }, [activeDinerToken, activeSession, extendTableVisitMutation, sessionToken]);

  const tableLeavingRequest = activeSession?.session.leavingRequest ?? null;
  const tableUpcomingBookingLabel = activeSession?.session.upcomingBookingLabel ?? null;
  const tableReleaseAtMs = activeSession?.session.releaseAtMs ?? null;
  const tableReleaseMode = activeSession?.session.releaseMode ?? null;
  const tableExtensionAvailable = activeSession?.session.extensionAvailable ?? false;
  const tableFinishByMs = activeSession?.session.finishByMs ?? null;
  const tableBookingStartMs = activeSession?.session.bookingStartMs ?? null;
  const tableClearingUntilMs = activeSession?.session.clearingUntilMs;

  return useMemo(
    () => ({
      confirmStillAtTable,
      tableLeavingRequest,
      tableUpcomingBookingLabel,
      announceTableLeaving,
      tableReleaseAtMs,
      tableReleaseMode,
      tableExtensionAvailable,
      tableFinishByMs,
      tableBookingStartMs,
      tableClearingUntilMs,
      extendTableVisit,
    }),
    [
      announceTableLeaving,
      confirmStillAtTable,
      extendTableVisit,
      tableBookingStartMs,
      tableClearingUntilMs,
      tableExtensionAvailable,
      tableFinishByMs,
      tableLeavingRequest,
      tableReleaseAtMs,
      tableReleaseMode,
      tableUpcomingBookingLabel,
    ],
  );
}
