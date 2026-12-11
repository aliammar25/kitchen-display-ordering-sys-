/** Printable thermal receipt, PDF invoice trigger, and online payment upgrade card. */
import { useState } from "react";
import type {
  BackendMode,
  CheckBreakdownPiasters,
  KitchenOrder,
  PaymentChannel,
  StripeInvoiceActionResult,
  TipPercent,
  UserAccount,
} from "@/app/store/store-context";
import {
  Alert02Icon,
  AppIcon,
  ArrowUpRight01Icon,
  CheckmarkCircle02Icon,
  CreditCardIcon,
  Invoice02Icon,
  SmartPhone01Icon,
} from "@/components/icons";
import {
  CairoCheckSummaryRows,
  PaperReceiptCard,
} from "@/components/shared/PaperReceiptCard";
import { Button, buttonVariants } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "@/components/ui/toast";
import { RESTAURANT_BRAND } from "@/config/brand";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { ONLINE_PAYMENT_CHANNELS } from "@/domain/formatters";
import { formatEgp, formatOrderLinePrice } from "@/domain/money";
import {
  downloadOrderReceiptHtml,
  getChannelLabel,
} from "@/features/orders/order-receipt";
import { CancelledReceiptActions } from "@/features/orders/OrderRefundBanner";
import { StripeCheckoutPanel } from "@/features/payments/StripeCheckoutPanel";
import { isStripeConfigured } from "@/features/payments/stripe-checkout-state";
import { TreatTipPicker } from "@/features/payments/TreatTipPicker";
import { cn } from "@/lib/utils";

interface SplitShareItem {
  readonly dinerId: string;
  readonly amountPiasters: number;
}

interface TrackOrderReceiptCardProps {
  readonly order: KitchenOrder;
  readonly locale: "en" | "ar";
  readonly isAr: boolean;
  readonly backendMode: BackendMode;
  readonly account: UserAccount | null;
  readonly dinerId: string;
  readonly dinerToken?: string;
  readonly trackingToken?: string;
  readonly activeSessionId: string | null;
  readonly authSessionToken: string | null;
  readonly menuDishes: ReadonlyArray<MenuDish>;
  readonly orderTimestamp: string;
  readonly allergyText: string;
  readonly hasMultipleDiners: boolean;
  readonly receiptBreakdown: CheckBreakdownPiasters;
  readonly isPaid: boolean;
  readonly isCancelled: boolean;
  readonly hasSplitShares: boolean;
  readonly unpaidShares: ReadonlyArray<SplitShareItem>;
  readonly remainingSplitPiasters: number;
  readonly baseMenuTotalPiasters: number;
  readonly dueSharePiasters: number;
  readonly activeTargetShareIds: ReadonlyArray<string>;
  readonly payerDisplayName: string;
  readonly showOnlineUpgrade: boolean;
  readonly upgradeTipPiasters: number;
  readonly onShowOnlineUpgrade: (open: boolean) => void;
  readonly onSelectShareDinerIds: (ids: ReadonlyArray<string> | null) => void;
  readonly onChangeUpgradeTip: (tip: number) => void;
  readonly onOpenReview: (dish: MenuDish) => void;
  readonly onPayOrder: (
    orderId: string,
    channel: PaymentChannel,
    sharePiasters: number,
    tipPercent?: TipPercent,
    options?: {
      readonly tipPiasters?: number;
      readonly splitShareDinerIds?: ReadonlyArray<string>;
      readonly payerName?: string;
    },
  ) => void;
  readonly onRememberTicketCode: (
    ticketCode: string,
    trackingToken?: string,
  ) => void;
  readonly onGenerateStripeInvoice: (
    orderId: string,
    customerEmail?: string,
    auth?: {
      readonly sessionToken?: string;
      readonly dinerId?: string;
      readonly sessionId?: string;
    },
  ) => Promise<StripeInvoiceActionResult>;
}

export function TrackOrderReceiptCard({
  order,
  locale,
  isAr,
  backendMode,
  account,
  dinerId,
  dinerToken,
  trackingToken,
  activeSessionId,
  authSessionToken,
  menuDishes,
  orderTimestamp,
  allergyText,
  hasMultipleDiners,
  receiptBreakdown,
  isPaid,
  isCancelled,
  hasSplitShares,
  unpaidShares,
  remainingSplitPiasters,
  baseMenuTotalPiasters,
  dueSharePiasters,
  activeTargetShareIds,
  payerDisplayName,
  showOnlineUpgrade,
  upgradeTipPiasters,
  onShowOnlineUpgrade,
  onSelectShareDinerIds,
  onChangeUpgradeTip,
  onOpenReview,
  onPayOrder,
  onRememberTicketCode,
  onGenerateStripeInvoice,
}: TrackOrderReceiptCardProps) {
  const [selectedChannel, setSelectedChannel] =
    useState<PaymentChannel>("card");
  const [issuingInvoice, setIssuingInvoice] = useState(false);

  const handleDownloadReceipt = () => {
    downloadOrderReceiptHtml(order, locale);
    toast.add({
      type: "success",
      title: isAr ? "تم حفظ الإيصال" : "Receipt saved",
      description: isAr
        ? `تم تنزيل إيصال #${order.id} على جهازك.`
        : `Saved receipt #${order.id} to your device.`,
    });
  };

  const handleShareOrderLink = async () => {
    const shareText = [
      `${isAr ? RESTAURANT_BRAND.nameAr : RESTAURANT_BRAND.nameEn} · #${order.id} (${isAr ? "ترابيزة" : "Table"} ${order.tableNumber})`,
      ...order.items.map(
        (it) =>
          `${it.quantity}× ${isAr ? it.nameAr : it.nameEn}, ${formatOrderLinePrice(it, locale)}`,
      ),
      `${isAr ? "الإجمالي" : "Total"}: ${formatEgp(order.totalPiasters, locale)}`,
    ].join("\n");

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${RESTAURANT_BRAND.nameEn} #${order.id}`,
          text: shareText,
          url: window.location.href,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(
        `${shareText}\n${window.location.href}`,
      );
      toast.add({
        type: "success",
        title: isAr
          ? "تم نسخ رابط الطلب والإيصال"
          : "Order & receipt link copied",
        description: isAr
          ? "اللي قاعدين معاك على نفس الترابيزة يقدروا يفتحوه ويتابعوا الطلب."
          : "Anyone seated at your table can open it to follow the order.",
      });
    } catch {
      handleDownloadReceipt();
    }
  };

  const firstReviewableDish = (() => {
    for (const line of order.items) {
      const match = menuDishes.find((d) => d.id === line.dishId);
      if (match) {
        return match;
      }
    }
    return null;
  })();

  return (
    <section
      data-print-receipt="true"
      className="lg:sticky lg:top-24 lg:col-span-5 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain"
    >
      <PaperReceiptCard>
        {/* Authentic Printable Restaurant Receipt Header (Visible ONLY When Printing) */}
        <div className="hidden print:mb-4 print:flex print:flex-col print:items-center print:gap-1 print:border-b print:border-dashed print:border-black/25 print:pb-4 print:text-center">
          <img
            src="/logos/krave-logo.png"
            alt={RESTAURANT_BRAND.nameEn}
            className="size-10 object-contain"
          />
          <span className="mt-0.5 text-base font-bold tracking-tight text-black uppercase">
            {RESTAURANT_BRAND.nameEn}
          </span>
          <span className="text-xs text-black/70">
            {RESTAURANT_BRAND.locationEn} · {RESTAURANT_BRAND.phoneDisplay}
          </span>
          <span className="mt-1 text-xs text-black/80">
            {orderTimestamp}
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 pb-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/logos/krave-logo.png"
              alt=""
              aria-hidden="true"
              className="size-8 shrink-0 object-contain print:hidden"
            />
            <div>
              <span className="text-xs font-normal text-muted-foreground print:text-black/70">
                {isAr
                  ? `${RESTAURANT_BRAND.nameAr} · ترابيزة ${order.tableNumber}`
                  : `${RESTAURANT_BRAND.nameEn} · Table ${order.tableNumber}`}
              </span>
              <h2 className="text-lg font-bold text-foreground tabular-price print:text-black">
                <bdi dir="ltr">#{order.id}</bdi>
              </h2>
            </div>
          </div>
          <span className="shrink-0 text-xs font-bold text-muted-foreground print:text-black/70">
            {order.paymentMethod === "split"
              ? isAr
                ? "تقسيم بالتساوي"
                : "Split Equally"
              : order.paymentMethod === "mine"
                ? isAr
                  ? "أطباقي فقط"
                  : "My Items"
                : isAr
                  ? "فاتورة كاملة"
                  : "Full Check"}
          </span>
        </div>

        {allergyText ? (
          <div className="mb-3 flex items-start gap-1.5 rounded-2xl bg-primary/10 px-3 py-2 text-xs font-normal text-primary-ink">
            <AppIcon icon={Alert02Icon} size={13} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">
              {isAr ? `حساسية: ${allergyText}` : `Allergy: ${allergyText}`}
            </span>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 border-t border-dashed border-border py-4">
          {order.items.map((item, idx) => (
            <div
              key={`${order.id}-item-${idx}`}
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

        <CairoCheckSummaryRows breakdown={receiptBreakdown} locale={locale} />

        {/* Interactive Payment Settlement & Stripe Invoicing Section */}
        <div className="pt-3">
          {isCancelled ? (
            <CancelledReceiptActions
              order={order}
              isAr={isAr}
              locale={locale}
            />
          ) : isPaid ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-status-ready-bg px-4 py-3 text-xs">
                <div className="flex items-center gap-2 font-bold text-status-ready">
                  <AppIcon icon={CheckmarkCircle02Icon} size={17} />
                  <span>{isAr ? "تم دفع الفاتورة" : "Payment confirmed"}</span>
                </div>
                <span className="font-bold text-status-ready">
                  {getChannelLabel(order.paidChannel, isAr)} ·{" "}
                  <bdi dir="ltr" className="tabular-price">
                    {formatEgp(
                      order.paidSharePiasters ?? order.totalPiasters,
                      locale,
                    )}
                  </bdi>
                </span>
              </div>

              <div data-no-print="true" className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => window.print()}
                  className="hidden h-9 w-full justify-center rounded-full bg-secondary/75 shadow-none hover:bg-secondary sm:inline-flex"
                >
                  <AppIcon icon={Invoice02Icon} data-icon="inline-start" />
                  <span>{isAr ? "طباعة الفاتورة" : "Print Bill"}</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleDownloadReceipt}
                  className="inline-flex h-9 w-full justify-center rounded-full bg-secondary/75 shadow-none hover:bg-secondary sm:hidden"
                >
                  <AppIcon icon={Invoice02Icon} data-icon="inline-start" />
                  <span>{isAr ? "حفظ الإيصال" : "Save Receipt"}</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void handleShareOrderLink();
                  }}
                  className="h-9 w-full justify-center rounded-full bg-secondary/75 shadow-none hover:bg-secondary"
                >
                  <AppIcon icon={SmartPhone01Icon} data-icon="inline-start" />
                  <span>{isAr ? "مشاركة الطلب" : "Share Order"}</span>
                </Button>

                {backendMode !== "local" &&
                (order.stripeInvoicePdfUrl || order.stripeInvoiceUrl) ? (
                  <a
                    href={order.stripeInvoicePdfUrl || order.stripeInvoiceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      buttonVariants({ variant: "secondary", size: "sm" }),
                      "col-span-2 h-9 w-full justify-center rounded-full bg-secondary/75 shadow-none hover:bg-secondary",
                    )}
                  >
                    <AppIcon icon={Invoice02Icon} data-icon="inline-start" />
                    <span>
                      {isAr ? "تحميل الفاتورة PDF" : "Download PDF Invoice"}
                    </span>
                    <AppIcon icon={ArrowUpRight01Icon} size={13} mirrorInRtl />
                  </a>
                ) : backendMode !== "local" ? (
                  <>
                    {order.stripeReceiptUrl ? (
                      <a
                        href={order.stripeReceiptUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={cn(
                          buttonVariants({ variant: "secondary", size: "sm" }),
                          "h-9 w-full justify-center rounded-full bg-secondary/75 shadow-none hover:bg-secondary",
                        )}
                      >
                        <span>{isAr ? "إيصال الدفع" : "Stripe Receipt"}</span>
                        <AppIcon
                          icon={ArrowUpRight01Icon}
                          size={13}
                          mirrorInRtl
                        />
                      </a>
                    ) : null}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={issuingInvoice}
                      className={cn(
                        "h-9 w-full justify-center rounded-full bg-secondary/75 shadow-none hover:bg-secondary",
                        !order.stripeReceiptUrl && "col-span-2",
                      )}
                      onClick={() => {
                        setIssuingInvoice(true);
                        void (async () => {
                          try {
                            const res = await onGenerateStripeInvoice(
                              order.id,
                              account?.email,
                              {
                                sessionToken: authSessionToken ?? undefined,
                                dinerId,
                                sessionId: activeSessionId ?? undefined,
                              },
                            );
                            if (!res.ok) {
                              toast.add({
                                type: "error",
                                title: isAr
                                  ? "تعذر إصدار الفاتورة"
                                  : "Could not issue invoice",
                                description: isAr ? res.errorAr : res.errorEn,
                              });
                              return;
                            }
                            toast.add({
                              type: "success",
                              title: isAr
                                ? "فاتورة PDF جاهزة"
                                : "PDF Invoice ready",
                              description: isAr
                                ? "تقدر تحمل الفاتورة PDF دلوقتي."
                                : "Tap Download PDF Invoice below.",
                            });
                          } finally {
                            setIssuingInvoice(false);
                          }
                        })();
                      }}
                    >
                      <AppIcon icon={Invoice02Icon} data-icon="inline-start" />
                      <span>
                        {issuingInvoice
                          ? isAr
                            ? "جاري الإصدار..."
                            : "Generating..."
                          : isAr
                            ? "فاتورة PDF"
                            : "PDF Invoice"}
                      </span>
                    </Button>
                  </>
                ) : null}
              </div>

              {firstReviewableDish ? (
                <div className="pt-1 print:hidden">
                  <button
                    type="button"
                    onClick={() => onOpenReview(firstReviewableDish)}
                    className="inline-flex w-full items-center justify-between rounded-full bg-surface-tint px-4 py-2.5 text-xs font-bold text-foreground transition-[background-color,scale] duration-150 hover:bg-secondary active:scale-[0.98] motion-reduce:active:scale-100"
                  >
                    <span>
                      {isAr
                        ? "عجبك الأكل؟ قيّم أطباقك"
                        : "Enjoyed your meal? Rate your dishes"}
                    </span>
                    <AppIcon
                      icon={ArrowUpRight01Icon}
                      size={14}
                      mirrorInRtl
                      className="shrink-0 text-primary-ink"
                    />
                  </button>
                </div>
              ) : null}

              <div className="hidden print:mt-3 print:block print:border-t print:border-dashed print:border-black/25 print:pt-3 print:text-center print:text-xs print:text-black/70">
                <p className="font-bold text-black">
                  {isAr
                    ? "شكراً لزيارتك كريف, بالهنا والشفا"
                    : "Thank you for dining at Krave"}
                </p>
                <p className="mt-0.5">
                  {isAr
                    ? "الأسعار شاملة 14% ضريبة القيمة المضافة"
                    : "Prices include 14% VAT"}
                </p>
              </div>
            </div>
          ) : !showOnlineUpgrade ? (
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                variant="default"
                size="lg"
                onClick={() => {
                  if (hasSplitShares) {
                    onSelectShareDinerIds(unpaidShares.map((s) => s.dinerId));
                  }
                  onShowOnlineUpgrade(true);
                }}
                className="h-11 w-full rounded-full text-xs font-bold"
              >
                <AppIcon icon={CreditCardIcon} size={15} />
                <span>
                  {hasSplitShares
                    ? isAr
                      ? `ادفع المتبقي أونلاين (${formatEgp(remainingSplitPiasters, "ar")})`
                      : `Pay remaining online (${formatEgp(remainingSplitPiasters, "en")})`
                    : isAr
                      ? "ادفع أونلاين الآن وابدأ التحضير"
                      : "Pay online now & fire kitchen"}
                </span>
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground">
                  {hasSplitShares
                    ? isAr
                      ? `دفع ${formatEgp(dueSharePiasters, "ar")} أونلاين`
                      : `Pay ${formatEgp(dueSharePiasters, "en")} online`
                    : isAr
                      ? "ادفع أونلاين وابدأ التحضير فورا"
                      : "Pay online & fire immediately"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onShowOnlineUpgrade(false);
                    onChangeUpgradeTip(0);
                  }}
                  className="text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  {isAr ? "إغلاق" : "Close"}
                </button>
              </div>

              {!hasSplitShares ? (
                <TreatTipPicker
                  tipPiasters={upgradeTipPiasters}
                  baseAmountPiasters={baseMenuTotalPiasters}
                  onChangeTipPiasters={onChangeUpgradeTip}
                  locale={locale}
                />
              ) : null}

              {backendMode !== "local" && isStripeConfigured() ? (
                <StripeCheckoutPanel
                  mode="order"
                  existingTicketCode={order.id}
                  amountPiasters={dueSharePiasters}
                  tableNumber={order.tableNumber}
                  guestName={order.guestName}
                  guestEmail={account?.email}
                  splitMode={order.paymentMethod}
                  tipPercent={0}
                  tipPiasters={hasSplitShares ? 0 : upgradeTipPiasters}
                  splitShareDinerIds={
                    hasSplitShares ? activeTargetShareIds : undefined
                  }
                  payerName={payerDisplayName}
                  sessionToken={authSessionToken ?? undefined}
                  dinerToken={dinerToken}
                  trackingToken={trackingToken}
                  dishIds={order.items.map((item) => item.dishId)}
                  onSuccess={(result) => {
                    if (result.ticketCode) {
                      onRememberTicketCode(
                        result.ticketCode,
                        result.trackingToken,
                      );
                    }
                    onShowOnlineUpgrade(false);
                    toast.add({
                      type: "success",
                      title: hasSplitShares
                        ? isAr
                          ? `تم حجز ${formatEgp(dueSharePiasters, "ar")} على الكارت`
                          : `Held ${formatEgp(dueSharePiasters, "en")} on card`
                        : isAr
                          ? `تم دفع ${formatEgp(dueSharePiasters, "ar")}`
                          : `Paid ${formatEgp(dueSharePiasters, "en")} via Stripe`,
                      description: hasSplitShares
                        ? isAr
                          ? "تم تسجيل حصتك. بيتخصم أول ما كل الحصص تكتمل."
                          : "Your share is held and charged once every share is in."
                        : isAr
                          ? `إيصال #${order.id} مدفوع والطلب دلوقتي بيتحضر في المطبخ.`
                          : `Receipt #${order.id} paid and fired to the kitchen pass.`,
                    });
                  }}
                />
              ) : backendMode !== "local" ? (
                <div className="rounded-2xl bg-surface-tint px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                  {isAr
                    ? `الدفع الأونلاين غير مفعل حاليا في هذه البيئة. اعرض رقم التذكرة #${order.id} على الكاشير لتأكيد الدفع وإرسال الطلب للمطبخ فورا.`
                    : `Online card checkout is not configured in this environment. Show ticket #${order.id} at the cashier counter to settle and fire to the kitchen.`}
                </div>
              ) : (
                <>
                  <RadioGroup
                    aria-label={isAr ? "طريقة الدفع" : "Payment method"}
                    value={selectedChannel}
                    onValueChange={(value) => {
                      if (
                        value === "apple-pay" ||
                        value === "instapay" ||
                        value === "card"
                      ) {
                        setSelectedChannel(value);
                      }
                    }}
                    className="gap-1.5"
                  >
                    {ONLINE_PAYMENT_CHANNELS.map((ch) => {
                      const inputId = `track-pay-${ch.id}`;
                      const active = selectedChannel === ch.id;
                      return (
                        <label
                          key={ch.id}
                          htmlFor={inputId}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-2.5 rounded-2xl px-3.5 py-3 transition-[background-color,box-shadow]",
                            active
                              ? "bg-primary/[0.09] ring-2 ring-primary/75"
                              : "bg-secondary/55 hover:bg-secondary/90",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <RadioGroupItem id={inputId} value={ch.id} />
                            <span className="flex min-w-0 flex-col">
                              <span className="text-xs font-bold text-foreground">
                                {isAr ? ch.labelAr : ch.labelEn}
                              </span>
                              <span className="truncate text-xs text-muted-foreground">
                                {isAr ? ch.subAr : ch.subEn}
                              </span>
                            </span>
                          </span>
                          <AppIcon
                            icon={
                              ch.id === "instapay" || ch.id === "apple-pay"
                                ? SmartPhone01Icon
                                : CreditCardIcon
                            }
                            size={14}
                            className={
                              active
                                ? "shrink-0 text-primary"
                                : "shrink-0 text-muted-foreground"
                            }
                          />
                        </label>
                      );
                    })}
                  </RadioGroup>

                  <Button
                    type="button"
                    size="lg"
                    className="h-11 w-full rounded-full font-bold active:not-disabled:scale-[0.97]"
                    onClick={() => {
                      onPayOrder(
                        order.id,
                        selectedChannel,
                        dueSharePiasters,
                        0,
                        {
                          tipPiasters: hasSplitShares
                            ? 0
                            : upgradeTipPiasters,
                          splitShareDinerIds: hasSplitShares
                            ? activeTargetShareIds
                            : undefined,
                          payerName: payerDisplayName,
                        },
                      );
                      onShowOnlineUpgrade(false);
                      toast.add({
                        type: "success",
                        title: isAr
                          ? `تم دفع ${formatEgp(dueSharePiasters, "ar")}`
                          : `Paid ${formatEgp(dueSharePiasters, "en")} via ${getChannelLabel(selectedChannel, false)}`,
                        description: isAr
                          ? `إيصال #${order.id} تم تحديثه بنجاح.`
                          : `Receipt #${order.id} updated.`,
                      });
                    }}
                  >
                    {isAr
                      ? `ادفع ${formatEgp(dueSharePiasters, "ar")}`
                      : `Pay ${formatEgp(dueSharePiasters, "en")}`}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </PaperReceiptCard>
    </section>
  );
}
