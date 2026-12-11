/** Store-side table outcomes: an open-table refusal, and the notice when a visit is gone. */
import type { OpenTableResult } from "@/app/store/types";

export function openTableRefusal(result: {
  readonly blockedReason?: Extract<OpenTableResult, { readonly ok: false }>["blockedReason"];
  readonly reservedUntilLabel?: string;
  readonly assignedTableNumbers?: ReadonlyArray<string>;
  readonly alreadyOpen?: boolean;
  readonly pin?: string;
  readonly sessionId?: string;
}): Extract<OpenTableResult, { readonly ok: false }> | null {
  if (result.blockedReason) {
    return {
      ok: false,
      blockedReason: result.blockedReason,
      reservedUntilLabel: result.reservedUntilLabel,
      assignedTableNumbers: result.assignedTableNumbers,
    };
  }
  if ((result.alreadyOpen && !result.pin) || !result.sessionId) {
    return { ok: false, blockedReason: "already_open" };
  }
  return null;
}

/** Shown when this phone's table session disappears: the visit ended, or only this seat did. */
export function visitEndedCopy(tableNumber: string, tableStillOpen: boolean, isAr: boolean) {
  if (tableStillOpen) {
    return {
      title: isAr ? `مبقيتش قاعد على ترابيزة T${tableNumber}` : `You're no longer seated at Table T${tableNumber}`,
      description: isAr
        ? "اطلب كود الـ 4 أرقام من حد قاعد عليها عشان ترجع."
        : "Ask someone at the table for the 4-digit PIN to rejoin.",
    };
  }
  return {
    title: isAr ? `انتهت زيارتك على ترابيزة T${tableNumber}` : `Your visit at Table T${tableNumber} has ended.`,
    description: isAr
      ? "الأطباق اللي ماتبعتتش اتشالت من السلة. الطلبات اللي اتبعتت لسه متتبعة بكود التذكرة. امسح الترابيزة تاني عشان تبدأ زيارة جديدة."
      : "Dishes you hadn't sent were cleared from the bag. Orders already sent keep their ticket code. Scan the table again to start a new visit.",
  };
}
