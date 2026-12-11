/** The message shown on the booking form when the server refuses a booking. */
import { RESTAURANT_BRAND } from "@/config/brand";

export function bookingFailureMessage(
  failure: { readonly errorCode?: string; readonly errorEn: string; readonly errorAr: string },
  isAr: boolean,
): string {
  if (failure.errorCode === "invalid_email") {
    return isAr
      ? "اكتب بريد إلكتروني صحيح لنبعتلك عليه التذكرة ورابط التعديل."
      : "Enter a valid email address so we can send your ticket and manage link.";
  }
  if (failure.errorCode === "booking_paused") {
    const phone = `⁦${RESTAURANT_BRAND.phoneDisplay}⁩`;
    return isAr ? `${failure.errorAr} كلمنا على ${phone}.` : `${failure.errorEn} Call us at ${phone}.`;
  }
  return isAr ? failure.errorAr : failure.errorEn;
}
