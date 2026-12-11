/** Short bilingual copy for a refused kitchen tap, keyed by the server's reason. */
import type { KdsRefusalReason } from "@/app/store/types";

export type { KdsRefusalReason };

export function kdsRefusalCopy(reason: KdsRefusalReason | undefined, isAr: boolean): string {
  switch (reason) {
    case "already_served":
      return isAr ? "اتقدمت خلاص" : "Already served";
    case "cancelled":
      return isAr ? "التذكرة اتلغت" : "This ticket was cancelled";
    case "unpaid":
      return isAr ? "لسه ما اتدفعش" : "Not paid yet";
    case "not_found":
      return isAr ? "التذكرة مش موجودة" : "Ticket not found";
    case "wrong_state":
    default:
      return isAr ? "الحالة اتغيرت، راجع التذكرة" : "Status changed — check the ticket";
  }
}
