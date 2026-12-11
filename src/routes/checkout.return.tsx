/** Stripe Checkout Return Handler (`/checkout/return`). */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  Alert02Icon,
  AppIcon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  CreditCardIcon,
} from "@/components/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { KitchenLoader } from "@/components/shared/KitchenLoader";
import {
  useBackendMode,
  useCheckoutReturnStatus,
  usePaymentsBackend,
} from "@/data/api";
import { cn } from "@/lib/utils";
import { holdReleaseReasonCopy } from "@/features/payments/stripe-checkout-state";

interface CheckoutReturnSearch {
  readonly payment_intent?: string;
  readonly payment_intent_client_secret?: string;
  readonly redirect_status?: string;
}

function RemoteCheckoutReturnHandler({
  paymentIntentId,
  clientSecret,
  redirectStatus,
}: {
  readonly paymentIntentId: string;
  readonly clientSecret?: string;
  readonly redirectStatus?: string;
}) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const navigate = useNavigate();
  const { authSessionToken, activeDinerToken, dinerId, rememberTicketCode } =
    useKraveStore();
  const { finalizeStripePayment } = usePaymentsBackend();
  const liveStatus = useCheckoutReturnStatus(paymentIntentId, {
    clientSecret,
    sessionToken: authSessionToken ?? undefined,
    dinerToken: activeDinerToken ?? undefined,
  });

  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const [holdReleasedNotice, setHoldReleasedNotice] = useState<string | null>(null);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);
  const [resolvedTicket, setResolvedTicket] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [pendingSlowForRetry, setPendingSlowForRetry] = useState(-1);
  const finalizedAttemptRef = useRef(-1);
  const redirectedRef = useRef(false);

  const normalizedRedirect = redirectStatus?.trim().toLowerCase();
  const isRedirectFailed = normalizedRedirect === "failed";
  const isRedirectCanceled = normalizedRedirect === "canceled";
  const isRedirectTerminalFailure = isRedirectFailed || isRedirectCanceled;

  useEffect(() => {
    if (finalizedAttemptRef.current === retryCount) {
      return;
    }
    finalizedAttemptRef.current = retryCount;
    void (async () => {
      try {
        const res = await finalizeStripePayment({
          paymentIntentId,
          clientSecret,
          redirectStatus: normalizedRedirect,
          sessionToken: authSessionToken ?? undefined,
          dinerId,
          dinerToken: activeDinerToken ?? undefined,
        });
        if (res.ok && res.ticketCode) {
          rememberTicketCode(res.ticketCode, res.trackingToken);
          setResolvedTicket(res.ticketCode);
          return;
        }
        if (res.holdReleased) {
          setHoldReleasedNotice(
            (isAr ? res.errorAr : res.errorEn) ||
              holdReleaseReasonCopy(undefined, isAr),
          );
          return;
        }
        if (res.capturing) {
          return;
        }
        if (res.refunded) {
          setRefundNotice(
            (isAr ? res.errorAr : res.errorEn) ||
              (isAr
                ? "بدأنا نرجّعلك المبلغ على كارتك على طول."
                : "An automatic refund has been initiated to your card."),
          );
          return;
        }
        if (!isRedirectTerminalFailure) {
          setFinalizeError(
            (isAr ? res.errorAr : res.errorEn) ||
              (isAr
                ? "مقدرناش نأكّد حالة الدفع على طول. راجع شاشة متابعة طلباتك."
                : "Could not confirm payment status automatically. Check your order tracker."),
          );
        }
      } catch {
        if (!isRedirectTerminalFailure) {
          setFinalizeError(
            isAr
              ? "حصلت مشكلة مؤقتة في النت. لو الكارت اتخصم، طلبك هيتأكّد على طول."
              : "Temporary connection issue. If your card was charged, our webhook will reconcile your order automatically.",
          );
        }
      }
    })();
  }, [
    activeDinerToken,
    authSessionToken,
    clientSecret,
    dinerId,
    finalizeStripePayment,
    isAr,
    isRedirectTerminalFailure,
    normalizedRedirect,
    paymentIntentId,
    rememberTicketCode,
    retryCount,
  ]);

  const effectiveTicket =
    resolvedTicket ??
    (liveStatus?.status === "fulfilled" ? liveStatus.ticketCode : undefined);

  useEffect(() => {
    if (!effectiveTicket || redirectedRef.current) {
      return;
    }
    redirectedRef.current = true;
    if (liveStatus?.status === "fulfilled" && liveStatus.ticketCode) {
      rememberTicketCode(liveStatus.ticketCode, liveStatus.trackingToken);
    }
    const timer = window.setTimeout(() => {
      void navigate({
        to: "/track/$orderId",
        params: { orderId: effectiveTicket },
        replace: true,
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [effectiveTicket, liveStatus, navigate, rememberTicketCode]);

  type ReturnPhase =
    | "fulfilled"
    | "hold_released"
    | "refunded"
    | "canceled"
    | "failed"
    | "error"
    | "pending";

  const phase: ReturnPhase = effectiveTicket
    ? "fulfilled"
    : Boolean(holdReleasedNotice) || liveStatus?.status === "hold_released"
      ? "hold_released"
      : Boolean(refundNotice) ||
          liveStatus?.status === "needs_refund" ||
          liveStatus?.status === "refunded"
        ? "refunded"
        : isRedirectCanceled || liveStatus?.status === "canceled"
          ? "canceled"
          : isRedirectFailed || liveStatus?.status === "failed"
            ? "failed"
            : finalizeError
              ? "error"
              : "pending";

  useEffect(() => {
    if (phase !== "pending") { return; }
    const timer = window.setTimeout(() => setPendingSlowForRetry(retryCount), 20_000);
    return () => window.clearTimeout(timer);
  }, [phase, retryCount]);
  const pendingSlow = pendingSlowForRetry === retryCount;

  if (phase === "fulfilled" && effectiveTicket) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-status-ready-bg text-status-ready dark:text-status-ready">
          <AppIcon icon={CheckmarkCircle02Icon} size={28} />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {isAr ? "الدفع اتأكّد بنجاح" : "Payment confirmed"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? `دفعك اتسجّل على طلب #${effectiveTicket}، وبنوديك لصفحة المتابعة دلوقتي...`
              : `Your payment on order #${effectiveTicket} is in. Taking you to live tracking...`}
          </p>
        </div>
        <Link
          to="/track/$orderId"
          params={{ orderId: effectiveTicket }}
          className={cn(
            buttonVariants({ size: "lg" }),
            "mt-2 rounded-full font-bold",
          )}
        >
          <span>{isAr ? "روح لصفحة المتابعة" : "Open Order Tracker"}</span>
          <AppIcon icon={ArrowRight02Icon} data-icon="inline-end" mirrorInRtl />
        </Link>
      </div>
    );
  }

  if (phase === "hold_released") {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary-ink dark:text-primary">
          <AppIcon icon={Alert02Icon} size={28} />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {isAr ? "مفيش أي مبلغ اتخصم" : "Card was not charged"}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {holdReleasedNotice ||
              holdReleaseReasonCopy(liveStatus?.failureReason, isAr)}
          </p>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
          <Link
            to="/table"
            className={cn(
              buttonVariants({ size: "lg" }),
              "rounded-full font-bold",
            )}
          >
            {isAr ? "رجوع للترابيزة" : "Back to Table"}
          </Link>
          <Link
            to="/menu"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "rounded-full font-bold",
            )}
          >
            {isAr ? "المنيو" : "Menu"}
          </Link>
        </div>
      </div>
    );
  }

  if (phase === "refunded") {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary-ink dark:text-primary">
          <AppIcon icon={Alert02Icon} size={28} />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {isAr ? "بدأنا نرجّعلك المبلغ على طول" : "Automatic refund initiated"}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {refundNotice ||
              (isAr
                ? "طبق من اللي في سلتك خلص وإحنا بنعالج الدفع، أو الطلب ده كان اتدفع قبل كده. رجّعنا المبلغ على كارتك على طول."
                : "A dish in your bag sold out while payment was processing, or this order was already settled. An automatic refund has been issued to your card.")}
          </p>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
          <Link
            to="/menu"
            className={cn(
              buttonVariants({ size: "lg" }),
              "rounded-full font-bold",
            )}
          >
            {isAr ? "رجوع للمنيو" : "Back to Menu"}
          </Link>
          <Link
            to="/track"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "rounded-full font-bold",
            )}
          >
            {isAr ? "طلباتي" : "My Orders"}
          </Link>
        </div>
      </div>
    );
  }

  if (phase === "canceled" || phase === "failed" || phase === "error") {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-destructive/12 text-destructive">
          <AppIcon icon={CreditCardIcon} size={28} />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {phase === "canceled"
              ? isAr
                ? "الدفع اتلغى"
                : "Payment was cancelled"
              : phase === "failed"
                ? isAr
                  ? "الدفع ماكملش"
                  : "Payment was not completed"
                : isAr
                  ? "مقدرناش نأكّد الدفع على طول"
                  : "Could not confirm payment"}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {finalizeError ||
              (phase === "canceled"
                ? isAr
                  ? "الدفع اتلغى قبل ما يتم، ومفيش أي طلب اتعمل. ارجع للترابيزة وجرّب تاني، أو ادفع عند الكاشير."
                  : "This payment was cancelled before completion and no order was created. Return to your table to try again or pay at the cashier."
                : isAr
                  ? "البنك ماكملش عملية التفويض. مفيش أي طلب اتعمل، ارجع للترابيزة وجرّب تاني، أو ادفع عند الكاشير."
                  : "Your bank did not complete this authorization and no order was created. Return to your table to try again or pay at the cashier.")}
          </p>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
          <Link
            to="/table"
            className={cn(
              buttonVariants({ size: "lg" }),
              "rounded-full font-bold",
            )}
          >
            {isAr
              ? "رجوع للترابيزة وجرّب تاني"
              : "Return to Table & Try Again"}
          </Link>
          {phase === "error" ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="rounded-full font-bold"
              onClick={() => {
                setFinalizeError(null);
                setRetryCount((prev) => prev + 1);
              }}
            >
              {isAr ? "جرب تاني" : "Check again"}
            </Button>
          ) : null}
          <Link
            to="/track"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "rounded-full font-bold",
            )}
          >
            {isAr ? "متابعة الطلبات" : "Order Tracker"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <KitchenLoader className="h-6 text-primary" />
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          {isAr ? "بنأكّد الدفع بتاعك" : "Confirming your payment"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isAr
            ? "لحظة واحدة، بنربط عملية الدفع برقم طلبك..."
            : "One moment while we finalize your verified order ticket..."}
        </p>
      </div>
      {pendingSlow ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            size="lg"
            className="rounded-full font-bold"
            onClick={() => setRetryCount((prev) => prev + 1)}
          >
            {isAr ? "جرب تاني" : "Check again"}
          </Button>
          <Link
            to="/table"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "rounded-full font-bold")}
          >
            {isAr ? "رجوع للترابيزة" : "Back to table"}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function CheckoutReturnPage() {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const search = Route.useSearch();
  const { isRemoteActive } = useBackendMode();
  const paymentIntentId = search.payment_intent?.trim() ?? "";

  return (
    <div className="mx-auto flex min-h-[70dvh] w-full max-w-lg items-center justify-center px-4 py-12">
      <div className="w-full rounded-[24px] bg-card p-7 shadow-card sm:p-9">
        {isRemoteActive && paymentIntentId.startsWith("pi_") ? (
          <RemoteCheckoutReturnHandler
            paymentIntentId={paymentIntentId}
            clientSecret={search.payment_intent_client_secret}
            redirectStatus={search.redirect_status}
          />
        ) : (
          <div className="flex flex-col items-center gap-4 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-surface-tint text-muted-foreground">
              <AppIcon icon={CreditCardIcon} size={26} />
            </span>
            <div className="flex flex-col gap-1.5">
              <h1 className="text-lg font-bold tracking-tight text-foreground">
                {isAr ? "مفيش عملية دفع شغالة دلوقتي" : "No active checkout return"}
              </h1>
              <p className="text-sm text-muted-foreground">
                {isAr
                  ? "ارجع لصفحة الترابيزة أو صفحة متابعة الطلبات عشان تشوف إيصالاتك."
                  : "Return to your table or open the order tracker to view your receipts."}
              </p>
            </div>
            <div className="mt-2 flex items-center gap-2.5">
              <Button
                render={<Link to="/track" />}
                size="lg"
                className="rounded-full font-bold"
              >
                {isAr ? "متابعة الطلبات" : "Track Orders"}
              </Button>
              <Button
                render={<Link to="/table" />}
                variant="outline"
                size="lg"
                className="rounded-full font-bold"
              >
                {isAr ? "الترابيزة" : "Table"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface RawCheckoutReturnSearch {
  readonly payment_intent?: unknown;
  readonly payment_intent_client_secret?: unknown;
  readonly redirect_status?: unknown;
}

export const Route = createFileRoute("/checkout/return")({
  validateSearch: (raw: RawCheckoutReturnSearch): CheckoutReturnSearch => ({
    payment_intent:
      typeof raw.payment_intent === "string" ? raw.payment_intent : undefined,
    payment_intent_client_secret:
      typeof raw.payment_intent_client_secret === "string"
        ? raw.payment_intent_client_secret
        : undefined,
    redirect_status:
      typeof raw.redirect_status === "string" ? raw.redirect_status : undefined,
  }),
  component: CheckoutReturnPage,
});
