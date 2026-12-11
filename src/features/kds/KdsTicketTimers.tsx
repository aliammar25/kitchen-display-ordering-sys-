/** Isolated leaf timers for the KDS pass, so cards do not re-render every second. */
import { useEffect, useState } from "react";
import { useNowTick } from "@/components/shared/use-now-tick";
import {
  formatElapsed,
  formatWallClock,
  kitchenStartMs,
  kitchenWaitAlert,
  OVERDUE_MS,
  WARNING_MS,
  type KitchenWaitAlert,
  type KitchenWaitAlertSlice,
} from "@/features/kds/kds-helpers";
import { cn } from "@/lib/utils";

const WAIT_ALERT_15_MS = 15 * 60_000;
const WAIT_ALERT_30_MS = 30 * 60_000;

export interface TicketAlertState {
  readonly isWarning: boolean;
  readonly isOverdue: boolean;
  readonly waitAlert: KitchenWaitAlert;
}

/** Ms until the next alert threshold, or null when none remains. */
export function nextTicketThresholdDelayMs(
  order: KitchenWaitAlertSlice,
  nowMs: number,
): number | null {
  const isCooking = order.status === "new" || order.status === "firing";
  if (!isCooking) {
    return null;
  }
  const startedAtMs = order.paidAtMs ?? order.createdAtMs;
  const ageMs = Math.max(0, nowMs - startedAtMs);
  const thresholds: Array<number> = [WARNING_MS, OVERDUE_MS];
  if (order.status === "new" && order.paymentStatus === "paid") {
    thresholds.push(WAIT_ALERT_15_MS, WAIT_ALERT_30_MS);
  }
  for (const threshold of thresholds) {
    if (ageMs < threshold) {
      return threshold - ageMs;
    }
  }
  return null;
}

export function evaluateTicketAlertState(
  order: KitchenWaitAlertSlice,
  nowMs: number,
): TicketAlertState {
  const startedAtMs = order.paidAtMs ?? order.createdAtMs;
  const ageMs = Math.max(0, nowMs - startedAtMs);
  const isCooking = order.status === "new" || order.status === "firing";
  const isOverdue = isCooking && ageMs >= OVERDUE_MS;
  const isWarning = isCooking && !isOverdue && ageMs >= WARNING_MS;
  const waitAlert = kitchenWaitAlert(order, nowMs);
  return { isWarning, isOverdue, waitAlert };
}

/** Alert state for one ticket, waking only at the next threshold crossing. */
export function useTicketAlertState(order: KitchenWaitAlertSlice): TicketAlertState {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const startedAtMs = kitchenStartMs(order as Parameters<typeof kitchenStartMs>[0]);
  const delayMs = nextTicketThresholdDelayMs(order, nowMs);

  useEffect(() => {
    if (delayMs === null) {
      return;
    }
    const id = window.setTimeout(() => setNowMs(Date.now()), Math.max(50, delayMs));
    return () => window.clearTimeout(id);
  }, [delayMs, order.paymentStatus, order.status, startedAtMs]);

  return evaluateTicketAlertState(order, nowMs);
}

/** Leaf elapsed-time badge that ticks every second on its own. */
export function KdsElapsedLabel({
  startedAtMs,
  isWarning,
  isOverdue,
}: {
  readonly startedAtMs: number;
  readonly isWarning: boolean;
  readonly isOverdue: boolean;
}) {
  const nowMs = useNowTick(1000);
  const elapsed = formatElapsed(startedAtMs, nowMs);

  return (
    <span
      className={cn(
        "inline-flex min-w-[3.25rem] shrink-0 items-center justify-center gap-1 rounded-full px-2 py-0.5 text-xs",
        isOverdue
          ? "bg-white text-primary"
          : isWarning
            ? "bg-white/20 text-white"
            : "bg-black/22 text-white",
      )}
    >
      {isOverdue ? (
        <span className="size-1.5 rounded-full bg-destructive" />
      ) : null}
      <bdi dir="ltr">{elapsed}</bdi>
    </span>
  );
}

/** Leaf wall-clock readout for the KDS command bar. */
export function KdsWallClock({ isAr }: { readonly isAr: boolean }) {
  const nowMs = useNowTick(15_000);
  return (
    <span
      aria-label={isAr ? "الوقت الحالي" : "Kitchen clock"}
      className="hidden items-center px-1 text-xs font-bold text-zinc-200 tabular-price sm:inline-flex"
    >
      <bdi dir="ltr">{formatWallClock(nowMs)}</bdi>
    </span>
  );
}
