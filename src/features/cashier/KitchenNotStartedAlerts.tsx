/** Cashier rows for paid orders the kitchen has not touched yet (15/30-minute nudges). */
import { Alert02Icon, AppIcon } from "@/components/icons";
import type { KitchenOrder } from "@/domain/contracts";
import { formatTableTag, kitchenWaitAlert } from "@/features/kds/kds-helpers";
import { cn } from "@/lib/utils";

export function KitchenNotStartedAlerts({
  orders,
  nowMs,
  isAr,
}: {
  readonly orders: ReadonlyArray<KitchenOrder>;
  readonly nowMs: number;
  readonly isAr: boolean;
}) {
  const waiting = orders
    .map((order) => ({ order, alert: kitchenWaitAlert(order, nowMs) }))
    .filter((entry) => entry.alert !== "none")
    .toSorted(
      (a, b) =>
        (a.order.paidAtMs ?? a.order.createdAtMs) -
        (b.order.paidAtMs ?? b.order.createdAtMs),
    );

  if (waiting.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2">
      {waiting.map(({ order, alert }) => (
        <div
          key={order.id}
          role="alert"
          className={cn(
            "flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold ring-1",
            alert === "late_30"
              ? "bg-destructive/10 text-destructive ring-destructive/40"
              : "bg-amber-100 text-amber-950 ring-amber-300",
          )}
        >
          <AppIcon icon={Alert02Icon} size={15} className="shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <bdi dir="ltr" className="tabular-price">
              #{order.id}
            </bdi>{" "}
            · {formatTableTag(order.tableNumber, isAr)} ·{" "}
            {alert === "late_30"
              ? isAr
                ? "المطبخ لسه ما بدأش الطلب ده — 30 دقيقة وهيتلغي تلقائيًا عند 45. روح شوف المطبخ."
                : "Kitchen hasn't started this order — 30 min, auto-cancels at 45. Go check the kitchen."
              : isAr
                ? "المطبخ لسه ما بدأش الطلب ده — 15 دقيقة. روح شوف المطبخ."
                : "Kitchen hasn't started this order — 15 min. Go check the kitchen."}
          </span>
        </div>
      ))}
    </div>
  );
}
