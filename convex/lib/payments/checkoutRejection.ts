/** Bilingual guest-facing messages for rejected checkouts and released card holds. */

export interface CheckoutRejection {
  readonly errorEn: string;
  readonly errorAr: string;
}

/** Guest-facing text for a checkout rejected before payment. */
export function pendingCheckoutRejection(
  reason:
    | "not_seated"
    | "table_changed"
    | "split_people_changed"
    | "lines_claimed"
    | "cart_changed"
    | "removal_pending",
): CheckoutRejection {
  if (reason === "split_people_changed") {
    return {
      errorEn:
        "Someone joined or left. Check who's in the split and send again.",
      errorAr: "حد دخل أو مشي. راجع مين داخل في التقسيم وابعت تاني.",
    };
  }
  if (reason === "lines_claimed") {
    return {
      errorEn: "A tablemate is paying for these dishes right now.",
      errorAr: "في حد على الترابيزة بيدفع للأطباق دي دلوقتي.",
    };
  }
  if (reason === "cart_changed") {
    return {
      errorEn:
        "The bag changed (a tablemate may have just ordered). Check it and try again.",
      errorAr:
        "السلة اتغيرت (ممكن حد على الترابيزة لسه طالب). راجعها وجرب تاني.",
    };
  }
  if (reason === "removal_pending") {
    return {
      errorEn:
        "A dish in the bag is waiting on its owner to keep it or let it go. Try again in a moment.",
      errorAr:
        "في طبق في السلة مستني صاحبه يقرر يخليه ولا يشيله. جرب تاني بعد شوية.",
    };
  }
  if (reason === "table_changed") {
    return {
      errorEn:
        "Someone left the table while the bill was being split. Try paying again.",
      errorAr: "حد ساب الترابيزة وإحنا بنقسم الحساب. جرب تدفع تاني.",
    };
  }
  return {
    errorEn:
      "Your table seat could not be verified. Rejoin the table before paying.",
    errorAr: "تعذر التحقق من مقعدك على الترابيزة. انضم للترابيزة تاني قبل الدفع.",
  };
}

/** Plain, short guest copy explaining why a card hold was cancelled (never charged). */
export function holdReleaseMessage(reason: string): CheckoutRejection {
  switch (reason) {
    case "sold_out":
      return {
        errorEn:
          "A dish just sold out before we charged your card. Your hold was released — you were not charged.",
        errorAr:
          "في طبق خلص قبل ما نخصم من كارتك. فكينا الحجز ومفيش أي مبلغ اتخصم.",
      };
    case "cart_changed":
      return {
        errorEn:
          "The bag changed while you were paying, so we released the hold without charging your card. Check the bag and try again.",
        errorAr:
          "السلة اتغيرت وإنت بتدفع، ففكينا الحجز بدون أي خصم. راجع السلة وجرب تاني.",
      };
    case "removal_pending":
      return {
        errorEn:
          "A dish in the bag is waiting on its owner to keep it or take it out. Your card was not charged.",
        errorAr:
          "في طبق في السلة مستني صاحبه يقرر يخليه ولا يشيله. مفيش أي مبلغ اتخصم من كارتك.",
      };
    case "lines_claimed":
      return {
        errorEn: "A tablemate is paying for these dishes right now.",
        errorAr: "في حد على الترابيزة بيدفع للأطباق دي دلوقتي.",
      };
    case "session_closed":
      return {
        errorEn:
          "This table session closed before payment finished. Your hold was released — you were not charged.",
        errorAr:
          "جلسة الترابيزة اتقفلت قبل ما الدفع يخلص. فكينا الحجز ومفيش أي مبلغ اتخصم.",
      };
    case "payer_left":
      return {
        errorEn:
          "You left the table before payment finished. Your hold was released — you were not charged.",
        errorAr:
          "إنت سبت الترابيزة قبل ما الدفع يخلص. فكينا الحجز ومفيش أي مبلغ اتخصم.",
      };
    case "already_paid":
      return {
        errorEn:
          "This order was already paid. Your card hold was released — you were not charged.",
        errorAr:
          "الأوردر ده اتدفع خلاص. فكينا الحجز على كارتك ومفيش أي مبلغ اتخصم.",
      };
    case "share_already_paid":
      return {
        errorEn:
          "That share was already covered. Your card hold was released — you were not charged.",
        errorAr:
          "الحصة دي اتدفعت خلاص. فكينا الحجز على كارتك ومفيش أي مبلغ اتخصم.",
      };
    case "order_cancelled":
    case "order_not_found":
      return {
        errorEn:
          "This order was cancelled before we charged your card. Your hold was released — you were not charged.",
        errorAr:
          "الأوردر ده اتلغى قبل ما نخصم من كارتك. فكينا الحجز ومفيش أي مبلغ اتخصم.",
      };
    case "share_changed":
    case "amount_mismatch":
      return {
        errorEn:
          "The bill changed while you were paying. Your card hold was released — check what you owe now and try again.",
        errorAr:
          "الحساب اتغير وإنت بتدفع. فكينا الحجز بدون خصم — شوف عليك كام دلوقتي وجرب تاني.",
      };
    case "capture_in_progress":
      return {
        errorEn:
          "This order is already finishing payment. Your card hold was released — you were not charged.",
        errorAr:
          "الأوردر ده بيتأكد دفعه دلوقتي. فكينا الحجز على كارتك ومفيش أي مبلغ اتخصم.",
      };
    default:
      return {
        errorEn:
          "We could not place the order, so your card hold was released and you were not charged.",
        errorAr:
          "مقدرناش نأكد الطلب، ففكينا الحجز على كارتك ومفيش أي مبلغ اتخصم.",
      };
  }
}
