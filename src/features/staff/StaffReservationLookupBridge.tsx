/** Mode-safe bridge that queries server-side reservation lookup by code or phone. */
import type { ReactNode } from "react";
import { useKraveStore } from "@/app/store/store-context";
import {
  useBackendMode,
  useStaffReservationLookup,
  type StaffReservationDoc,
} from "@/data/api";
import { shouldRunServerReservationLookup } from "@/features/staff/staff-booking-helpers";

function RemoteLookup({
  query,
  children,
}: {
  readonly query: string;
  readonly children: (
    serverMatches: ReadonlyArray<StaffReservationDoc> | undefined,
  ) => ReactNode;
}) {
  const { authSessionToken } = useKraveStore();
  const activeQuery = shouldRunServerReservationLookup(query) ? query : "";
  const matches = useStaffReservationLookup(
    activeQuery ? authSessionToken : null,
    activeQuery,
  );
  return children(matches);
}

export function StaffReservationLookupBridge({
  query,
  children,
}: {
  readonly query: string;
  readonly children: (
    serverMatches: ReadonlyArray<StaffReservationDoc> | undefined,
  ) => ReactNode;
}) {
  const backendMode = useBackendMode();
  if (!backendMode.isRemoteActive) {
    return children(undefined);
  }
  return <RemoteLookup query={query}>{children}</RemoteLookup>;
}
