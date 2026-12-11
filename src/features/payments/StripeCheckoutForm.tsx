/** Stripe PaymentElement form for a prepared PaymentIntent (extracted from StripeCheckoutPanel). */
import { PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  Alert02Icon,
  AppIcon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  LockIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCheckoutReturnStatus, usePaymentsBackend } from "@/data/api";
import { reportClientError } from "@/lib/error-monitor";
import { formatEgp } from "@/domain/money";
import type { StripeCheckoutPanelProps } from "@/features/payments/StripeCheckoutPanel";
import {
  isStripeConfirmReadyForFinalize,
  type CardSubmitState,
} from "@/features/payments/stripe-checkout-state";

export interface InnerStripeFormProps {
  readonly checkout: StripeCheckoutPanelProps;
  readonly paymentIntentId: string;
  readonly clientSecret: string;
  readonly resolvedAmountPiasters: number;
}

export function StripeCheckoutForm({
  checkout,
  paymentIntentId,
  clientSecret,
  resolvedAmountPiasters,
}: InnerStripeFormProps) {
  const {
    tableNumber,
    guestName,
    guestEmail,
    splitMode,
    tipPercent,
    tipPiasters,
    existingTicketCode,
    sessionId,
    sessionToken,
    dinerId,
    dinerToken,
    targetDinerId,
    splitShareDinerIds,
    payerName,
    allergyAlert,
    items,
    onSuccess,
  } = checkout;
  const stripe = useStripe();
  const elements = useElements();
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const navigate = useNavigate();
  const {
    finalizeStripePayment: aFinalize,
    renewCheckoutClaim: mRenewClaim,
    releaseCheckoutClaim: mReleaseClaim,
  } = usePaymentsBackend();

  const [formState, setFormState] = useState<CardSubmitState>({
    status: "mounting",
  });
  const liveSuccessFiredRef = useRef(false);
  const [recheckAttempt, setRecheckAttempt] = useState(0);
  const [capturingSlowAttempt, setCapturingSlowAttempt] = useState(-1);
  const [rechecking, setRechecking] = useState(false);

  const capturingLiveStatus = useCheckoutReturnStatus(
    formState.status === "capturing" ? paymentIntentId : "",
    { clientSecret, sessionToken, dinerToken },
  );
  const derivedState: CardSubmitState =
    formState.status === "capturing" && capturingLiveStatus?.status === "fulfilled" && capturingLiveStatus.ticketCode
      ? { status: "succeeded" }
      : formState.status === "capturing" && capturingLiveStatus?.status === "hold_released"
        ? {
            status: "hold_released",
            message: isAr
              ? "فكّينا الحجز على كارتك، ومفيش أي مبلغ اتخصم."
              : "Your card hold was released and you were not charged.",
          }
        : formState;

  const submitting =
    derivedState.status === "submitting" || derivedState.status === "capturing";
  const isFinalized =
    derivedState.status === "succeeded" ||
    derivedState.status === "refunded" ||
    derivedState.status === "hold_released";
  const capturingSlow =
    derivedState.status === "capturing" && capturingSlowAttempt === recheckAttempt;
  const refundMessage = derivedState.status === "refunded" ? derivedState.message : null;
  const holdReleasedMessage =
    derivedState.status === "hold_released" ? derivedState.message : null;
  const capturingMessage =
    derivedState.status === "capturing" ? derivedState.message : null;
  const elementReady = derivedState.status !== "mounting";
  const paymentError = derivedState.status === "ready" ? derivedState.error : null;

  useEffect(() => {
    if (formState.status !== "capturing") {
      return;
    }
    const timerId = window.setTimeout(() => {
      setCapturingSlowAttempt(recheckAttempt);
    }, 20_000);
    return () => window.clearTimeout(timerId);
  }, [formState.status, recheckAttempt]);

  useEffect(() => {
    if (checkout.mode !== "cart" || isFinalized) {
      return;
    }
    const intervalId = window.setInterval(() => {
      void mRenewClaim({
        paymentIntentId,
        sessionToken,
        dinerToken,
      }).catch((error: unknown) => {
        void reportClientError(error);
      });
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, [checkout.mode, dinerToken, isFinalized, mRenewClaim, paymentIntentId, sessionToken]);

  useEffect(() => {
    if (
      formState.status !== "capturing" ||
      liveSuccessFiredRef.current ||
      capturingLiveStatus?.status !== "fulfilled" ||
      !capturingLiveStatus.ticketCode
    ) {
      return;
    }
    liveSuccessFiredRef.current = true;
    onSuccess({
      ticketCode: capturingLiveStatus.ticketCode,
      trackingToken: capturingLiveStatus.trackingToken,
      stripeReceiptUrl: capturingLiveStatus.stripeReceiptUrl,
    });
  }, [capturingLiveStatus, formState.status, onSuccess]);

  const buildFinalizeArgs = (resolvedPiId: string) => ({
    paymentIntentId: resolvedPiId,
    clientSecret,
    existingTicketCode,
    sessionId,
    sessionToken,
    dinerId,
    dinerToken,
    targetDinerId,
    splitShareDinerIds,
    payerName,
    tableNumber,
    guestName,
    allergyAlert,
    tipPercent,
    tipPiasters,
    paymentMethod: splitMode,
    items: existingTicketCode ? undefined : items,
  });

  const settleVerified = (
    verified: Awaited<ReturnType<typeof aFinalize>>,
    capturingFallback: string,
  ): boolean => {
    if (verified.ok && verified.ticketCode) {
      if (!liveSuccessFiredRef.current) {
        liveSuccessFiredRef.current = true;
        setFormState({ status: "succeeded" });
        onSuccess({
          ticketCode: verified.ticketCode,
          trackingToken: verified.trackingToken,
          stripeReceiptUrl: verified.stripeReceiptUrl,
        });
      }
      return true;
    }
    if (!verified.ok && verified.holdReleased) {
      setFormState({ status: "hold_released", message: (isAr ? verified.errorAr : verified.errorEn) || "" });
      return true;
    }
    if (!verified.ok && verified.refunded) {
      setFormState({ status: "refunded", message: (isAr ? verified.errorAr : verified.errorEn) || "" });
      return true;
    }
    if (!verified.ok && verified.capturing) {
      setCapturingSlowAttempt(-1);
      setFormState({ status: "capturing", message: (isAr ? verified.errorAr : verified.errorEn) || capturingFallback });
      return true;
    }
    return false;
  };

  const handleRecheck = async () => {
    if (rechecking || formState.status !== "capturing") {
      return;
    }
    setRechecking(true);
    try {
      const verified = await aFinalize(buildFinalizeArgs(paymentIntentId));
      settleVerified(verified, capturingMessage ?? "");
    } catch (error) {
      void reportClientError(error);
    } finally {
      setRechecking(false);
      setRecheckAttempt((prev) => prev + 1);
    }
  };

  const handleBackToTable = () => {
    if (checkout.mode === "cart") {
      void mReleaseClaim({ paymentIntentId, sessionToken, dinerToken }).catch(
        (error: unknown) => {
          void reportClientError(error);
        },
      );
    }
    void navigate({ to: "/table" });
  };

  const handlePay = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stripe || !elements || !elementReady || submitting || isFinalized) {
      return;
    }

    setFormState({ status: "submitting" });

    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: {
          return_url: `${window.location.origin}/checkout/return`,
          payment_method_data: {
            billing_details: {
              name: guestName.trim() || "Krave Guest",
              email: guestEmail?.trim() || undefined,
              address: {
                country: "EG",
                postal_code: "",
              },
            },
          },
        },
      });

      if (error) {
        const stripeMessage =
          error.type === "card_error" || error.type === "validation_error"
            ? error.message
            : undefined;
        setFormState({
          status: "ready",
          error:
            stripeMessage ||
            (isAr
              ? "مقدرناش نكمّل الدفع. راجع بيانات الكارت وجرّب تاني."
              : "Payment could not be completed. Check your card details and try again."),
        });
        return;
      }

      if (paymentIntent?.status === "processing") {
        setFormState({
          status: "ready",
          error: isAr
            ? "الدفع لسه بيتم عند البنك. راجع صفحة متابعة طلبك بعد شوية."
            : "Payment is still processing with your bank. Check your order tracker in a few moments.",
        });
        return;
      }

      if (!paymentIntent || !isStripeConfirmReadyForFinalize(paymentIntent.status)) {
        setFormState({
          status: "ready",
          error: isAr
            ? "التحقق من الكارت ماكملش. جرّب تاني."
            : "Card verification was not completed. Please try again.",
        });
        return;
      }

      const verified = await aFinalize(
        buildFinalizeArgs(paymentIntent.id || paymentIntentId),
      );

      const settled = settleVerified(
        verified,
        isAr ? "بنأكّد الدفع مع المطبخ..." : "Confirming payment with the kitchen...",
      );
      if (settled) {
        return;
      }

      if (!verified.ok || !verified.ticketCode) {
        setFormState({
          status: "ready",
          error:
            (isAr ? verified.errorAr : verified.errorEn) ||
            (isAr
              ? "مقدرناش نأكّد طلبك بعد الدفع."
              : "Could not finalize order after payment."),
        });
        return;
      }

    } catch (error) {
      void reportClientError(error);
      setFormState({
        status: "ready",
        error: isAr
          ? "حصلت مشكلة وإحنا بنأكّد الدفع. جرّب تاني."
          : "Could not confirm payment. Please try again.",
      });
    }
  };

  return (
    <form
      onSubmit={(event) => {
        void handlePay(event);
      }}
      className="flex flex-col gap-4"
    >
      <div className="relative min-h-[180px]">
        {!elementReady ? (
          <div className="flex flex-col gap-3 py-1">
            <Skeleton className="h-11 w-full rounded-2xl" />
            <div className="grid grid-cols-2 gap-2.5">
              <Skeleton className="h-11 w-full rounded-2xl" />
              <Skeleton className="h-11 w-full rounded-2xl" />
            </div>
            <Skeleton className="h-4 w-2/3 rounded-md" />
          </div>
        ) : null}

        <div className={elementReady ? "block" : "sr-only"}>
          <PaymentElement
            onReady={() =>
              setFormState((prev) =>
                prev.status === "mounting"
                  ? { status: "ready", error: null }
                  : prev,
              )
            }
            options={{
              layout: "tabs",
              wallets: {
                link: "never",
              },
              fields: {
                billingDetails: {
                  address: {
                    country: "never",
                    postalCode: "never",
                  },
                },
              },
            }}
          />
        </div>
      </div>

      {holdReleasedMessage !== null ? (
        <div role="status" className="flex flex-col gap-1 rounded-2xl bg-primary/[0.08] px-3.5 py-2.5 text-xs text-foreground">
          <span className="font-bold">
            {isAr ? "مفيش أي مبلغ اتخصم" : "Card was not charged"}
          </span>
          <span className="leading-relaxed">
            {holdReleasedMessage ||
              (isAr
                ? "فكّينا الحجز على كارتك، ومفيش أي مبلغ اتخصم. ارجع للترابيزة وجرّب تاني."
                : "Your hold was released and you were not charged. Close checkout and return to the table.")}
          </span>
        </div>
      ) : null}

      {capturingMessage !== null ? (
        <div role="status" className="flex flex-col gap-1 rounded-2xl bg-surface-tint px-3.5 py-2.5 text-xs text-foreground">
          <span className="font-bold">
            {isAr ? "بنأكّد طلبك" : "Confirming your order"}
          </span>
          <span className="leading-relaxed">{capturingMessage}</span>
          {capturingSlow ? (
            <span className="mt-2 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={rechecking}
                onClick={() => {
                  void handleRecheck();
                }}
                className="rounded-full font-bold"
              >
                {rechecking
                  ? isAr
                    ? "بنراجع تاني..."
                    : "Checking again..."
                  : isAr
                    ? "جرّب تاني"
                    : "Check again"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={rechecking}
                onClick={handleBackToTable}
                className="rounded-full font-bold"
              >
                {isAr ? "رجوع للترابيزة" : "Back to table"}
              </Button>
            </span>
          ) : null}
        </div>
      ) : null}

      {refundMessage !== null ? (
        <div role="status" className="flex flex-col gap-1 rounded-2xl bg-primary/[0.08] px-3.5 py-2.5 text-xs text-foreground">
          <span className="font-bold">{isAr ? "بدأنا نرجّعلك المبلغ على طول" : "Automatic refund initiated"}</span>
          <span className="leading-relaxed">
            {refundMessage ||
              (isAr ? "الفلوس هترجع على كارتك. اقفل الدفع وارجع للترابيزة." : "The money is going back to your card. Close checkout and head back to the table.")}
          </span>
        </div>
      ) : null}

      {paymentError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs font-normal text-destructive"
        >
          <AppIcon icon={Alert02Icon} size={15} className="mt-0.5 shrink-0" />
          <span className="min-w-0 break-words leading-relaxed">
            {paymentError}
          </span>
        </div>
      ) : null}

      <Button
        type="submit"
        size="lg"
        disabled={!stripe || !elements || !elementReady || submitting || isFinalized}
        className="h-12 w-full rounded-full text-sm font-bold active:scale-[0.98]"
      >
        <AppIcon icon={CheckmarkCircle02Icon} data-icon="inline-start" />
        <span>
          {submitting
            ? isAr
              ? "بنأكّد الدفع..."
              : "Confirming payment..."
            : splitMode === "split" || (splitShareDinerIds && splitShareDinerIds.length > 0)
              ? isAr
                ? `احجز ${formatEgp(resolvedAmountPiasters, "ar")} على الكارت`
                : `Hold ${formatEgp(resolvedAmountPiasters, "en")} on Card`
              : isAr
                ? `ادفع ${formatEgp(resolvedAmountPiasters, "ar")} وأرسل للمطبخ`
                : `Pay ${formatEgp(resolvedAmountPiasters, "en")} & Send to Kitchen`}
        </span>
        <AppIcon
          icon={ArrowRight02Icon}
          data-icon="inline-end"
          mirrorInRtl
          className={submitting ? "opacity-0" : undefined}
        />
      </Button>

      <div className="flex items-center justify-start gap-1.5 px-1 pb-1 text-xs font-normal text-muted-foreground/80">
        <AppIcon icon={LockIcon} size={12} className="shrink-0" />
        <span>
          {isAr
            ? "دفع آمن ومشفّر عن طريق Stripe"
            : "Secured & encrypted via Stripe"}
        </span>
      </div>
    </form>
  );
}
