/** Taking dishes out of a split and asking to remove a tablemate's bag line (live backend only). */
import { useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { useKraveStore } from "@/app/store/store-context";
import { convexSplitRefs, type RequestOutcome } from "@/data/api/convex/split-refs";

const FAILED: RequestOutcome = { ok: false, reason: "failed" };

async function safely<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch {
    return fallback;
  }
}

export function useSplitActions() {
  const { session, activeDinerToken, authSessionToken } = useKraveStore();
  const mTakeOut = useMutation(convexSplitRefs.takeOutDishes);
  const mKeepDishes = useMutation(convexSplitRefs.keepMyDishes);
  const mAskRemove = useMutation(convexSplitRefs.askToRemoveBagLine);
  const mKeepLine = useMutation(convexSplitRefs.keepBagLine);
  const auth = {
    tableNumber: session.tableNumber,
    dinerToken: activeDinerToken ?? undefined,
    sessionToken: authSessionToken ?? undefined,
  };
  return {
    takeOutDishes: (ticketCode: string, targetDinerId: string) =>
      safely(() => mTakeOut({ ...auth, ticketCode, targetDinerId }), FAILED),
    keepMyDishes: (ticketCode: string) =>
      safely(() => mKeepDishes({ ...auth, ticketCode }), { ok: false }),
    askToRemoveBagLine: (itemId: string) =>
      safely(() => mAskRemove({ ...auth, itemId }), FAILED),
    keepBagLine: (itemId: string) => safely(() => mKeepLine({ ...auth, itemId }), { ok: false }),
  };
}

/** Seconds left until `deadlineMs`, ticking every second while it runs. */
export function useSecondsLeft(deadlineMs: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadlineMs === undefined) {
      return;
    }
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [deadlineMs]);
  return deadlineMs === undefined ? 0 : Math.max(0, Math.ceil((deadlineMs - now) / 1000));
}

/** "2:41" */
export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
