/** The one-line table perk message shown at the top of the guest bag. */
import { formatEgp } from "@/domain/money";
import type { TablePerkStatus } from "@/domain/table-perk";

export function perkBagMessage(
  status: TablePerkStatus,
  dishName: string,
  isAr: boolean,
): string {
  switch (status.kind) {
    case "progress": {
      const remaining = formatEgp(status.remainingPiasters, isAr ? "ar" : "en");
      const another = status.grantedCount > 0;
      return isAr
        ? `أضف ${remaining} لترابيزتك (المدفوع لحد دلوقتي + السلة) وتاخد ${dishName} ${another ? "هدية كمان" : "هدية"}.`
        : `Add ${remaining} more (paid so far + this bag) and your table gets ${another ? "another" : "a"} free ${dishName}.`;
    }
    case "granted":
      return isAr
        ? "هدية الترابيزة اتبعتت للمطبخ مع طلب سابق."
        : "Your table's free perk already went to the kitchen.";
    case "earned":
      if (status.quantity > 1) {
        return isAr
          ? `${status.quantity} ${dishName} هدية للترابيزة بيتضافوا للطلب ده أول ما يتدفع.`
          : `${status.quantity} free ${dishName} for the table come with this order once it's paid.`;
      }
      return isAr
        ? `${dishName} هدية للترابيزة بيتضاف للطلب ده أول ما يتدفع.`
        : `A free ${dishName} for the table comes with this order once it's paid.`;
    case "hidden":
      return "";
  }
}
