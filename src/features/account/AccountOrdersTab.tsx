/** Customer past-orders history list with one-tap reorder and tracking links. */
import { Link } from "@tanstack/react-router";
import type { KdsOrderStatus, KitchenOrder } from "@/app/store/store-context";
import { AppIcon, ArrowRight02Icon } from "@/components/icons";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { toast } from "@/components/ui/toast";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

function formatReorderedCount(count: number, isAr: boolean): string {
  if (isAr) {
    if (count === 1) {
      return "أضفنا طبق واحد للسلة";
    }
    if (count === 2) {
      return "أضفنا طبقين للسلة";
    }
    if (count >= 3 && count <= 10) {
      return `أضفنا ${count} أطباق للسلة`;
    }
    return `أضفنا ${count} طبق للسلة`;
  }
  return count === 1
    ? "Added 1 dish to your bag"
    : `Added ${count} dishes to your bag`;
}

interface OrderStatusPresentation {
  readonly label: string;
  readonly textClass: string;
  readonly dotClass: string;
}

function getOrderStatusPresentation(
  status: KdsOrderStatus,
  isPaid: boolean,
  isAr: boolean,
): OrderStatusPresentation {
  if (status === "cancelled") {
    return {
      label: isAr ? "ملغي" : "Cancelled",
      textClass: "text-destructive",
      dotClass: "bg-destructive",
    };
  }
  if (!isPaid) {
    return {
      label: isAr ? "بانتظار الدفع" : "Awaiting Payment",
      textClass: "text-primary-ink",
      dotClass: "bg-primary",
    };
  }
  if (status === "ready") {
    return {
      label: isAr ? "جاهز للتقديم" : "Ready at Pass",
      textClass: "text-status-ready",
      dotClass: "bg-status-ready",
    };
  }
  if (status === "served") {
    return {
      label: isAr ? "اتقدم على الترابيزة" : "Served",
      textClass: "text-muted-foreground",
      dotClass: "bg-muted-foreground/50",
    };
  }
  if (status === "firing") {
    return {
      label: isAr ? "على النار" : "On the Fire",
      textClass: "text-primary-ink",
      dotClass: "bg-primary",
    };
  }
  return {
    label: isAr ? "وصل للمطبخ" : "Received",
    textClass: "text-foreground",
    dotClass: "bg-foreground/60",
  };
}

interface AccountOrdersTabProps {
  readonly orders: ReadonlyArray<KitchenOrder>;
  readonly locale: "en" | "ar";
  readonly isAr: boolean;
  readonly onReorder: (orderId: string) => number;
  readonly onNavigateToTable: () => void;
}

export function AccountOrdersTab({
  orders,
  locale,
  isAr,
  onReorder,
  onNavigateToTable,
}: AccountOrdersTabProps) {
  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
        {isAr ? "سجل الطلبات" : "Order History"}
      </h2>

      {orders.length === 0 ? (
        <Empty className="rounded-[28px] bg-card py-14 shadow-card">
          <EmptyHeader>
            <EmptyMedia>
              <EmptySpotIcon variant="kitchen" />
            </EmptyMedia>
            <EmptyTitle>
              {isAr ? "مفيش طلبات سابقة" : "No past orders yet"}
            </EmptyTitle>
            <EmptyDescription>
              {isAr
                ? "أول طلب تطلبه من ترابيزتك هيظهر هنا لإعادة الطلب بضغطة."
                : "Orders placed at your table will appear here for one-tap reordering."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              to="/menu"
              className={cn(
                buttonVariants({ variant: "default" }),
                "rounded-full",
              )}
            >
              {isAr ? "تصفح المنيو" : "View Menu"}
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {orders.map((order) => {
            const statusMeta = getOrderStatusPresentation(
              order.status,
              order.paymentStatus === "paid",
              isAr,
            );
            return (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-card px-5 py-4 shadow-card transition-shadow hover:shadow-card-hover sm:px-6"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <bdi
                      dir="ltr"
                      className="text-sm font-bold text-foreground tabular-price sm:text-base"
                    >
                      #{order.id}
                    </bdi>
                    <span aria-hidden="true" className="text-muted-foreground/50">
                      ·
                    </span>
                    <span className="font-normal text-muted-foreground tabular-price">
                      {isAr
                        ? `ترابيزة ${order.tableNumber}`
                        : `Table ${order.tableNumber}`}
                    </span>
                    <span aria-hidden="true" className="text-muted-foreground/50">
                      ·
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 font-bold",
                        statusMeta.textClass,
                      )}
                    >
                      <span
                        className={cn("size-1.5 rounded-full", statusMeta.dotClass)}
                      />
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {order.items
                      .map(
                        (item) =>
                          `${item.quantity}× ${isAr ? item.nameAr : item.nameEn}`,
                      )
                      .join(" · ")}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <bdi
                    dir="ltr"
                    className="me-1 text-sm font-bold text-foreground tabular-price"
                  >
                    {formatEgp(order.totalPiasters, locale)}
                  </bdi>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="rounded-full font-bold text-primary-ink hover:bg-primary/12"
                    onClick={() => {
                      const count = onReorder(order.id);
                      if (count > 0) {
                        toast.add({
                          type: "success",
                          title: formatReorderedCount(count, isAr),
                        });
                        onNavigateToTable();
                      } else {
                        toast.add({
                          type: "info",
                          title: isAr
                            ? "كل أطباق الطلب ده غير متاحة حاليا"
                            : "All dishes from this order are currently sold out",
                          description: isAr
                            ? "تصفح المنيو لاختيار طبق بديل."
                            : "Browse the menu to pick another dish.",
                        });
                      }
                    }}
                  >
                    {isAr ? "إعادة الطلب" : "Reorder"}
                  </Button>
                  <Link
                    to="/track/$orderId"
                    params={{ orderId: order.id }}
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "sm" }),
                      "rounded-full text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{isAr ? "متابعة" : "Track"}</span>
                    <AppIcon icon={ArrowRight02Icon} size={13} mirrorInRtl />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
