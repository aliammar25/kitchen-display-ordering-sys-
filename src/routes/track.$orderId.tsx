/** Live order tracking and receipt page (/track/$orderId) with real-time KDS progress and split pay. */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  computeCheckBreakdownPiasters,
  mapOrderDoc,
  useKraveStore,
  type CheckBreakdownPiasters,
} from "@/app/store/store-context";
import { useOrderByTicketCode } from "@/data/api";
import {
  Alert02Icon,
  AppIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  FireIcon,
} from "@/components/icons";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { GuestSignInPrompt } from "@/features/orders/GuestSignInPrompt";
import { KitchenLoader } from "@/components/shared/KitchenLoader";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { getOrderStageIndex } from "@/domain/formatters";
import { formatEgp } from "@/domain/money";
import { formatCairoTimestamp } from "@/features/orders/order-receipt";
import { OrderRefundBanner } from "@/features/orders/OrderRefundBanner";
import { TrackOrderReceiptCard } from "@/features/orders/TrackOrderReceiptCard";
import { TrackOrderTopBar } from "@/features/orders/TrackOrderTopBar";
import { DishReviewsSheet } from "@/features/reviews/DishReviewsSheet";
import { cn } from "@/lib/utils";

function TrackOrderPage() {
  const { orderId } = Route.useParams();
  const { backendMode, isHydratingOrders, orders } = useKraveStore();
  const localOrder = orders.find((e) => e.id.toLowerCase() === orderId.toLowerCase());
  const normalizedCode = orderId.trim().toUpperCase();
  if (backendMode !== "local" && !localOrder && normalizedCode.length > 0) {
    return <ConvexRemoteOrderView orderId={orderId} ticketCode={normalizedCode} isHydratingOrders={isHydratingOrders} />;
  }
  return <TrackOrderView orderId={orderId} order={localOrder} isLoading={isHydratingOrders && !localOrder} />;
}

function ConvexRemoteOrderView({ orderId, ticketCode, isHydratingOrders }: { readonly orderId: string; readonly ticketCode: string; readonly isHydratingOrders: boolean }) {
  const { activeDinerToken, authSessionToken, getOrderTrackingToken } = useKraveStore();
  const doc = useOrderByTicketCode(ticketCode, { trackingToken: getOrderTrackingToken(ticketCode), dinerToken: activeDinerToken ?? undefined, sessionToken: authSessionToken ?? undefined });
  const order = doc ? mapOrderDoc(doc, new Set<string>()) : undefined;
  return <TrackOrderView orderId={orderId} order={order} isLoading={(isHydratingOrders || doc === undefined) && !order} />;
}

type OrderPanelAction =
  | { readonly kind: "idle" }
  | { readonly kind: "confirm_cancel"; readonly submitting: boolean }
  | {
      readonly kind: "online_pay";
      readonly targetDinerIds: ReadonlyArray<string> | null;
      readonly tipPiasters: number;
    };

function TrackOrderView({ orderId, order, isLoading }: { readonly orderId: string; readonly order: ReturnType<typeof mapOrderDoc> | undefined; readonly isLoading: boolean }) {
  const { locale } = useAppAppearance();
  const { backendMode, dinerId, activeDinerToken, getOrderTrackingToken, activeSessionId, authSessionToken, account, session, menuDishes, payOrder, cancelOrder, rememberTicketCode, generateStripeInvoice } = useKraveStore();
  const isAr = locale === "ar";
  const { pay } = Route.useSearch();
  const [panelAction, setPanelAction] = useState<OrderPanelAction>(() =>
    pay ? { kind: "online_pay", targetDinerIds: pay.split(","), tipPiasters: 0 } : { kind: "idle" },
  );
  const [reviewDish, setReviewDish] = useState<MenuDish | null>(null);

  const isOrderUnpaidActive =
    Boolean(order) &&
    order?.paymentStatus !== "paid" &&
    order?.status !== "cancelled";
  const effectivePanelAction: OrderPanelAction = isOrderUnpaidActive
    ? panelAction
    : { kind: "idle" };
  const showOnlineUpgrade = effectivePanelAction.kind === "online_pay";
  const selectedShareDinerIds =
    effectivePanelAction.kind === "online_pay"
      ? effectivePanelAction.targetDinerIds
      : null;
  const upgradeTipPiasters =
    effectivePanelAction.kind === "online_pay"
      ? effectivePanelAction.tipPiasters
      : 0;
  const confirmCancelOpen = effectivePanelAction.kind === "confirm_cancel";
  const cancellingOrder =
    effectivePanelAction.kind === "confirm_cancel" &&
    effectivePanelAction.submitting;

  const setShowOnlineUpgrade = (open: boolean) => {
    setPanelAction((prev) =>
      open
        ? {
            kind: "online_pay",
            targetDinerIds:
              prev.kind === "online_pay" ? prev.targetDinerIds : null,
            tipPiasters: prev.kind === "online_pay" ? prev.tipPiasters : 0,
          }
        : { kind: "idle" },
    );
  };
  const setSelectedShareDinerIds = (ids: ReadonlyArray<string> | null) => {
    setPanelAction((prev) => ({
      kind: "online_pay",
      targetDinerIds: ids,
      tipPiasters: prev.kind === "online_pay" ? prev.tipPiasters : 0,
    }));
  };
  const setUpgradeTipPiasters = (tip: number) => {
    setPanelAction((prev) => (prev.kind === "online_pay" ? { ...prev, tipPiasters: tip } : prev));
  };
  const setConfirmCancelOpen = (open: boolean) => {
    setPanelAction(
      open ? { kind: "confirm_cancel", submitting: false } : { kind: "idle" },
    );
  };
  const setCancellingOrder = (submitting: boolean) => {
    setPanelAction((prev) =>
      prev.kind === "confirm_cancel" ? { kind: "confirm_cancel", submitting } : prev,
    );
  };

  if (isLoading) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="flex flex-col gap-5 rounded-[28px] bg-card p-6 shadow-card sm:p-8 lg:col-span-7">
            <Skeleton className="h-6 w-40 rounded-md" />
            <Skeleton className="h-9 w-72 rounded-md" />
            <Skeleton className="h-2.5 w-full rounded-full" />
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-20 w-full rounded-2xl" />
          </div>
          <div className="flex flex-col gap-4 rounded-[28px] bg-card p-6 shadow-card lg:col-span-5">
            <Skeleton className="h-6 w-48 rounded-lg" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-12 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-14 sm:px-6">
        <Empty className="rounded-[28px] bg-card py-14 shadow-card">
          <EmptyHeader>
            <EmptyMedia>
              <EmptySpotIcon variant="kitchen" />
            </EmptyMedia>
            <EmptyTitle>
              {isAr
                ? `الأوردر #${orderId} مش موجود`
                : `Order #${orderId} not found`}
            </EmptyTitle>
            <EmptyDescription>
              {isAr
                ? "لم نتمكن من عرض الطلب. راجع الكود أو افتح الرابط من نفس الجهاز أو الحساب الذي وضع الطلب (كود الـ 4 أرقام خاص بالترابيزة وليس رقم الطلب)."
                : "Order not found, or it belongs to another table/account. Open it from the device or account that placed it (a 4-digit code is a Table PIN, not an order code)."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link to="/table" className={cn(buttonVariants({ variant: "default" }), "rounded-full")}>
                {isAr ? "صفحة الترابيزة" : "Go to Table"}
              </Link>
              <Link to="/track" className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
                {isAr ? "متابعة الطلب" : "Order Tracker"}
              </Link>
              <Link to="/menu" className={cn(buttonVariants({ variant: "ghost" }), "rounded-full")}>
                {isAr ? "تصفح المنيو" : "View Menu"}
              </Link>
            </div>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  const stageIndex = getOrderStageIndex(order.status);
  const isCancelled = order.status === "cancelled";
  const isPaid = order.paymentStatus === "paid";
  const isCooking =
    isPaid &&
    !isCancelled &&
    (order.status === "new" || order.status === "firing");
  const allergyText = order.allergyAlert?.trim() ?? "";
  const splitShares = order.splitShares ?? [];
  const hasSplitShares = splitShares.length > 0;
  const paidSharesCount = splitShares.filter((s) => s.paid).length;
  const unpaidShares = splitShares.filter((s) => !s.paid);
  const remainingSplitPiasters = unpaidShares.reduce(
    (sum, s) => sum + s.amountPiasters,
    0,
  );
  const canCancelUnpaidOrder =
    !isPaid && !isCancelled && paidSharesCount === 0;
  const payerDisplayName =
    session.guestName || account?.name || order.guestName;

  const baseMenuTotalPiasters = order.totalPiasters - (order.tipPiasters ?? 0);
  const computedBreakdown = computeCheckBreakdownPiasters(
    baseMenuTotalPiasters,
    0,
  );
  const subtotalPiasters = computedBreakdown.subtotalPiasters;
  const servicePiasters = 0;
  const vatPiasters = computedBreakdown.vatPiasters;
  const billFixed = isPaid || hasSplitShares;
  const tipPiasters = billFixed
    ? (order.tipPiasters ?? 0)
    : showOnlineUpgrade
      ? upgradeTipPiasters
      : 0;
  const displayTotalPiasters = billFixed
    ? order.totalPiasters
    : baseMenuTotalPiasters + tipPiasters;

  const receiptBreakdown: CheckBreakdownPiasters = {
    subtotalPiasters,
    servicePiasters,
    vatPiasters,
    tipPercent: billFixed ? (order.tipPercent ?? 0) : 0,
    tipPiasters,
    totalPiasters: displayTotalPiasters,
  };

  const activeTargetShareIds: ReadonlyArray<string> = hasSplitShares
    ? selectedShareDinerIds !== null
      ? selectedShareDinerIds.filter((id) =>
          unpaidShares.some((s) => s.dinerId === id),
        )
      : unpaidShares.map((s) => s.dinerId)
    : [];
  const targetSharesBasePiasters = hasSplitShares
    ? unpaidShares
        .filter((s) => activeTargetShareIds.includes(s.dinerId))
        .reduce((sum, s) => sum + s.amountPiasters, 0)
    : baseMenuTotalPiasters;

  const dueSharePiasters = isPaid
    ? (order.paidSharePiasters ?? order.totalPiasters)
    : targetSharesBasePiasters + tipPiasters;

  const hasMultipleDiners =
    new Set(
      order.items
        .map((it) => it.ownerName.trim().toLowerCase())
        .filter(Boolean),
    ).size > 1;

  const stages = [
    {
      id: "received",
      titleEn: "Received by Kitchen",
      titleAr: "وصل للمطبخ",
      descEn: "Ticket routed to each station automatically.",
      descAr: "وصل الطلب لكل محطة تحضير تلقائيا.",
    },
    {
      id: "firing",
      titleEn: "On the Fire",
      titleAr: "على النار الآن",
      descEn: "Cooking fresh to order in the kitchen.",
      descAr: "بيتحضر بالطلب في المطبخ دلوقتي.",
    },
    {
      id: "ready",
      titleEn: order.status === "served" ? "Served at Table" : "Ready to Serve",
      titleAr:
        order.status === "served" ? "اتقدم على الترابيزة" : "جاهز للتقديم",
      descEn:
        order.status === "served"
          ? "Delivered hot to your table."
          : "Plated hot and heading to your table now.",
      descAr:
        order.status === "served"
          ? "اتقدم سخن على الترابيزة. بالهنا والشفا."
          : "جاهز سخن وفي طريقه لترابيزتك دلوقتي.",
    },
  ];

  const progressPercent = stageIndex === 0 ? 22 : stageIndex === 1 ? 62 : 100;
  const orderTimestamp = formatCairoTimestamp(order.createdAtMs, isAr);

  return (
    <div
      data-print-container="true"
      className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-10 pb-14 sm:px-6 sm:pt-12 sm:pb-16"
    >
      <TrackOrderTopBar role={account?.role} isAr={isAr} />

      <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
        <section
          data-no-print="true"
          className="flex flex-col gap-6 rounded-[28px] bg-card p-6 shadow-card sm:p-8 lg:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-foreground tabular-price">
                  {isAr
                    ? `ترابيزة ${order.tableNumber}`
                    : `Table ${order.tableNumber}`}
                </span>
                <span aria-hidden="true" className="text-muted-foreground/50">
                  ·
                </span>
                {isCancelled ? (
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
                        ? `تم دفع ${paidSharesCount} من ${splitShares.length} حصص`
                        : `${paidSharesCount} of ${splitShares.length} shares paid`}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-bold text-primary-ink dark:text-primary">
                    <span className="size-2 rounded-full bg-primary" />
                    <span>
                      {isAr ? "بانتظار الكاشير" : "Awaiting Cashier"}
                    </span>
                  </span>
                )}
              </div>
              <h1 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-3xl">
                {isCancelled
                  ? isAr
                    ? "تم إلغاء الطلب قبل التحضير"
                    : "Order cancelled before kitchen fire"
                  : !isPaid
                    ? hasSplitShares
                      ? isAr
                        ? "بانتظار استكمال حصص الترابيزة"
                        : "Waiting for remaining table shares"
                      : isAr
                        ? "اعرض الكود عند الكاشير"
                        : "Show code at the cashier"
                  : order.status === "ready"
                    ? isAr
                      ? "طلبك جاهز وفي طريقه للترابيزة"
                      : "Your order is heading to your table"
                    : order.status === "served"
                      ? isAr
                        ? "اتقدم على الترابيزة"
                        : "Served to your table"
                      : order.status === "firing"
                        ? isAr
                          ? "طلبك على النار دلوقتي"
                          : "Firing fresh in the kitchen"
                        : isAr
                          ? "تم استلام طلبك في المطبخ"
                          : "Order received by kitchen"}
              </h1>
              <p className="text-xs text-muted-foreground sm:text-sm">
                {isAr
                  ? `باسم ${order.guestName} · ${orderTimestamp}`
                  : `Placed by ${order.guestName} · ${orderTimestamp}`}
              </p>
            </div>

            {isPaid || isCancelled ? (
              <bdi
                dir="ltr"
                className="text-sm font-bold text-muted-foreground tabular-price"
              >
                #{order.id}
              </bdi>
            ) : null}
          </div>

          {allergyText ? (
            <div className="flex items-start gap-2 rounded-2xl bg-primary/10 px-4 py-2.5 text-xs font-bold text-primary-ink">
              <AppIcon icon={Alert02Icon} size={15} className="mt-0.5 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {isAr
                  ? `تنبيه حساسية للمطبخ: ${allergyText}`
                  : `Kitchen allergy note: ${allergyText}`}
              </span>
            </div>
          ) : null}

          {!isPaid && !isCancelled && hasSplitShares ? (
            <div className="flex flex-col gap-3 rounded-2xl bg-primary/10 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-primary-ink dark:text-primary">
                  {isAr
                    ? `تقسيم الحساب (${paidSharesCount}/${splitShares.length} مدفوع)`
                    : `Group Split Ledger (${paidSharesCount}/${splitShares.length} paid)`}
                </span>
                <span className="inline-flex items-baseline gap-1 text-xs font-bold text-foreground tabular-price">
                  <span>{isAr ? "المتبقي:" : "Remaining:"}</span>
                  <bdi dir="ltr" className="">
                    {formatEgp(remainingSplitPiasters, locale)}
                  </bdi>
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {isAr
                  ? "المطبخ يبدأ التحضير تلقائيا بمجرد دفع كل الحصص. لو كارت حد من صحابك وقف، أي شخص يقدر يغطي حصته أو يدفع الباقي عند الكاشير."
                  : "The kitchen fires automatically once all shares clear. If a friend's card fails, anyone at the table can cover their share or settle the remainder at the cashier."}
              </p>

              <div className="flex flex-col gap-2">
                {splitShares.map((share, shareIndex) => {
                  const isMyShare = share.dinerId === dinerId;
                  return (
                    <div
                      key={`${share.dinerId}-${shareIndex}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card px-3.5 py-2.5 text-xs shadow-2xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            share.paid ? "bg-status-ready" : "bg-primary",
                          )}
                        />
                        <span
                          title={share.dinerName}
                          className="min-w-0 truncate font-bold text-foreground"
                        >
                          {share.restOfBill ? (isAr ? "باقي الحساب" : "Rest of the bill") : share.dinerName}
                        </span>
                        {isMyShare ? (
                          <span className="shrink-0 font-bold text-primary-ink">
                            {isAr ? "· أنت" : "· You"}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <bdi
                          dir="ltr"
                          className="font-bold text-foreground tabular-price"
                        >
                          {formatEgp(share.amountPiasters, locale)}
                        </bdi>
                        {share.paid ? (
                          <span className="text-xs font-bold text-status-ready">
                            {share.paidByName &&
                            share.paidByName !== share.dinerName
                              ? isAr
                                ? `دفعها ${share.paidByName}`
                                : `Covered by ${share.paidByName}`
                              : isAr
                                ? "مدفوع"
                                : "Paid"}
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="xs"
                            variant={isMyShare ? "default" : "outline"}
                            className="rounded-full"
                            onClick={() => {
                              setSelectedShareDinerIds([share.dinerId]);
                              setShowOnlineUpgrade(true);
                            }}
                          >
                            {isMyShare
                              ? isAr
                                ? "ادفع نصيبي"
                                : "Pay My Share"
                              : share.restOfBill
                                ? isAr ? "غطّيها" : "Cover"
                                : isAr ? `غطّي نصيب ${share.dinerName.slice(0, 14)}` : `Cover ${share.dinerName.slice(0, 14)}`}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {unpaidShares.length > 1 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-auto min-h-9 w-full rounded-full py-2 text-center font-bold whitespace-normal"
                  onClick={() => {
                    setSelectedShareDinerIds(
                      unpaidShares.map((s) => s.dinerId),
                    );
                    setShowOnlineUpgrade(true);
                  }}
                >
                  {isAr
                    ? `تغطية باقي الحساب بالكامل (${formatEgp(remainingSplitPiasters, "ar")})`
                    : `Cover All Remaining Balance (${formatEgp(remainingSplitPiasters, "en")})`}
                </Button>
              ) : null}
            </div>
          ) : !isPaid && !isCancelled ? (
            <div className="flex flex-col gap-2.5 rounded-2xl bg-primary/10 p-5">
              <span className="text-xs font-bold text-primary-ink dark:text-primary">
                {isAr ? "كود الكاشير" : "Cashier Code"}
              </span>
              <bdi
                dir="ltr"
                className="w-fit text-3xl font-bold tracking-tight text-foreground tabular-price sm:text-4xl"
              >
                #{order.id}
              </bdi>
              <p className="text-sm leading-relaxed text-primary-ink dark:text-primary">
                {isAr
                  ? "طلبك محجوز ويدخل المطبخ فورا بعد تأكيد الدفع عند الكاشير أو أونلاين."
                  : "Your order is held and fires to the kitchen as soon as payment clears at the counter or online."}
              </p>
            </div>
          ) : null}

          {isCancelled ? (
            <OrderRefundBanner order={order} isAr={isAr} locale={locale} />
          ) : null}

          {!isPaid && !isCancelled ? (
            <div className="flex flex-col gap-2.5 rounded-2xl bg-surface-tint p-4">
              <p className="text-xs font-normal text-muted-foreground">
                {isAr
                  ? "بمجرد تأكيد الدفع، يتحرك طلبك خلال 3 مراحل في المطبخ:"
                  : "Once payment clears, your order moves through 3 live kitchen stages:"}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-foreground">
                {stages.map((stage, idx) => (
                  <span key={stage.id} className="inline-flex items-center gap-1.5">
                    <span className="text-primary-ink tabular-price">
                      0{idx + 1}
                    </span>
                    <span>{isAr ? stage.titleAr : stage.titleEn}</span>
                    {idx < stages.length - 1 ? (
                      <span aria-hidden="true" className="ms-0.5 text-muted-foreground/45">
                        ·
                      </span>
                    ) : null}
                  </span>
                ))}
              </div>
            </div>
          ) : !isCancelled ? (
            <div className="flex flex-col gap-3">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]",
                    stageIndex === 2 ? "bg-status-ready" : "bg-primary",
                  )}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="flex flex-col gap-2.5">
                {stages.map((stage, index) => {
                  const completed =
                    index < stageIndex || (index === 2 && stageIndex === 2);
                  const active =
                    index === stageIndex && !(index === 2 && stageIndex === 2);
                  return (
                    <div
                      key={stage.id}
                      className={cn(
                        "flex items-center gap-4 rounded-2xl p-4 transition-colors",
                        active
                          ? "bg-primary/10"
                          : completed
                            ? "bg-surface-tint"
                            : "bg-surface-tint/45 opacity-55",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-2xl",
                          completed
                            ? "bg-status-ready-bg text-status-ready"
                            : active
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-muted-foreground",
                        )}
                      >
                        {completed ? (
                          <AppIcon icon={CheckmarkCircle02Icon} size={18} />
                        ) : active ? (
                          <AppIcon icon={FireIcon} size={18} />
                        ) : (
                          <AppIcon icon={Clock01Icon} size={18} />
                        )}
                      </span>

                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-bold text-foreground">
                          {isAr ? stage.titleAr : stage.titleEn}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {isAr ? stage.descAr : stage.descEn}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/menu"
                className={cn(
                  buttonVariants({ variant: "default" }),
                  "rounded-full",
                )}
              >
                {isAr ? "اطلب أطباق إضافية" : "Order More Dishes"}
              </Link>
              <Link
                to="/table"
                className={cn(
                  buttonVariants({ variant: "secondary" }),
                  "rounded-full",
                )}
              >
                {isAr ? "رجوع للترابيزة" : "Back to Table"}
              </Link>
            </div>

            {/* Discreet, intentional cancel trigger tucked away from the Pay CTA */}
            {canCancelUnpaidOrder && !confirmCancelOpen ? (
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(true)}
                className="text-xs font-normal text-muted-foreground underline-offset-4 transition-colors hover:text-destructive hover:underline"
              >
                {isAr ? "هل تريد إلغاء الطلب؟" : "Need to cancel?"}
              </button>
            ) : null}
          </div>

          {canCancelUnpaidOrder && confirmCancelOpen ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-destructive/10 px-4 py-3 text-xs">
              <span className="font-normal text-destructive">
                {isAr
                  ? `إلغاء الطلب #${order.id} قبل إرساله للمطبخ؟`
                  : `Cancel order #${order.id} before it enters the kitchen?`}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="destructive"
                  disabled={cancellingOrder}
                  className="rounded-full"
                  onClick={() => {
                    setCancellingOrder(true);
                    void (async () => {
                      try {
                        const res = await cancelOrder(order.id);
                        setConfirmCancelOpen(false);
                        if (!res.ok) {
                          toast.add({
                            type: "error",
                            title: isAr
                              ? "تعذر إلغاء الطلب"
                              : "Could not cancel order",
                            description:
                              (isAr ? res.errorAr : res.errorEn) ??
                              (isAr
                                ? "حصلت مشكلة، جرب تاني."
                                : "Something went wrong. Please try again."),
                          });
                          return;
                        }
                        toast.add({
                          type: "info",
                          title: isAr
                            ? `تم إلغاء الطلب #${order.id}`
                            : `Cancelled order #${order.id}`,
                        });
                      } finally {
                        setCancellingOrder(false);
                      }
                    })();
                  }}
                >
                  {cancellingOrder
                    ? isAr
                      ? "جاري الإلغاء..."
                      : "Cancelling..."
                    : isAr
                      ? "نعم، إلغاء الطلب"
                      : "Yes, Cancel"}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="rounded-full"
                  onClick={() => setConfirmCancelOpen(false)}
                >
                  {isAr ? "تراجع" : "Keep Order"}
                </Button>
              </div>
            </div>
          ) : null}

          <GuestSignInPrompt />
        </section>

        {/* Right: Order Receipt + Optional Online Upgrade + Authentic 1-Page Print Bill */}
        <TrackOrderReceiptCard
          order={order}
          locale={locale}
          isAr={isAr}
          backendMode={backendMode}
          account={account}
          dinerId={dinerId}
          dinerToken={activeDinerToken ?? undefined}
          trackingToken={getOrderTrackingToken(order.id)}
          activeSessionId={activeSessionId}
          authSessionToken={authSessionToken}
          menuDishes={menuDishes}
          orderTimestamp={orderTimestamp}
          allergyText={allergyText}
          hasMultipleDiners={hasMultipleDiners}
          receiptBreakdown={receiptBreakdown}
          isPaid={isPaid}
          isCancelled={isCancelled}
          hasSplitShares={hasSplitShares}
          unpaidShares={unpaidShares}
          remainingSplitPiasters={remainingSplitPiasters}
          baseMenuTotalPiasters={baseMenuTotalPiasters}
          dueSharePiasters={dueSharePiasters}
          activeTargetShareIds={activeTargetShareIds}
          payerDisplayName={payerDisplayName}
          showOnlineUpgrade={showOnlineUpgrade && !(hasSplitShares && activeTargetShareIds.length === 0)}
          upgradeTipPiasters={upgradeTipPiasters}
          onShowOnlineUpgrade={setShowOnlineUpgrade}
          onSelectShareDinerIds={setSelectedShareDinerIds}
          onChangeUpgradeTip={setUpgradeTipPiasters}
          onOpenReview={setReviewDish}
          onPayOrder={payOrder}
          onRememberTicketCode={rememberTicketCode}
          onGenerateStripeInvoice={generateStripeInvoice}
        />
      </div>

      <DishReviewsSheet
        dish={reviewDish}
        open={reviewDish !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setReviewDish(null);
          }
        }}
        locale={locale}
        dishChoices={Array.from(
          new Map(
            order.items
              .map((line) => menuDishes.find((d) => d.id === line.dishId))
              .filter((d): d is MenuDish => Boolean(d))
              .map((d) => [d.id, d]),
          ).values(),
        )}
        onSelectDish={setReviewDish}
      />
    </div>
  );
}

export const Route = createFileRoute("/track/$orderId")({
  validateSearch: (search: { readonly pay?: unknown }): { readonly pay?: string } =>
    typeof search.pay === "string" ? { pay: search.pay.slice(0, 400) } : {},
  component: TrackOrderPage,
});
