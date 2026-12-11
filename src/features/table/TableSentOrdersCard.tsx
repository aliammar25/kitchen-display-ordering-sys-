/** Compact sidebar list of active orders already sent from this table to the kitchen. */
import { Link } from "@tanstack/react-router";
import type { KitchenOrder } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  FireIcon,
} from "@/components/icons";
import { formatDishCount } from "@/domain/formatters";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

interface TableSentOrdersCardProps {
  readonly orders: ReadonlyArray<KitchenOrder>;
  readonly locale: "en" | "ar";
  readonly isAr: boolean;
}

export function TableSentOrdersCard({
  orders,
  locale,
  isAr,
}: TableSentOrdersCardProps) {
  if (orders.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3 rounded-[24px] bg-card p-5 shadow-card">
      <div className="flex items-baseline gap-2">
        <h2 className="text-sm font-bold tracking-tight text-foreground">
          {isAr ? "طلباتك المرسلة للمطبخ" : "Sent Kitchen Orders"}
        </h2>
        <span className="text-xs font-normal text-muted-foreground tabular-price">
          {orders.length}
        </span>
      </div>

      <div className="flex flex-col gap-2.5">
        {orders.slice(0, 3).map((activeOrder) => {
          const isOrderPaid = activeOrder.paymentStatus === "paid";
          return (
            <Link
              key={activeOrder.id}
              to="/track/$orderId"
              params={{ orderId: activeOrder.id }}
              className={cn(
                "group flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3 transition-colors duration-150",
                isOrderPaid
                  ? "bg-surface-tint/75 hover:bg-surface-tint"
                  : "bg-primary/[0.08] hover:bg-primary/[0.12]",
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-2xl",
                    isOrderPaid
                      ? "bg-primary text-primary-foreground"
                      : "bg-primary/12 text-primary-ink",
                  )}
                >
                  <AppIcon
                    icon={
                      !isOrderPaid
                        ? Clock01Icon
                        : activeOrder.status === "ready"
                          ? CheckmarkCircle02Icon
                          : FireIcon
                    }
                    size={16}
                  />
                </span>
                <div className="flex min-w-0 flex-col">
                  <div className="flex items-center gap-1.5">
                    <bdi
                      dir="ltr"
                      className="text-xs font-bold text-foreground tabular-price"
                    >
                      #{activeOrder.id}
                    </bdi>
                    <span
                      className={cn(
                        "text-xs font-bold",
                        !isOrderPaid
                          ? "text-primary-ink"
                          : activeOrder.status === "ready" ||
                              activeOrder.status === "served"
                            ? "text-status-ready"
                            : "text-primary-ink",
                      )}
                    >
                      {!isOrderPaid
                        ? isAr
                          ? "· بانتظار الكاشير"
                          : "· Cashier Hold"
                        : activeOrder.status === "served"
                          ? isAr
                            ? "· تم التقديم"
                            : "· Served"
                          : activeOrder.status === "ready"
                            ? isAr
                              ? "· جاهز للتقديم"
                              : "· Ready"
                            : isAr
                              ? "· في المطبخ"
                              : "· In Kitchen"}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatDishCount(
                      activeOrder.items.reduce(
                        (sum, it) => sum + it.quantity,
                        0,
                      ),
                      isAr,
                    )}{" "}
                    ·{" "}
                    <bdi
                      dir="ltr"
                      className="font-bold text-foreground tabular-price"
                    >
                      {formatEgp(activeOrder.totalPiasters, locale)}
                    </bdi>
                  </span>
                </div>
              </div>

              <AppIcon
                icon={ArrowRight02Icon}
                size={15}
                mirrorInRtl
                className="shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary-ink rtl:group-hover:-translate-x-0.5"
              />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
