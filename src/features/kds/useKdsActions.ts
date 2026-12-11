/** Use Kds Actions. */
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  KdsOrderStatus,
  KitchenOrder,
} from "@/app/store/store-context";
import type { KdsAdvanceResult, KdsRecallResult } from "@/app/store/types";
import { toast } from "@/components/ui/toast";
import { formatTableTag } from "@/features/kds/kds-helpers";
import { kdsRefusalCopy } from "@/features/kds/kds-refusal-copy";

export interface KdsUndoBanner {
  readonly orderId: string;
  readonly tableTag: string;
}

export type PendingKdsAction =
  | { readonly type: "undo"; readonly orderId: string }
  | { readonly type: "recall" };

interface UseKdsActionsArgs {
  readonly isAr: boolean;
  readonly advanceOrderStatus: (
    orderId: string,
    nextStatus: KdsOrderStatus,
  ) => Promise<KdsAdvanceResult>;
  readonly recallLastServedOrder: () => Promise<KdsRecallResult>;
  readonly revertServedOrder: (orderId: string) => Promise<KdsRecallResult>;
}

export function useKdsActions({
  isAr,
  advanceOrderStatus,
  recallLastServedOrder,
  revertServedOrder,
}: UseKdsActionsArgs) {
  const [undoBanner, setUndoBanner] = useState<KdsUndoBanner | null>(null);
  const [pendingKdsAction, setPendingKdsAction] =
    useState<PendingKdsAction | null>(null);
  const [advancingOrderIds, setAdvancingOrderIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const undoTimerRef = useRef<number | null>(null);
  const undoDeadlineRef = useRef<number | null>(null);
  const undoBannerRef = useRef<KdsUndoBanner | null>(null);
  const pendingKdsActionRef = useRef<PendingKdsAction | null>(null);
  const advancingOrderIdsRef = useRef<ReadonlySet<string>>(new Set());

  useEffect(
    () => () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    },
    [],
  );

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    undoDeadlineRef.current = null;
  }, []);

  const scheduleUndoExpiry = useCallback(
    (orderId: string, delayMs: number) => {
      clearUndoTimer();
      if (pendingKdsActionRef.current !== null) {
        return;
      }
      const deadline = Date.now() + delayMs;
      undoDeadlineRef.current = deadline;
      undoTimerRef.current = window.setTimeout(() => {
        if (undoBannerRef.current?.orderId === orderId) {
          undoBannerRef.current = null;
          setUndoBanner(null);
        }
        if (undoDeadlineRef.current === deadline) {
          undoDeadlineRef.current = null;
          undoTimerRef.current = null;
        }
      }, delayMs);
    },
    [clearUndoTimer],
  );

  const dismissUndoBanner = useCallback(
    (orderId: string) => {
      if (undoBannerRef.current?.orderId !== orderId) {
        return false;
      }
      clearUndoTimer();
      undoBannerRef.current = null;
      setUndoBanner(null);
      return true;
    },
    [clearUndoTimer],
  );

  const beginKdsAction = useCallback(
    (action: PendingKdsAction) => {
      if (pendingKdsActionRef.current !== null) {
        return false;
      }
      pendingKdsActionRef.current = action;
      setPendingKdsAction(action);
      clearUndoTimer();
      return true;
    },
    [clearUndoTimer],
  );

  const finishKdsAction = useCallback(
    (action: PendingKdsAction) => {
      if (pendingKdsActionRef.current !== action) {
        return;
      }
      pendingKdsActionRef.current = null;
      setPendingKdsAction(null);
      const currentBanner = undoBannerRef.current;
      if (currentBanner) {
        scheduleUndoExpiry(currentBanner.orderId, 5000);
      }
    },
    [scheduleUndoExpiry],
  );

  const onAdvance = useCallback(
    async (order: KitchenOrder, nextStatus: KdsOrderStatus) => {
      if (advancingOrderIdsRef.current.has(order.id)) {
        return;
      }
      const nextAdvancingIds = new Set(advancingOrderIdsRef.current);
      nextAdvancingIds.add(order.id);
      advancingOrderIdsRef.current = nextAdvancingIds;
      setAdvancingOrderIds(nextAdvancingIds);
      try {
        const result = await advanceOrderStatus(order.id, nextStatus);
        if (!result.ok) {
          toast.add({
            type: "error",
            title: kdsRefusalCopy(result.reason, isAr),
          });
          return;
        }
        if (nextStatus === "served") {
          const banner = {
            orderId: order.id,
            tableTag: formatTableTag(order.tableNumber, isAr),
          };
          undoBannerRef.current = banner;
          setUndoBanner(banner);
          scheduleUndoExpiry(order.id, 5000);
        }
      } catch {
        toast.add({
          type: "error",
          title: isAr
            ? "تعذر تحديث حالة التذكرة"
            : "Could not update this ticket",
        });
      } finally {
        const remainingAdvancingIds = new Set(advancingOrderIdsRef.current);
        remainingAdvancingIds.delete(order.id);
        advancingOrderIdsRef.current = remainingAdvancingIds;
        setAdvancingOrderIds(remainingAdvancingIds);
      }
    },
    [advanceOrderStatus, isAr, scheduleUndoExpiry],
  );

  const onUndo = useCallback(async () => {
    const banner = undoBannerRef.current;
    const action: PendingKdsAction | null = banner
      ? { type: "undo", orderId: banner.orderId }
      : null;
    if (!action || !beginKdsAction(action)) {
      return;
    }
    try {
      const result = await revertServedOrder(action.orderId);
      if (!result.ok || !result.ticketCode) {
        toast.add({
          type: "error",
          title: kdsRefusalCopy(result.reason, isAr),
        });
        return;
      }
      if (undoBannerRef.current?.orderId === result.ticketCode) {
        dismissUndoBanner(result.ticketCode);
      }
      toast.add({
        type: "info",
        title: isAr
          ? `تم التراجع عن #${result.ticketCode}`
          : `Undid #${result.ticketCode}`,
      });
    } catch {
      toast.add({
        type: "error",
        title: isAr
          ? "تعذر التراجع عن التذكرة"
          : "Could not undo this ticket",
      });
    } finally {
      finishKdsAction(action);
    }
  }, [beginKdsAction, dismissUndoBanner, finishKdsAction, isAr, revertServedOrder]);

  const onRecall = useCallback(async () => {
    const action: PendingKdsAction = { type: "recall" };
    if (!beginKdsAction(action)) {
      return;
    }
    try {
      const recalled = await recallLastServedOrder();
      if (!recalled.ok || !recalled.ticketCode) {
        toast.add({
          type: "info",
          title: isAr
            ? "لا توجد تذكرة مستلمة لاسترجاعها"
            : "No served ticket to recall",
        });
        return;
      }
      if (undoBannerRef.current?.orderId === recalled.ticketCode) {
        dismissUndoBanner(recalled.ticketCode);
      }
      toast.add({
        type: "info",
        title: isAr
          ? `تم استرجاع #${recalled.ticketCode}`
          : `Recalled #${recalled.ticketCode}`,
      });
    } catch {
      toast.add({
        type: "error",
        title: isAr
          ? "تعذر استرجاع آخر تذكرة مستلمة"
          : "Could not recall the last served ticket",
      });
    } finally {
      finishKdsAction(action);
    }
  }, [beginKdsAction, dismissUndoBanner, finishKdsAction, isAr, recallLastServedOrder]);

  return {
    undoBanner,
    pendingKdsAction,
    advancingOrderIds,
    dismissUndoBanner,
    onAdvance,
    onUndo,
    onRecall,
  };
}
