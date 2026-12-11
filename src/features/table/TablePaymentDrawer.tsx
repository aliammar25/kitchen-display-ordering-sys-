/** Two-step smart checkout drawer for tip selection and Stripe card or cashier hold payment. */
import { useEffect, useRef } from "react";
import type { BackendMode, PaymentChannel } from "@/app/store/store-context";
import { usePaymentsBackend } from "@/data/api";
import { Alert02Icon, AppIcon, ArrowLeft02Icon, ArrowRight02Icon, Cancel01Icon } from "@/components/icons";
import { CreditCardIcon, Invoice02Icon, SmartPhone01Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { TableDiner } from "@/domain/contracts";
import { CHECKOUT_PAYMENT_CHANNELS } from "@/domain/formatters";
import { formatEgp } from "@/domain/money";
import {
  StripeCheckoutPanel,
  type StripeCartOrderItemPayload,
} from "@/features/payments/StripeCheckoutPanel";
import { TreatTipPicker } from "@/features/payments/TreatTipPicker";
import { SplitPeoplePicker } from "@/features/table/split/SplitPeoplePicker";
import { cn } from "@/lib/utils";
import { reportClientError } from "@/lib/error-monitor";

export type SplitMode = "full" | "mine" | "split";

export interface SplitModeOption {
  readonly id: SplitMode;
  readonly labelEn: string;
  readonly labelAr: string;
}

export const SPLIT_MODE_OPTIONS: ReadonlyArray<SplitModeOption> = [
  { id: "full", labelEn: "Full Check", labelAr: "الفاتورة كاملة" },
  { id: "mine", labelEn: "My Items", labelAr: "أطباقي فقط" },
  { id: "split", labelEn: "Equal Split", labelAr: "تقسيم بالتساوي" },
];

export type CheckoutDrawerPhase = "closed" | "review" | "stripe";

export interface TablePaymentDrawerProps {
  readonly phase: CheckoutDrawerPhase;
  readonly onPhaseChange: (phase: CheckoutDrawerPhase) => void;
  readonly tableNumber: string;
  readonly locale: "en" | "ar";
  readonly splitSummaryLabel: string;
  readonly splitMode: SplitMode;
  readonly splitDiners: ReadonlyArray<TableDiner>;
  readonly splitDinerIds: ReadonlyArray<string>;
  readonly onSplitDinerIdsChange: (ids: ReadonlyArray<string>) => void;
  readonly splitBillTotalPiasters: number;
  readonly baseSharePiasters: number;
  readonly tipBasePiasters: number;
  readonly paymentTotalPiasters: number;
  readonly tipPiasters: number;
  readonly onTipPiastersChange: (tipPiasters: number) => void;
  readonly paymentChannel: PaymentChannel;
  readonly onChannelChange: (channel: PaymentChannel) => void;
  readonly onConfirmPayAndSend: () => void;
  readonly submitting?: boolean;
  readonly hasUnavailableItems?: boolean;
  /** A dish in this check is waiting on its owner (or, if they left, on the payer) to keep it or not. */
  readonly awaitsKeep?: boolean;
  readonly notice?: React.ReactNode;
  readonly backendMode: BackendMode;
  readonly stripeEnabled: boolean;
  readonly guestName: string;
  readonly guestEmail?: string;
  readonly sessionId?: string;
  readonly sessionToken?: string;
  readonly dinerId: string;
  readonly dinerToken?: string;
  readonly targetDinerId?: string;
  readonly allergyAlert?: string;
  readonly stripeDishIds: ReadonlyArray<string>;
  readonly stripeItems: ReadonlyArray<StripeCartOrderItemPayload>;
  readonly onStripeSuccess: (result: {
    readonly ticketCode: string;
    readonly trackingToken?: string;
    readonly receiptUrl?: string;
  }) => void;
}

const STRIPE_MODE_OPTIONS = [
  { value: "card" as const, inputId: "pay-channel-stripe-online", icon: CreditCardIcon, labelEn: "Pay Online", labelAr: "دفع أونلاين", subEn: "Card / Apple Pay", subAr: "فيزا / Apple Pay" },
  { value: "cashier" as const, inputId: "pay-channel-stripe-cashier", icon: Invoice02Icon, labelEn: "Pay at Cashier", labelAr: "عند الكاشير", subEn: "Cash or card at counter", subAr: "كاش أو فيزا بالكاونتر" },
] as const;

type ReleaseCheckoutClaim = ReturnType<typeof usePaymentsBackend>["releaseCheckoutClaim"];

export function TablePaymentDrawer(props: TablePaymentDrawerProps) {
  return props.backendMode === "local" ? (
    <TablePaymentDrawerInner
      {...props}
      releaseCheckoutClaim={(async () => ({ ok: true })) as unknown as ReleaseCheckoutClaim}
    />
  ) : (
    <RemoteTablePaymentDrawer {...props} />
  );
}

function RemoteTablePaymentDrawer(props: TablePaymentDrawerProps) {
  const { releaseCheckoutClaim } = usePaymentsBackend();
  return <TablePaymentDrawerInner {...props} releaseCheckoutClaim={releaseCheckoutClaim} />;
}

function TablePaymentDrawerInner(
  props: TablePaymentDrawerProps & { readonly releaseCheckoutClaim: ReleaseCheckoutClaim },
) {
  const {
    phase,
    onPhaseChange,
    tableNumber,
    locale,
    splitSummaryLabel,
    splitMode,
    baseSharePiasters,
    paymentTotalPiasters,
    tipPiasters,
    onTipPiastersChange,
    paymentChannel,
    onChannelChange,
    onConfirmPayAndSend,
    submitting = false,
    hasUnavailableItems = false,
    awaitsKeep = false,
    backendMode,
    stripeEnabled,
  } = props;
  const isAr = locale === "ar";
  const { releaseCheckoutClaim } = props;
  const activePiRef = useRef<string | null>(null);
  const releaseActiveClaim = () => {
    const piId = activePiRef.current;
    if (!piId) {
      return;
    }
    activePiRef.current = null;
    void releaseCheckoutClaim({ paymentIntentId: piId, sessionToken: props.sessionToken, dinerToken: props.dinerToken }).catch((error: unknown) => {
      void reportClientError(error);
    });
  };
  const open = phase !== "closed";
  const remoteNoStripe = backendMode !== "local" && !stripeEnabled;
  const effectiveChannel: PaymentChannel = remoteNoStripe ? "cashier" : paymentChannel;
  const isOnlineStripe = stripeEnabled && effectiveChannel !== "cashier";
  const blocked = hasUnavailableItems || awaitsKeep;
  const showStripeForm = isOnlineStripe && phase === "stripe" && !blocked;
  const formattedTotal = formatEgp(paymentTotalPiasters, locale);
  const selectedStripeChannel = effectiveChannel === "cashier" ? "cashier" : "card";

  useEffect(() => {
    if (remoteNoStripe && paymentChannel !== "cashier") {
      onChannelChange("cashier");
    }
  }, [remoteNoStripe, onChannelChange, paymentChannel]);

  useEffect(() => {
    if (blocked && phase === "stripe") {
      onPhaseChange("review");
    }
  }, [blocked, onPhaseChange, phase]);

  const ctaLabel =
    effectiveChannel === "cashier"
      ? isAr ? `إصدار كود الكاشير · ${formattedTotal}` : `Generate Cashier Code · ${formattedTotal}`
      : isOnlineStripe
        ? isAr ? `متابعة للدفع · ${formattedTotal}` : `Continue to Payment · ${formattedTotal}`
        : isAr ? `ادفع وأرسل للمطبخ · ${formattedTotal}` : `Pay & Send · ${formattedTotal}`;

  return (
    <Drawer
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          releaseActiveClaim();
        }
        onPhaseChange(nextOpen ? "review" : "closed");
      }}
      showSwipeHandle={false}
      swipeDirection="down"
    >
      <DrawerContent className="rounded-[28px] sm:rounded-[32px] md:data-[swipe-axis=y]:max-w-[440px]">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] bg-card sm:rounded-[32px]">
          <DrawerHeader className="px-5 pt-5 pb-3 text-start">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {showStripeForm ? (
                  <button
                    type="button"
                    aria-label={isAr ? "رجوع لتعديل الإكرامية أو طريقة الدفع" : "Back to tip and payment method"}
                    onClick={() => {
                      releaseActiveClaim();
                      onPhaseChange("review");
                    }}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary/75 text-foreground transition-colors duration-150 hover:bg-secondary active:scale-[0.96]"
                  >
                    <AppIcon icon={ArrowLeft02Icon} size={16} mirrorInRtl />
                  </button>
                ) : null}

                <div className="min-w-0 flex-1">
                  <DrawerTitle className="truncate text-lg font-bold tracking-tight text-foreground">
                    {showStripeForm
                      ? isAr ? `بطاقة الدفع · ترابيزة ${tableNumber}` : `Card Payment · Table ${tableNumber}`
                      : isAr ? `الدفع · ترابيزة ${tableNumber}` : `Checkout · Table ${tableNumber}`}
                  </DrawerTitle>
                  <DrawerDescription className="mt-0.5 truncate text-xs text-muted-foreground">
                    {showStripeForm && tipPiasters > 0
                      ? isAr ? `${splitSummaryLabel} · شامل +${formatEgp(tipPiasters, "ar")} إكرامية` : `${splitSummaryLabel} · Incl. +${formatEgp(tipPiasters, "en")} tip`
                      : splitSummaryLabel}
                  </DrawerDescription>
                </div>
              </div>

              <DrawerClose
                render={
                  <button
                    type="button"
                    aria-label={isAr ? "إغلاق" : "Close"}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary/75 text-foreground transition-colors duration-150 hover:bg-secondary active:scale-[0.96]"
                  />
                }
              >
                <AppIcon icon={Cancel01Icon} size={17} />
              </DrawerClose>
            </div>
          </DrawerHeader>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 py-5">
            
              {showStripeForm ? (
                <div
                  key="checkout-step-stripe"
                  
                  
                  
                  
                  className="flex flex-col gap-3"
                >
                  <StripeCheckoutPanel
                    mode="cart"
                    amountPiasters={paymentTotalPiasters}
                    tableNumber={tableNumber}
                    guestName={props.guestName}
                    guestEmail={props.guestEmail}
                    splitMode={splitMode}
                    splitDinerIds={splitMode === "split" ? props.splitDinerIds : undefined}
                    tipPercent={0}
                    tipPiasters={tipPiasters}
                    dishIds={props.stripeDishIds}
                    sessionId={props.sessionId}
                    sessionToken={props.sessionToken}
                    dinerId={props.dinerId}
                    dinerToken={props.dinerToken}
                    targetDinerId={props.targetDinerId}
                    allergyAlert={props.allergyAlert}
                    items={props.stripeItems}
                    onIntentReady={(piId) => {
                      activePiRef.current = piId;
                    }}
                    onSuccess={(result) => {
                      activePiRef.current = null;
                      props.onStripeSuccess(result);
                    }}
                  />
                </div>
              ) : (
                <div
                  key="checkout-step-review"
                  
                  
                  
                  
                  className="flex flex-col gap-5"
                >
                  <TreatTipPicker
                    tipPiasters={tipPiasters}
                    baseAmountPiasters={props.tipBasePiasters}
                    onChangeTipPiasters={onTipPiastersChange}
                    locale={locale}
                    captionEn={splitMode === "split" ? "Table tip (optional, split equally)" : undefined}
                    captionAr={splitMode === "split" ? "إكرامية الترابيزة (اختياري، تُقسَّم بالتساوي)" : undefined}
                  />
                  {splitMode === "split" ? (
                    <SplitPeoplePicker diners={props.splitDiners} payerDinerId={props.dinerId} selectedIds={props.splitDinerIds} onChange={props.onSplitDinerIdsChange} locale={locale} totalPiasters={props.splitBillTotalPiasters} />
                  ) : null}

                  <div className="flex flex-col gap-2.5">
                    <span id="table-payment-method-label" className="text-xs font-bold text-foreground">
                      {isAr ? "طريقة الدفع" : "Payment Method"}
                    </span>

                    {stripeEnabled ? (
                      <RadioGroup
                        aria-labelledby="table-payment-method-label"
                        value={selectedStripeChannel}
                        onValueChange={(value) =>
                          onChannelChange(value === "cashier" ? "cashier" : "card")
                        }
                        className="flex flex-col gap-2"
                      >
                        {STRIPE_MODE_OPTIONS.map((opt) => {
                          const selected = selectedStripeChannel === opt.value;
                          return (
                            <label
                              key={opt.value}
                              htmlFor={opt.inputId}
                              className={cn(
                                "flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 py-3 transition-[background-color,box-shadow] duration-150",
                                selected
                                  ? "bg-primary/[0.09] ring-2 ring-primary/75"
                                  : "bg-secondary/55 hover:bg-secondary/90",
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-3">
                                <span
                                  className={cn(
                                    "flex size-9 shrink-0 items-center justify-center rounded-2xl transition-colors",
                                    selected
                                      ? "bg-primary/15 text-primary"
                                      : "bg-raised/90 text-muted-foreground",
                                  )}
                                >
                                  <AppIcon icon={opt.icon} size={17} />
                                </span>
                                <span className="flex min-w-0 flex-col gap-0.5">
                                  <span className="text-sm font-bold leading-tight text-foreground">
                                    {isAr ? opt.labelAr : opt.labelEn}
                                  </span>
                                  <span className="text-xs leading-snug text-muted-foreground">
                                    {isAr ? opt.subAr : opt.subEn}
                                  </span>
                                </span>
                              </span>
                              <RadioGroupItem id={opt.inputId} value={opt.value} className="shrink-0" />
                            </label>
                          );
                        })}
                      </RadioGroup>
                    ) : remoteNoStripe ? (
                      <div className="flex items-start gap-3 rounded-2xl bg-primary/[0.08] p-3.5">
                        <AppIcon icon={Invoice02Icon} size={16} className="mt-0.5 shrink-0 text-primary" />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-xs font-bold text-foreground">
                            {isAr ? "الدفع عند الكاشير" : "Pay at Cashier"}
                          </span>
                          <span className="text-xs leading-snug text-muted-foreground">
                            {isAr
                              ? "ادفع كاش أو فيزا عند الكاونتر ليبدأ المطبخ التحضير فورا."
                              : "Settle by cash or card at the counter to fire your order."}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <RadioGroup
                        aria-labelledby="table-payment-method-label"
                        value={effectiveChannel}
                        onValueChange={(value) => {
                          if (value === "apple-pay" || value === "instapay" || value === "card" || value === "cashier") {
                            onChannelChange(value);
                          }
                        }}
                        className="flex flex-col gap-2"
                      >
                        {CHECKOUT_PAYMENT_CHANNELS.map((channel) => {
                          const inputId = `pay-channel-${channel.id}`;
                          const selected = effectiveChannel === channel.id;
                          return (
                            <label
                              key={channel.id}
                              htmlFor={inputId}
                              className={cn(
                                "flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 py-3 transition-[background-color,box-shadow] duration-150",
                                selected
                                  ? "bg-primary/[0.09] ring-2 ring-primary/75"
                                  : "bg-secondary/55 hover:bg-secondary/90",
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-3">
                                <AppIcon
                                  icon={
                                    channel.id === "apple-pay" || channel.id === "instapay"
                                      ? SmartPhone01Icon
                                      : channel.id === "cashier"
                                        ? Invoice02Icon
                                        : CreditCardIcon
                                  }
                                  size={16}
                                  className={selected ? "shrink-0 text-primary" : "shrink-0 text-muted-foreground"}
                                />
                                <span className="flex min-w-0 flex-col">
                                  <span className="text-sm font-bold text-foreground">
                                    {isAr ? channel.labelAr : channel.labelEn}
                                  </span>
                                  <span className="text-xs leading-snug text-muted-foreground">
                                    {isAr ? channel.subAr : channel.subEn}
                                  </span>
                                </span>
                              </span>
                              <RadioGroupItem id={inputId} value={channel.id} className="shrink-0" />
                            </label>
                          );
                        })}
                      </RadioGroup>
                    )}

                    {effectiveChannel === "cashier" ? (
                      <div className="flex items-start gap-2 rounded-2xl bg-primary/10 px-3.5 py-2.5 text-xs text-primary-ink dark:text-primary">
                        <AppIcon icon={Alert02Icon} size={15} className="mt-0.5 shrink-0 text-primary-ink dark:text-primary" />
                        <span className="min-w-0 leading-relaxed">
                          {isAr
                            ? "سيصدر كود كاشير لطلبك ويبدأ المطبخ التحضير فور تأكيد الدفع عند الكاونتر."
                            : "We will issue a cashier code for your table and fire your order the moment counter payment clears."}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            
          </div>

          {showStripeForm ? null : (
            <DrawerFooter className="gap-3 bg-surface-tint/65 px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
              <div className="flex flex-col gap-1.5 text-xs">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>
                    {splitMode === "full"
                      ? isAr ? "الإجمالي (شامل 14% ضريبة)" : "Check (incl. 14% VAT)"
                      : isAr ? "نصيبك (شامل 14% ضريبة)" : "Your share (incl. 14% VAT)"}
                  </span>
                  <bdi dir="ltr" className="font-normal text-foreground tabular-price">
                    {formatEgp(baseSharePiasters, locale)}
                  </bdi>
                </div>

                {paymentTotalPiasters > baseSharePiasters ? (
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>
                      {splitMode === "split"
                        ? isAr ? "نصيبك من الإكرامية" : "Your tip share"
                        : isAr ? "الإكرامية" : "Tip"}
                    </span>
                    <bdi dir="ltr" className="font-normal text-primary-ink tabular-price">
                      +{formatEgp(paymentTotalPiasters - baseSharePiasters, locale)}
                    </bdi>
                  </div>
                ) : null}

                <div className="flex items-baseline justify-between pt-1.5 text-sm font-bold text-foreground">
                  <span>{isAr ? "المطلوب دفعه" : "Total"}</span>
                  <span className="inline-flex items-baseline gap-1">
                    <bdi dir="ltr" className="text-base font-bold tabular-price">
                      {(paymentTotalPiasters / 100).toLocaleString("en-EG")}
                    </bdi>
                    <span className="text-xs font-bold text-muted-foreground">
                      {isAr ? "ج.م" : "EGP"}
                    </span>
                  </span>
                </div>
              </div>

              {props.notice}
              {blocked && !props.notice ? (
                <div role="alert" className="flex items-start gap-2 rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
                  <AppIcon icon={Alert02Icon} size={15} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 leading-snug">
                    {hasUnavailableItems
                      ? isAr ? "أحد الأصناف في هذه الفاتورة نفدت كميته. أغلق الدفع واحذفه للمتابعة." : "An item in this check just sold out. Close checkout and remove it to continue."
                      : isAr ? "في طبق في السلة مستني صاحبه يقرر يخليه ولا يشيله (3 دقايق بالكتير)." : "A dish in the bag is waiting on its owner to keep it or let it go (3 minutes at most)."}
                  </span>
                </div>
              ) : null}

              <Button
                type="button"
                size="lg"
                disabled={paymentTotalPiasters <= 0 || submitting || blocked || (splitMode === "split" && props.splitDinerIds.length < 2)}
                onClick={() => (isOnlineStripe ? onPhaseChange("stripe") : onConfirmPayAndSend())}
                className="h-12 w-full rounded-full text-sm font-bold active:scale-[0.98]"
              >
                <span>
                  {hasUnavailableItems
                    ? isAr ? "أزل الأصناف غير المتاحة أولاً" : "Remove unavailable items first"
                    : awaitsKeep
                    ? isAr ? "مستنيين صاحب الطبق" : "Waiting on the dish's owner"
                    : submitting
                      ? isAr ? "جاري الإرسال..." : "Sending..."
                      : ctaLabel}
                </span>
                {!submitting && !blocked ? (
                  <AppIcon icon={ArrowRight02Icon} data-icon="inline-end" mirrorInRtl />
                ) : null}
              </Button>
            </DrawerFooter>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
