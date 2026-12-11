/** Pure session/order transforms for the local demo store, mirroring the live Convex mutations. */
import type {
  JoinTableResult,
  PersistedState,
  TableDiner,
} from "@/domain/contracts";

interface JoinOccupiedTableInput {
  readonly dinerId: string;
  readonly pin: string;
  readonly guestName: string;
  readonly avatarId?: number;
}

interface JoinOccupiedTableOutcome {
  readonly next?: PersistedState;
  readonly result: JoinTableResult;
}

interface CancelLocalOrderOutcome {
  readonly next?: PersistedState;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export function joinOccupiedTableState(
  prev: PersistedState,
  input: JoinOccupiedTableInput,
): JoinOccupiedTableOutcome {
  const session = prev.session;
  const cleanedName = input.guestName.trim() || session.guestName || "Guest";
  const resolvedAvatar = input.avatarId ?? session.guestAvatarId ?? 0;

  if (session.diners.some((d) => d.id === input.dinerId)) {
    return {
      next: {
        ...prev,
        session: {
          ...session,
          guestName: cleanedName,
          guestAvatarId: resolvedAvatar,
        },
      },
      result: { ok: true },
    };
  }

  if (input.pin.trim() !== session.pin) {
    return { result: { ok: false, reason: "invalid_pin" } };
  }

  const youDiner: TableDiner = {
    id: input.dinerId,
    name: cleanedName,
    avatarId: resolvedAvatar,
    isYou: true,
  };
  return {
    next: {
      ...prev,
      session: {
        ...session,
        diners: [
          ...session.diners.map((d) => (d.isYou ? { ...d, isYou: false } : d)),
          youDiner,
        ],
      },
    },
    result: { ok: true },
  };
}

export function cancelLocalOrder(
  prev: PersistedState,
  orderId: string,
  reason: string | undefined,
  nowMs: number,
): CancelLocalOrderOutcome {
  const target = prev.orders.find((o) => o.id === orderId);
  if (!target || target.paymentStatus === "paid") {
    return {
      errorEn: "Paid orders cannot be cancelled online.",
      errorAr: "الطلبات المدفوعة لا يمكن إلغاؤها أونلاين.",
    };
  }
  if (target.splitShares?.some((share) => share.paid)) {
    return {
      errorEn:
        "A friend has already paid their share on this split check. Cover the remaining balance or settle at the cashier.",
      errorAr:
        "في شخص دفع نصيبه بالفعل على الفاتورة المشتركة. تقدر تكمل الباقي أو تسويه عند الكاشير.",
    };
  }
  return {
    next: {
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: "cancelled" as const,
              cancelledAtMs: nowMs,
              cancelledReason: reason,
              cancellationCode: "guest_cancelled" as const,
              refundStatus: "none" as const,
            }
          : o,
      ),
    },
  };
}
