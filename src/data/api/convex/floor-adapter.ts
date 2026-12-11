/** Floor staff backend: live floor tables, booking alerts, clearing, and table actions. */
import { useMutation, useQuery } from "convex/react";
import { useClockMinute, useLastDefined } from "@/data/api/convex/live-clock";
import { convexStoreRefs } from "@/data/api/convex/store-refs";

export function useConvexFloorBackend(sessionToken: string | null) {
  const clockMinute = useClockMinute();
  const floorTables = useLastDefined(
    useQuery(convexStoreRefs.tables.listFloorTables, {
      sessionToken: sessionToken ?? undefined,
      clockMinute,
    }),
    sessionToken ?? "",
  );
  const alerts = useQuery(
    convexStoreRefs.tables.listStaffTableAlerts,
    sessionToken ? { sessionToken, clockMinute } : "skip",
  );
  const clearingTables = useQuery(
    convexStoreRefs.tables.listClearingTables,
    sessionToken ? { sessionToken, clockMinute } : "skip",
  );
  const markTableReady = useMutation(convexStoreRefs.tables.markTableReady);
  const forceCloseTableSession = useMutation(
    convexStoreRefs.tables.forceCloseTableSession,
  );
  const moveTableSession = useMutation(convexStoreRefs.tables.moveTableSession);
  const holdTableForFirstOrder = useMutation(convexStoreRefs.tables.holdTableForFirstOrder);
  return {
    floorTables,
    alerts,
    clearingTables,
    markTableReady,
    forceCloseTableSession,
    moveTableSession,
    holdTableForFirstOrder,
  };
}
