/** Keeps time-based Convex views fresh. Convex re-runs a subscribed query only when the data it read changes, never because time passed, so a reservation hold or a stale table could stay on screen after its time. Sending the current minute as an argument re-subscribes once a minute; `useLastDefined` hides the brief loading gap. */
import { useState } from "react";
import { useNowTick } from "@/components/shared/use-now-tick";

const MINUTE_MS = 60_000;

/** The current minute since the epoch, updated once a minute. */
export function useClockMinute(): number {
  return Math.floor(useNowTick(MINUTE_MS) / MINUTE_MS);
}

export function useLastDefined<T>(value: T | undefined, resetKey: string): T | undefined {
  const [kept, setKept] = useState<{ readonly key: string; readonly value: T | undefined }>(
    () => ({ key: resetKey, value }),
  );
  if (value !== undefined && (kept.value !== value || kept.key !== resetKey)) {
    setKept({ key: resetKey, value });
  } else if (value === undefined && kept.key !== resetKey) {
    setKept({ key: resetKey, value: undefined });
  }
  if (value !== undefined) {
    return value;
  }
  return kept.key === resetKey ? kept.value : undefined;
}
