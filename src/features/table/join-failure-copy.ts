/** Join failure copy. */
import type { OpenTableResult } from "@/app/store/types";
import type { JoinTableResult } from "@/domain/contracts";
import { getCairoServiceStatus } from "@/domain/service-hours";
import { formatPinAttemptsLeft, formatPinCooldown } from "@/features/table/TableCheckInForm";

/** Keeps a Latin run (T5, 7:30 PM, a PIN) in order inside an Arabic sentence. */
const ltr = (text: string) => `\u2066${text}\u2069`;
/** Isolates a guest name, which may be Latin or Arabic. */
const iso = (text: string) => `\u2068${text}\u2069`;

/** Toast copy for join failures that are not a wrong PIN; null means "treat it as a PIN error". */
export function getJoinFailureCopy(
  reason: JoinTableResult["reason"],
  isAr: boolean,
  reservedUntilLabel?: string,
): { readonly title: string; readonly description: string } | null {
  if (reason === "table_full") {
    return {
      title: isAr ? "الترابيزة مكتملة" : "Table is full",
      description: isAr
        ? "كل الكراسي مشغولة. اطلب من حد من فريقنا يضيف كرسي للترابيزة وبعدين ادخل تاني بنفس الكود."
        : "All seats are taken. Ask our team to add a seat to this table, then join again with the same PIN.",
    };
  }
  if (reason === "diner_id_conflict") {
    return {
      title: isAr ? "تعارض في جلسة الضيف" : "Seat session conflict",
      description: isAr
        ? "حدّث الصفحة وجرب الانضمام للترابيزة تاني."
        : "Please refresh the page and try joining the table again.",
    };
  }
  if (reason === "session_ended") {
    return {
      title: isAr ? "الزيارة على الترابيزة دي خلصت" : "This table's visit has ended",
      description: isAr
        ? "مفيش حد قاعد عليها دلوقتي. افتحها كترابيزة جديدة."
        : "Nobody is seated there now. Open it as a new table instead.",
    };
  }
  if (reason === "table_reserved") {
    return {
      title: isAr ? "الترابيزة محجوزة دلوقتي" : "This table is reserved now",
      description: isAr
        ? `الترابيزة دي محجوزة الساعة ${ltr(reservedUntilLabel ?? "")}. اختار ترابيزة تانية.`
        : `This table is booked at ${reservedUntilLabel ?? ""}. Please pick another table.`,
    };
  }
  return null;
}

type OpenFailure = Extract<OpenTableResult, { readonly ok: false }>;

export type FailureCopy = { readonly title: string; readonly description: string };

/** Toast copy for refusing to open a table; no PIN is involved in any of these. */
export function getOpenFailureCopy(
  failure: OpenFailure,
  isAr: boolean,
  options?: { readonly moveRefused?: boolean },
): FailureCopy {
  const { blockedReason } = failure;
  if (blockedReason === "wrong_table") {
    const tables = (failure.assignedTableNumbers ?? [])
      .map((n) => (isAr ? ltr(`T${n}`) : `T${n}`))
      .join(isAr ? " و" : " and ");
    if (options?.moveRefused) {
      return {
        title: isAr ? "مش هنقدر ننقل الحجز هنا" : "We can't move your booking here",
        description: isAr
          ? `الترابيزة دي مش هتنفع للحجز بتاعك (صغيرة أو محجوزة قريب). من فضلك روح لترابيزة ${tables}.`
          : `This table can't take your booking (too small or booked soon). Please go to Table ${tables}.`,
      };
    }
    return {
      title: isAr ? "حجزك على ترابيزة تانية" : "Your booking is on another table",
      description: isAr
        ? `حجزك على ترابيزة ${tables}. من فضلك روح للترابيزة دي.`
        : `Your booking is at Table ${tables}. Please go to that table.`,
    };
  }
  if (blockedReason === "upcoming_reservation") {
    return {
      title: isAr ? "حجزك مش النهارده" : "Your booking isn't today",
      description: isAr
        ? "تقدر تقعد على ترابيزتك يوم الحجز، ولو جيت بدري والترابيزة فاضية تقعد على طول."
        : "You can sit at your table on the day of your booking, early too if it's free.",
    };
  }
  if (blockedReason === "already_open") {
    return {
      title: isAr ? "حد فتح الترابيزة دي لسه" : "Someone just opened this table",
      description: isAr
        ? "لو انت معاهم، اطلب منهم كود الـ 4 أرقام. لو لأ، اختار ترابيزة تانية."
        : "If you're with them, ask for their 4-digit PIN. If not, please pick another table.",
    };
  }
  if (blockedReason === "booked_table_occupied") {
    return {
      title: isAr ? "ترابيزة الحجز لسه مشغولة" : "Your booked table is still in use",
      description: isAr
        ? "الترابيزة بتاعتك لسه مستخدمة. ورّي كود الحجز لحد من فريقنا وهيقعدكم."
        : "Your table is still being used. Show your booking code to our team and they'll seat you.",
    };
  }
  if (blockedReason === "venue_closed") {
    const status = getCairoServiceStatus(Date.now());
    return {
      title: isAr ? "احنا مقفلين دلوقتي" : "We're closed right now",
      description: isAr
        ? `الترابيزات بتفتح ${status.opensAtLabelAr}.`
        : `Tables open at ${status.opensAtLabelEn}.`,
    };
  }
  const label = failure.reservedUntilLabel;
  return {
    title: isAr ? "الترابيزة محجوزة" : "This table is booked",
    description: label
      ? isAr
        ? `الترابيزة دي محجوزة الساعة ${ltr(label)}. اختار ترابيزة تانية، أو اكتب كود الحجز بتاعك.`
        : `This table is booked at ${label}. Please pick another table, or enter your booking code.`
      : isAr
        ? "الترابيزة دي محجوزة لحجز جاي. اختار ترابيزة تانية، أو اكتب كود الحجز بتاعك."
        : "This table is booked for an upcoming reservation. Please pick another table, or enter your booking code.",
  };
}

export function getPinThrottledCopy(
  waitSec: number,
  tableThrottled: boolean,
  isAr: boolean,
) {
  return {
    title: tableThrottled
      ? isAr
        ? "الانضمام للترابيزة دي واقف شوية"
        : "Table join temporarily paused"
      : isAr
        ? "محاولات خاطئة كتير"
        : "Too many wrong PINs",
    description: isAr
      ? `استنى ${formatPinCooldown(waitSec, true)} واتأكد من كود الـ 4 أرقام من أي حد قاعد على الترابيزة.`
      : `Wait ${formatPinCooldown(waitSec, false)} and confirm the 4-digit PIN with someone seated at the table.`,
  };
}

export function getWrongPinCopy(
  attemptsRemaining: JoinTableResult["attemptsRemaining"],
  isAr: boolean,
) {
  return {
    title: isAr ? "كود الترابيزة غلط" : "Incorrect Table PIN",
    description: attemptsRemaining
      ? isAr
        ? `${formatPinAttemptsLeft(attemptsRemaining, true)}. اسأل أي حد قاعد على الترابيزة، الكود ظاهر فوق في شاشته.`
        : `${formatPinAttemptsLeft(attemptsRemaining, false)}. Ask anyone seated at this table, the PIN is shown at the top of their screen.`
      : isAr
        ? "اسأل أي حد قاعد على الترابيزة، كود الـ 4 أرقام ظاهر فوق في شاشته."
        : "Ask anyone seated at this table, the 4-digit PIN is shown at the top of their screen.",
  };
}

export function getTableOpenedCopy(tableNumber: string, name: string, pin: string, isAr: boolean) {
  return {
    title: isAr ? `فتحت ترابيزة ${ltr(tableNumber)}` : `Seated at Table ${tableNumber}`,
    description: isAr
      ? `أهلا ${iso(name)}. كود المشاركة لصحابك: ${ltr(pin)}`
      : `Welcome ${name}. Share PIN ${pin} with friends.`,
  };
}

export function getTableJoinedCopy(tableNumber: string, name: string, tablemates: string, isAr: boolean) {
  return {
    title: isAr ? `انضميت لترابيزة ${ltr(tableNumber)}` : `Joined Table ${tableNumber}`,
    description: tablemates
      ? isAr
        ? `أهلا ${iso(name)}. السلة المشتركة مع ${iso(tablemates)} جاهزة.`
        : `Welcome ${name}. Shared bag synced with ${tablemates}.`
      : isAr
        ? `أهلا ${iso(name)}. سلة الترابيزة المشتركة جاهزة.`
        : `Welcome ${name}. Shared table bag synced.`,
  };
}

export function getCheckInNetworkCopy(isAr: boolean) {
  return {
    title: isAr ? "مقدرناش نوصل للمطعم" : "We couldn't reach the restaurant",
    description: isAr
      ? "اتأكد من النت وجرب تاني."
      : "Check your connection and try again.",
  };
}

/** The tables to offer "Sit here instead" for: only a single-table booking can move. */
export function moveOfferFor(failure: OpenFailure): ReadonlyArray<string> | null {
  const assigned = failure.assignedTableNumbers ?? [];
  return failure.blockedReason === "wrong_table" && assigned.length === 1 ? assigned : null;
}
