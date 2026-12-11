/** Bilingual dish/seat count formatters, KDS stage helpers, and payment channel labels. */
import type { KdsOrderStatus, PaymentChannel } from "@/domain/contracts";

export function formatDishCount(count: number, isAr: boolean): string {
  if (!isAr) {
    return count === 1 ? "1 dish" : `${count} dishes`;
  }
  if (count === 1) {
    return "طبق واحد";
  }
  if (count === 2) {
    return "طبقين";
  }
  if (count >= 3 && count <= 10) {
    return `${count} أطباق`;
  }
  return `${count} طبق`;
}

export function formatGuestCount(count: number, isAr: boolean): string {
  if (!isAr) {
    return count === 1 ? "1 guest" : `${count} guests`;
  }
  if (count === 1) {
    return "فرد واحد";
  }
  if (count === 2) {
    return "فردين";
  }
  if (count >= 3 && count <= 10) {
    return `${count} أفراد`;
  }
  return `${count} فرد`;
}

export function formatSeatCount(count: number, isAr: boolean): string {
  if (!isAr) {
    return count === 1 ? "1 seat" : `${count} seats`;
  }
  if (count === 1) {
    return "مقعد واحد";
  }
  if (count === 2) {
    return "مقعدين";
  }
  if (count >= 3 && count <= 10) {
    return `${count} مقاعد`;
  }
  return `${count} مقعد`;
}

export function getOrderStageIndex(status: KdsOrderStatus): number {
  if (status === "cancelled") {
    return -1;
  }
  if (status === "new") {
    return 0;
  }
  if (status === "firing") {
    return 1;
  }
  return 2;
}

export interface PaymentChannelOption {
  readonly id: PaymentChannel;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly subEn: string;
  readonly subAr: string;
}

export const ONLINE_PAYMENT_CHANNELS: ReadonlyArray<PaymentChannelOption> = [
  {
    id: "apple-pay",
    labelEn: "Apple Pay",
    labelAr: "Apple Pay",
    subEn: "Fast checkout with Face ID",
    subAr: "دفع سريع بلمسة واحدة",
  },
  {
    id: "instapay",
    labelEn: "InstaPay",
    labelAr: "إنستاباي",
    subEn: "Instant Egyptian bank transfer",
    subAr: "تحويل لحظي عبر إنستاباي",
  },
  {
    id: "card",
    labelEn: "Bank Card",
    labelAr: "بطاقة بنكية",
    subEn: "Visa or Mastercard",
    subAr: "فيزا أو ماستركارد",
  },
];

export const CHECKOUT_PAYMENT_CHANNELS: ReadonlyArray<PaymentChannelOption> = [
  ...ONLINE_PAYMENT_CHANNELS,
  {
    id: "cashier",
    labelEn: "Pay at Cashier",
    labelAr: "الدفع عند الكاشير",
    subEn: "Cash or card at the counter. Kitchen fires once cashier confirms",
    subAr: "كاش أو فيزا عند الكاشير، والمطبخ يبدأ التحضير فور تأكيد الدفع",
  },
];
