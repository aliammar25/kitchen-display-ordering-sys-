/** Stripe Elements PaymentElement checkout form with server-priced PaymentIntent creation. */
import { Elements } from "@stripe/react-stripe-js";
import type { Appearance } from "@stripe/stripe-js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { Skeleton } from "@/components/ui/skeleton";
import { usePaymentsBackend } from "@/data/api";
import type { PaymentMethod, TipPercent } from "@/domain/contracts";
import { StripeCheckoutForm } from "@/features/payments/StripeCheckoutForm";
import { StripeIntentError } from "@/features/payments/StripeIntentError";
import {
  getStripePromise,
  type PaymentIntentState,
  type StripeCartOrderItemPayload,
} from "@/features/payments/stripe-checkout-state";

export { type StripeCartOrderItemPayload };

export interface StripeCheckoutPanelProps {
  readonly mode: "cart" | "order";
  readonly amountPiasters: number;
  readonly tableNumber: string;
  readonly guestName: string;
  readonly guestEmail?: string;
  readonly splitMode: PaymentMethod;
  readonly splitDinerIds?: ReadonlyArray<string>;
  readonly tipPercent: TipPercent;
  readonly tipPiasters?: number;
  readonly dishIds: ReadonlyArray<string>;
  readonly existingTicketCode?: string;
  readonly sessionId?: string;
  readonly sessionToken?: string;
  readonly dinerId?: string;
  readonly dinerToken?: string;
  readonly trackingToken?: string;
  readonly targetDinerId?: string;
  readonly splitShareDinerIds?: ReadonlyArray<string>;
  readonly payerName?: string;
  readonly allergyAlert?: string;
  readonly items?: ReadonlyArray<StripeCartOrderItemPayload>;
  readonly onIntentReady?: (paymentIntentId: string | null) => void;
  readonly onSuccess: (result: {
    readonly ticketCode: string;
    readonly trackingToken?: string;
    readonly stripeReceiptUrl?: string;
  }) => void;
}

export function StripeCheckoutPanel(props: StripeCheckoutPanelProps) {
  const { locale, theme } = useAppAppearance();
  const isAr = locale === "ar";
  const isDark = theme === "dark";

  const {
    createCartPaymentIntent: aCreateCartIntent,
    createOrderPaymentIntent: aCreateOrderIntent,
  } = usePaymentsBackend();

  const [intentState, setIntentState] = useState<PaymentIntentState>({
    requestKey: "",
    status: "loading",
  });
  const [retryNonce, setRetryNonce] = useState(0);

  const stripePromise = useMemo(() => getStripePromise(), []);
  const itemsRef = useRef(props.items);
  const onIntentReadyRef = useRef(props.onIntentReady);
  useEffect(() => {
    itemsRef.current = props.items;
    onIntentReadyRef.current = props.onIntentReady;
  }, [props.items, props.onIntentReady]);
  const dishSignature = props.dishIds.join(",");
  const splitShareSignature = props.splitShareDinerIds?.join(",") ?? "";
  const splitDinerSignature = props.splitDinerIds?.join(",") ?? "";
  const stableSplitDinerIds = useMemo(
    () => (splitDinerSignature ? splitDinerSignature.split(",") : undefined),
    [splitDinerSignature],
  );
  const requestKey = [
    props.mode,
    props.existingTicketCode ?? "",
    props.sessionId ?? "",
    props.tableNumber,
    props.guestName,
    props.guestEmail ?? "",
    props.splitMode,
    String(props.tipPercent),
    String(props.tipPiasters ?? 0),
    String(props.amountPiasters),
    dishSignature,
    splitShareSignature,
    splitDinerSignature,
    props.sessionToken ?? "",
    props.dinerToken ?? "",
    props.trackingToken ?? "",
  ].join("|");

  useEffect(() => {
    let cancelled = false;

    const timerId = window.setTimeout(() => {
      void (async () => {
        try {
          const cartItems = itemsRef.current ?? [];
          if (props.mode === "cart" && cartItems.length === 0) {
            if (!cancelled) {
              setIntentState({
                requestKey,
                status: "error",
                errorText: isAr
                  ? "السلة فاضية. أضف طبق الأول قبل الدفع."
                  : "Your bag is empty. Add a dish before paying.",
              });
            }
            return;
          }

          const result =
            props.mode === "order" && props.existingTicketCode
              ? await aCreateOrderIntent({
                  ticketCode: props.existingTicketCode,
                  tipPercent: props.tipPercent,
                  tipPiasters: props.tipPiasters,
                  amountPiasters: props.amountPiasters,
                  guestEmail: props.guestEmail,
                  splitShareDinerIds: splitShareSignature
                    ? splitShareSignature.split(",")
                    : undefined,
                  payerName: props.payerName,
                  sessionToken: props.sessionToken,
                  dinerToken: props.dinerToken,
                  trackingToken: props.trackingToken,
                })
              : await aCreateCartIntent({
                  tableNumber: props.tableNumber,
                  guestName: props.guestName,
                  guestEmail: props.guestEmail,
                  splitMode: props.splitMode,
                  splitDinerIds: props.splitMode === "split" ? stableSplitDinerIds : undefined,
                  tipPercent: props.tipPercent,
                  tipPiasters: props.tipPiasters,
                  sessionId: props.sessionId,
                  sessionToken: props.sessionToken,
                  dinerId: props.dinerId,
                  dinerToken: props.dinerToken,
                  targetDinerId: props.targetDinerId,
                  allergyAlert: props.allergyAlert,
                  amountPiasters: props.amountPiasters,
                  dishIds: dishSignature ? dishSignature.split(",") : [],
                  items: cartItems,
                });

          if (cancelled) {
            return;
          }
          if (!result.ok || !result.clientSecret || !result.paymentIntentId) {
            setIntentState({
              requestKey,
              status: "error",
              errorText:
                (isAr ? result.errorAr : result.errorEn) ||
                (isAr
                  ? "تعذر تهيئة الدفع عبر Stripe."
                  : "Unable to start Stripe checkout."),
            });
            return;
          }

          setIntentState({
            requestKey,
            status: "ready",
            clientSecret: result.clientSecret,
            paymentIntentId: result.paymentIntentId,
            amountPiasters: result.amountPiasters ?? props.amountPiasters,
          });
          onIntentReadyRef.current?.(result.paymentIntentId);
        } catch {
          if (!cancelled) {
            setIntentState({
              requestKey,
              status: "error",
              errorText: isAr
                ? "تعذر الاتصال ببوابة الدفع. جرب تاني أو اختار الدفع عند الكاشير."
                : "Could not reach Stripe. Try again or switch to Pay at Cashier.",
            });
          }
        }
      })();
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [
    aCreateCartIntent,
    aCreateOrderIntent,
    dishSignature,
    isAr,
    props.allergyAlert,
    props.amountPiasters,
    props.dinerId,
    props.dinerToken,
    props.existingTicketCode,
    props.guestEmail,
    props.guestName,
    props.mode,
    props.payerName,
    props.sessionId,
    props.sessionToken,
    props.splitMode,
    props.tableNumber,
    props.targetDinerId,
    props.tipPercent,
    props.tipPiasters,
    props.trackingToken,
    requestKey,
    retryNonce,
    splitShareSignature,
    stableSplitDinerIds,
  ]);

  const appearance: Appearance = useMemo(
    () => ({
      theme: isDark ? "night" : "stripe",
      variables: {
        colorPrimary: "#EB4A1E",
        colorBackground: isDark ? "#1C1C22" : "#FFFFFF",
        colorText: isDark ? "#EFECE6" : "#1D1B18",
        colorTextSecondary: isDark ? "#A6A3B0" : "#6F6B64",
        colorDanger: "#DC2626",
        fontFamily:
          '"Plus Jakarta Sans", "IBM Plex Sans Arabic", system-ui, sans-serif',
        borderRadius: "16px",
        spacingUnit: "4px",
      },
      rules: {
        ".Input": {
          backgroundColor: isDark ? "#26262F" : "#F5F3EE",
          border: "1px solid transparent",
          boxShadow: "none",
          padding: "11px 13px",
        },
        ".Input:hover": {
          backgroundColor: isDark ? "#2C2C36" : "#EFECE6",
        },
        ".Input:focus": {
          backgroundColor: isDark ? "#1C1C22" : "#FFFFFF",
          border: "1px solid #EB4A1E",
          boxShadow: "0 0 0 3px rgba(235, 74, 30, 0.14)",
        },
        ".Label": {
          fontSize: "13px",
          fontWeight: "700",
          marginBottom: "6px",
        },
      },
    }),
    [isDark],
  );

  if (!stripePromise) {
    return (
      <div
        role="alert"
        className="rounded-2xl bg-primary/10 p-3.5 text-xs text-primary-ink dark:text-primary"
      >
        {isAr
          ? "مفتاح Stripe Publishable Key غير مضبوط في البيئة."
          : "Stripe publishable key is not configured in this environment."}
      </div>
    );
  }

  if (intentState.requestKey !== requestKey || intentState.status === "loading") {
    return (
      <div className="flex flex-col gap-3 py-1">
        <Skeleton className="h-11 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-2.5">
          <Skeleton className="h-11 w-full rounded-2xl" />
          <Skeleton className="h-11 w-full rounded-2xl" />
        </div>
        <Skeleton className="h-12 w-full rounded-full" />
      </div>
    );
  }

  if (intentState.status === "error") {
    return (
      <StripeIntentError
        errorText={intentState.errorText}
        onRetry={() => {
          setIntentState({ requestKey: "", status: "loading" });
          setRetryNonce((nonce) => nonce + 1);
        }}
      />
    );
  }

  return (
    <Elements
      key={intentState.clientSecret}
      stripe={stripePromise}
      options={{
        clientSecret: intentState.clientSecret,
        appearance,
        locale: isAr ? "ar" : "en",
      }}
    >
      <StripeCheckoutForm
        checkout={props}
        paymentIntentId={intentState.paymentIntentId}
        clientSecret={intentState.clientSecret}
        resolvedAmountPiasters={intentState.amountPiasters}
      />
    </Elements>
  );
}
