/** Order lookup hub (/track) listing recent table orders and ticket code search. */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  useKraveStore,
  type KdsOrderStatus,
  type KitchenOrder,
} from "@/app/store/store-context";
import {
  Alert02Icon,
  AppIcon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  FireIcon,
  Search01Icon,
} from "@/components/icons";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { GuestSignInPrompt } from "@/features/orders/GuestSignInPrompt";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { KitchenLoader } from "@/components/shared/KitchenLoader";
import { Skeleton } from "@/components/ui/skeleton";
import { selectMyOrders } from "@/domain/contracts";
import { formatDishCount, getOrderStageIndex } from "@/domain/formatters";
import { formatEgp, formatOrderLinePrice } from "@/domain/money";
import { groupTrackedOrders } from "@/domain/track-orders";
import { getLiveOrderTitle } from "@/features/orders/live-order-title";
import { OrderRefundBanner, OrderRefundPill } from "@/features/orders/OrderRefundBanner";
import { cn } from "@/lib/utils";

interface StatusMeta {
  readonly label: string;
  readonly textClass: string;
  readonly dotClass: string;
}

function getStatusMeta(
  status: KdsOrderStatus,
  isPaid: boolean,
  isAr: boolean,
  splitLabel?: string,
): StatusMeta {
  if (status === "cancelled") {
    return { label: isAr ? "ملغي" : "Cancelled", textClass: "text-destructive", dotClass: "bg-destructive" };
  }
  if (!isPaid) {
    return { label: splitLabel ?? (isAr ? "بانتظار الدفع" : "Awaiting Payment"), textClass: "text-primary-ink dark:text-primary", dotClass: "bg-primary" };
  }
  if (status === "ready") {
    return { label: isAr ? "جاهز للتقديم" : "Ready to Serve", textClass: "text-status-ready", dotClass: "bg-status-ready" };
  }
  if (status === "served") {
    return { label: isAr ? "اتقدم على الترابيزة" : "Served", textClass: "text-muted-foreground", dotClass: "bg-muted-foreground/50" };
  }
  if (status === "firing") {
    return { label: isAr ? "على النار الآن" : "On the Fire", textClass: "text-primary-ink", dotClass: "bg-primary" };
  }
  return { label: isAr ? "وصل للمطبخ" : "Received", textClass: "text-foreground", dotClass: "bg-foreground/60" };
}

function LiveActiveOrderCard({
  order,
  isAr,
  locale,
}: {
  readonly order: KitchenOrder;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
}) {
  const stageIndex = getOrderStageIndex(order.status);
  const isPaid = order.paymentStatus === "paid";
  const isCooking =
    isPaid &&
    order.status !== "cancelled" &&
    (order.status === "new" || order.status === "firing");
  const splitShares = order.splitShares ?? [];
  const hasSplitShares = splitShares.length > 0;
  const paidSharesCount = splitShares.filter((s) => s.paid).length;
  const allergyText = order.allergyAlert?.trim() ?? "";
  const hasMultipleDiners =
    new Set(order.items.map((it) => it.ownerName.trim().toLowerCase()).filter(Boolean)).size > 1;
  const totalDishCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const progressPercent = stageIndex === 0 ? 22 : stageIndex === 1 ? 62 : 100;

  const stages = [
    { id: "received", titleEn: "Received", titleAr: "وصل للمطبخ" },
    { id: "firing", titleEn: "On the Fire", titleAr: "على النار الآن" },
    {
      id: "ready",
      titleEn: order.status === "served" ? "Served" : "Ready to Serve",
      titleAr: order.status === "served" ? "اتقدم على الترابيزة" : "جاهز للتقديم",
    },
  ];

  return (
    <section className="flex flex-col gap-6 rounded-[28px] bg-card p-6 shadow-card sm:p-8">
      {/* Top Status & Ticket Identity Row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-foreground tabular-price">
              {isAr
                ? `ترابيزة ${order.tableNumber}`
                : `Table ${order.tableNumber}`}
            </span>
            <span aria-hidden="true" className="text-muted-foreground/50">
              ·
            </span>

            {order.status === "cancelled" ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-destructive">
                <span className="size-2 rounded-full bg-destructive" />
                <span>{isAr ? "ملغي" : "Cancelled"}</span>
              </span>
            ) : isPaid ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-status-ready">
                {isCooking ? (
                  <KitchenLoader
                    label={isAr ? "جاري التحضير" : "Cooking"}
                    className="h-3 text-status-ready"
                  />
                ) : (
                  <span className="size-2 rounded-full bg-status-ready" />
                )}
                <span>{isAr ? "مدفوع" : "Paid"}</span>
              </span>
            ) : hasSplitShares ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-primary-ink dark:text-primary">
                <span className="size-2 rounded-full bg-primary" />
                <span>
                  {isAr
                    ? `${paidSharesCount} من ${splitShares.length} حصص مدفوعة`
                    : `${paidSharesCount} of ${splitShares.length} shares paid`}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-bold text-primary-ink dark:text-primary">
                <span className="size-2 rounded-full bg-primary" />
                <span>{isAr ? "بانتظار الكاشير" : "Awaiting Cashier"}</span>
              </span>
            )}
          </div>

          <h2 className="text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">
            {getLiveOrderTitle(order, isAr, hasSplitShares)}
          </h2>

          <p className="text-sm text-muted-foreground">
            {isAr
              ? `باسم ${order.guestName} · ${formatDishCount(totalDishCount, true)}`
              : `Placed by ${order.guestName} · ${formatDishCount(totalDishCount, false)}`}
          </p>
        </div>

        {isPaid ? (
          <bdi
            dir="ltr"
            className="text-base font-bold tracking-tight text-muted-foreground tabular-price"
          >
            #{order.id}
          </bdi>
        ) : null}
      </div>

      {allergyText ? (
        <div className="flex items-start gap-2.5 rounded-2xl bg-primary/10 px-4 py-3 text-xs font-bold text-primary-ink">
          <AppIcon icon={Alert02Icon} size={15} className="mt-0.5 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {isAr
              ? `تنبيه حساسية للمطبخ: ${allergyText}`
              : `Kitchen allergy note: ${allergyText}`}
          </span>
        </div>
      ) : null}

      {/* Actionable Status Strip: Cancelled Refund Banner OR Cashier/Split OR Kitchen Stepper */}
      {order.status === "cancelled" ? (
        <OrderRefundBanner order={order} isAr={isAr} locale={locale} />
      ) : !isPaid ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-primary/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-bold text-primary-ink dark:text-primary">
              {hasSplitShares
                ? isAr
                  ? "ادفع نصيبك أو غطّي باقي الحصص ليبدأ المطبخ"
                  : "Finish remaining shares to fire the kitchen"
                : isAr
                  ? "اعرض الكود عند الكاشير أو ادفع أونلاين"
                  : "Show this code at the cashier or pay online"}
            </span>
            <p className="text-xs leading-relaxed text-primary-ink dark:text-primary">
              {isAr
                ? "بمجرد تأكيد الدفع، يتحرك طلبك مباشرة للمطبخ عشان يبدأ تحضيره."
                : "Your dishes head straight to the kitchen the moment payment clears."}
            </p>
          </div>
          <bdi
            dir="ltr"
            className="w-fit shrink-0 rounded-2xl bg-card px-4 py-2 text-xl font-bold text-foreground shadow-2xs tabular-price"
          >
            #{order.id}
          </bdi>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]",
                stageIndex === 2 ? "bg-status-ready" : "bg-primary",
              )}
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {stages.map((stage, index) => {
              const completed =
                index < stageIndex || (index === 2 && stageIndex === 2);
              const active =
                index === stageIndex && !(index === 2 && stageIndex === 2);
              return (
                <div
                  key={stage.id}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl px-3.5 py-3 transition-colors duration-150",
                    active
                      ? "bg-primary/10"
                      : completed
                        ? "bg-surface-tint"
                        : "bg-surface-tint/45 opacity-55",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-2xl",
                      completed
                        ? "bg-status-ready-bg text-status-ready"
                        : active
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {completed ? (
                      <AppIcon icon={CheckmarkCircle02Icon} size={16} />
                    ) : active ? (
                      <AppIcon icon={FireIcon} size={16} />
                    ) : (
                      <AppIcon icon={Clock01Icon} size={16} />
                    )}
                  </span>
                  <span className="text-sm font-bold text-foreground">
                    {isAr ? stage.titleAr : stage.titleEn}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Clean Itemized Summary */}
      <div className="flex flex-col gap-3 rounded-2xl bg-surface-tint/65 p-4">
        {order.items.map((item, index) => (
          <div
            key={`${order.id}-dish-${index}`}
            className="flex items-start justify-between gap-3 text-sm"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-primary-ink tabular-price">
                  {item.quantity}×
                </span>
                <span className="font-bold text-foreground">
                  {isAr ? item.nameAr : item.nameEn}
                </span>
                {hasMultipleDiners && item.ownerName.trim() ? (
                  <span className="text-xs font-normal text-muted-foreground">
                    · {item.ownerName}
                  </span>
                ) : null}
              </div>
              {(isAr ? item.modifiersSummaryAr : item.modifiersSummaryEn) ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isAr ? item.modifiersSummaryAr : item.modifiersSummaryEn}
                </p>
              ) : null}
              {item.note ? (
                <p className="mt-0.5 text-xs text-primary-ink italic">
                  &ldquo;{item.note}&rdquo;
                </p>
              ) : null}
            </div>
            <bdi
              dir="ltr"
              className="shrink-0 text-xs font-bold text-foreground tabular-price"
            >
              {formatOrderLinePrice(item, locale)}
            </bdi>
          </div>
        ))}
      </div>

      {/* Total & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col">
          <span className="text-xs font-normal text-muted-foreground">
            {isAr ? "الإجمالي (شامل 14% ضريبة)" : "Total (incl. 14% VAT)"}
          </span>
          <bdi
            dir="ltr"
            className="text-2xl font-bold tracking-tight text-foreground tabular-price"
          >
            {formatEgp(order.totalPiasters, locale)}
          </bdi>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/track/$orderId"
            params={{ orderId: order.id }}
            className={cn(
              buttonVariants({ variant: "default", size: "lg" }),
              "rounded-full",
            )}
          >
            <span>
              {isPaid
                ? isAr
                  ? "عرض الإيصال"
                  : "View Receipt"
                : hasSplitShares
                  ? isAr
                    ? "إدارة ودفع الحصص"
                    : "Manage & Pay Shares"
                  : isAr
                    ? "تفاصيل الطلب والدفع"
                    : "Order Details & Pay"}
            </span>
            <AppIcon
              icon={ArrowRight02Icon}
              data-icon="inline-end"
              mirrorInRtl
            />
          </Link>

          <Link
            to="/menu"
            className={cn(
              buttonVariants({ variant: "secondary", size: "lg" }),
              "rounded-full",
            )}
          >
            {isAr ? "اطلب أطباق إضافية" : "Order More"}
          </Link>
        </div>
      </div>
    </section>
  );
}

function SecondaryOrderRow({
  order,
  isAr,
  locale,
}: {
  readonly order: KitchenOrder;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
}) {
  const isPaid = order.paymentStatus === "paid";
  const splitShares = order.splitShares ?? [];
  const splitLabel =
    !isPaid && splitShares.length > 0
      ? isAr
        ? `${splitShares.filter((s) => s.paid).length}/${splitShares.length} حصص`
        : `${splitShares.filter((s) => s.paid).length}/${splitShares.length} paid`
      : undefined;
  const meta = getStatusMeta(order.status, isPaid, isAr, splitLabel);
  const dishCount = order.items.reduce((sum, it) => sum + it.quantity, 0);

  return (
    <Link
      to="/track/$orderId"
      params={{ orderId: order.id }}
      className="group flex items-center justify-between gap-3 rounded-[24px] bg-card p-4 shadow-card transition-shadow duration-150 hover:shadow-card-hover"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <bdi
            dir="ltr"
            className="text-sm font-bold text-foreground tabular-price"
          >
            #{order.id}
          </bdi>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-xs font-bold",
              meta.textClass,
            )}
          >
            <span className={cn("size-1.5 rounded-full", meta.dotClass)} />
            <span>{meta.label}</span>
          </span>
          {order.status === "cancelled" ? (
            <OrderRefundPill order={order} isAr={isAr} locale={locale} />
          ) : null}
        </div>
        <span className="text-xs text-muted-foreground">
          {isAr ? `ترابيزة ${order.tableNumber}` : `Table ${order.tableNumber}`} ·{" "}
          {formatDishCount(dishCount, isAr)}
        </span>
      </div>

      <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-foreground tabular-price group-hover:text-primary-ink">
        <bdi dir="ltr">{formatEgp(order.totalPiasters, locale)}</bdi>
        <AppIcon icon={ArrowRight02Icon} size={14} mirrorInRtl />
      </span>
    </Link>
  );
}

function TrackIndexPage() {
  const navigate = useNavigate();
  const { locale } = useAppAppearance();
  const { isHydratingOrders, activeSessionId, account, orders, session } =
    useKraveStore();
  const isAr = locale === "ar";
  const [showCodeLookup, setShowCodeLookup] = useState(false);
  const [lookupId, setLookupId] = useState("");

  const myOrders = selectMyOrders(orders, {
    memberId: account?.id,
    isJoined: session.isJoined,
    activeSessionId,
    tableNumber: session.tableNumber,
  });

  const [nowMs] = useState(() => Date.now());
  const {
    primary: primaryOrder,
    otherActive: otherActiveOrders,
    past: completedOrders,
  } = groupTrackedOrders(myOrders, nowMs);

  const handleLookup = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = lookupId.trim().replace(/^#+/, "").toUpperCase();
    if (!cleaned) {
      return;
    }
    void navigate({
      to: "/track/$orderId",
      params: { orderId: cleaned },
    });
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
      {/* Calm Header + Inline Order-Code Lookup Trigger */}
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-[-0.03em] text-foreground sm:text-5xl">
          {isAr ? "متابعة الطلب" : "Order Tracker"}
        </h1>

        <button
          type="button"
          aria-expanded={showCodeLookup}
          onClick={() => setShowCodeLookup((prev) => !prev)}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-secondary px-4 text-xs font-bold text-foreground transition-colors hover:bg-secondary/80"
        >
          <AppIcon icon={Search01Icon} size={14} />
          <span>{isAr ? "بحث برقم طلب" : "Track by code"}</span>
        </button>
      </div>

      {showCodeLookup ? (
        <form
          onSubmit={handleLookup}
          className="flex w-full max-w-md items-center gap-2 rounded-full bg-card p-1.5 shadow-card"
        >
          <div className="min-w-0 flex-1">
            <InputGroup className="border-0 bg-transparent shadow-none ring-0">
              <InputGroupAddon align="inline-start">
                <AppIcon icon={Search01Icon} size={15} />
              </InputGroupAddon>
              <InputGroupInput
                value={lookupId}
                onChange={(event) => setLookupId(event.target.value)}
                placeholder={
                  isAr ? "رقم الطلب (مثال: KR-101)" : "Order code (e.g. KR-101)"
                }
                aria-label={isAr ? "بحث برقم الطلب" : "Order code"}
                autoCapitalize="characters"
                autoCorrect="off"
                enterKeyHint="search"
                className="text-base sm:text-sm"
              />
            </InputGroup>
          </div>
          <Button type="submit" size="sm" className="rounded-full px-4">
            {isAr ? "متابعة" : "Track"}
          </Button>
        </form>
      ) : null}

      {isHydratingOrders ? (
        <div className="flex flex-col gap-6 rounded-[28px] bg-card p-6 shadow-card sm:p-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-36 rounded-md" />
              <Skeleton className="h-8 w-64 rounded-md" />
            </div>
            <Skeleton className="h-10 w-28 rounded-full" />
          </div>
          <Skeleton className="h-2.5 w-full rounded-full" />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <Skeleton className="h-14 w-full rounded-2xl" />
            <Skeleton className="h-14 w-full rounded-2xl" />
            <Skeleton className="h-14 w-full rounded-2xl" />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {primaryOrder ? (
            <LiveActiveOrderCard order={primaryOrder} isAr={isAr} locale={locale} />
          ) : (
            <Empty className="rounded-[28px] bg-card py-14 shadow-card">
              <EmptyHeader>
                <EmptyMedia>
                  <EmptySpotIcon variant="kitchen" />
                </EmptyMedia>
                <EmptyTitle className="text-xl font-bold tracking-tight">
                  {isAr ? "مفيش طلب شغال حاليا" : "No active order right now"}
                </EmptyTitle>
                <EmptyDescription className="max-w-md text-sm">
                  {isAr
                    ? "أول ما تبعت طلبك من الترابيزة، هتتابع هنا مراحل تحضيره في المطبخ وفاتورتك لحظة بلحظة."
                    : "Once you send an order from your table, live kitchen progress and your digital check appear right here."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    to="/menu"
                    className={cn(
                      buttonVariants({ variant: "default", size: "lg" }),
                      "rounded-full",
                    )}
                  >
                    {isAr ? "تصفح المنيو" : "View Menu"}
                  </Link>
                  <Link
                    to="/table"
                    className={cn(
                      buttonVariants({ variant: "secondary", size: "lg" }),
                      "rounded-full",
                    )}
                  >
                    {isAr ? "انضم لترابيزة" : "Join a Table"}
                  </Link>
                </div>
              </EmptyContent>
            </Empty>
          )}

          {primaryOrder || completedOrders.length > 0 ? <GuestSignInPrompt /> : null}

          {otherActiveOrders.length > 0 ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-sm font-bold text-foreground">
                {isAr ? "طلبات نشطة أخرى" : "Other Active Orders"}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {otherActiveOrders.map((order) => (
                  <SecondaryOrderRow
                    key={order.id}
                    order={order}
                    isAr={isAr}
                    locale={locale}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {completedOrders.length > 0 ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-sm font-bold text-muted-foreground">
                {isAr ? "الطلبات السابقة" : "Past Orders"}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {completedOrders.map((order) => (
                  <SecondaryOrderRow key={order.id} order={order} isAr={isAr} locale={locale} />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute("/track/")({
  component: TrackIndexPage,
});
