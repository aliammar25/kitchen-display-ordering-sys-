/** Pure state helpers and error messages for Stripe checkout submission phases. */
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import type { DishStation } from "@/data/catalog/menu-catalog";
import type { CartModifierSelection } from "@/domain/contracts";

const PUBLISHABLE_KEY =
  import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";

let cachedStripePromise: Promise<Stripe | null> | null = null;

export function isStripeConfigured(): boolean {
  return PUBLISHABLE_KEY.startsWith("pk_");
}

export function getStripePromise(): Promise<Stripe | null> | null {
  if (!PUBLISHABLE_KEY) {
    return null;
  }
  if (!cachedStripePromise) {
    cachedStripePromise = loadStripe(PUBLISHABLE_KEY);
  }
  return cachedStripePromise;
}

export function isStripeConfirmReadyForFinalize(
  status: string | undefined,
): boolean {
  return status === "requires_capture" || status === "succeeded";
}

/** Guest-facing bilingual copy when a card hold was cancelled before charging. */
export function holdReleaseReasonCopy(
  reason: string | undefined,
  isAr: boolean,
): string {
  switch (reason) {
    case "sold_out":
      return isAr
        ? "في طبق خلص قبل ما نخصم من كارتك. فكينا الحجز ومفيش أي مبلغ اتخصم."
        : "A dish just sold out before we charged your card. Your hold was released — you were not charged.";
    case "cart_changed":
      return isAr
        ? "السلة اتغيرت وإنت بتدفع، ففكينا الحجز بدون أي خصم. راجع السلة وجرب تاني."
        : "The bag changed while you were paying, so we released the hold without charging your card. Check the bag and try again.";
    case "lines_claimed":
      return isAr
        ? "في حد على الترابيزة بيدفع للأطباق دي دلوقتي."
        : "A tablemate is paying for these dishes right now.";
    case "already_paid":
    case "share_already_paid":
      return isAr
        ? "الأوردر أو الحصة دي اتدفعت خلاص. فكينا الحجز على كارتك ومفيش أي مبلغ اتخصم."
        : "This order or share was already paid. Your card hold was released — you were not charged.";
    case "order_cancelled":
    case "order_not_found":
      return isAr
        ? "الأوردر ده اتلغى قبل ما نخصم من كارتك. فكينا الحجز ومفيش أي مبلغ اتخصم."
        : "This order was cancelled before we charged your card. Your hold was released — you were not charged.";
    default:
      return isAr
        ? "فكينا الحجز على كارتك ومفيش أي مبلغ اتخصم. ارجع للترابيزة وجرب تاني."
        : "Your card hold was released and you were not charged. Return to your table and try again.";
  }
}

export interface StripeCartOrderItemPayload {
  readonly cartItemId?: string;
  readonly dishId: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly quantity: number;
  readonly modifiersSummaryEn: string;
  readonly modifiersSummaryAr: string;
  readonly requiredOption?: CartModifierSelection;
  readonly extras?: ReadonlyArray<CartModifierSelection>;
  readonly note: string;
  readonly station: DishStation;
  readonly lineTotalPiasters: number;
  readonly ownerName: string;
}

export type CardSubmitState =
  | { readonly status: "mounting" }
  | { readonly status: "ready"; readonly error: string | null }
  | { readonly status: "submitting" }
  | { readonly status: "capturing"; readonly message: string }
  | { readonly status: "succeeded" }
  /** The hold was released before capture — the guest's card was NOT charged. */
  | { readonly status: "hold_released"; readonly message: string }
  /** Legacy fallback: a captured charge could not settle and is being refunded. */
  | { readonly status: "refunded"; readonly message: string };

export type PaymentIntentState =
  | { readonly status: "loading"; readonly requestKey: string }
  | {
      readonly status: "ready";
      readonly requestKey: string;
      readonly clientSecret: string;
      readonly paymentIntentId: string;
      readonly amountPiasters: number;
    }
  | {
      readonly status: "error";
      readonly requestKey: string;
      readonly errorText: string;
    };
