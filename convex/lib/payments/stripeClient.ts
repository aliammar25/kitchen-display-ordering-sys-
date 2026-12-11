/** Shared Stripe client construction and PaymentIntent result types for Node actions. */
import Stripe from "stripe";

// Stripe EGP minimum charge is ~30 EGP (3,000 piasters) to avoid processor rejection
export const MIN_STRIPE_EGP_PIASTERS = 3000;

export interface PaymentIntentResult {
  readonly ok: boolean;
  readonly clientSecret?: string;
  readonly paymentIntentId?: string;
  readonly amountPiasters?: number;
  readonly unavailableDishIds?: ReadonlyArray<string>;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export function cancelOrphanedIntent(stripe: Stripe, paymentIntentId: string, context: string): Promise<void> {
  return stripe.paymentIntents.cancel(paymentIntentId).then(() => undefined).catch((error: unknown) => {
    console.warn(`Failed to cancel orphaned PaymentIntent (${context}):`, error);
  });
}

export function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured in Convex environment.");
  }
  return new Stripe(secretKey);
}
