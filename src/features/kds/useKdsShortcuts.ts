/** Kitchen pass keyboard / USB bump-bar shortcuts (1-9 bump, Z undo or recall, 0 Expo, M mute). */
import { useEffect } from "react";
import type { KitchenOrder, KdsOrderStatus } from "@/domain/contracts";
import { getNextAction } from "./kds-helpers";

export function isInsideModalDialog(target: EventTarget | null): boolean {
  const element = target instanceof HTMLElement ? target : null;
  return Boolean(
    document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') ||
      element?.closest('dialog, [role="dialog"]'),
  );
}

interface UseKdsShortcutsOptions {
  readonly activeView: "tickets" | "stock";
  readonly renderedOrders: ReadonlyArray<KitchenOrder>;
  readonly hasPendingUndo: boolean;
  readonly isAr: boolean;
  readonly onUndo: () => void;
  readonly onRecallLast: () => void;
  readonly onAdvance: (order: KitchenOrder, nextStatus: KdsOrderStatus) => void;
  readonly onToggleMute: () => void;
  readonly onResetToExpo: () => void;
  readonly stationFilter?: string;
}

export function useKdsShortcuts({
  activeView,
  renderedOrders,
  hasPendingUndo,
  isAr,
  onUndo,
  onRecallLast,
  onAdvance,
  onToggleMute,
  onResetToExpo,
  stationFilter,
}: UseKdsShortcutsOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        isInsideModalDialog(event.target) ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (hasPendingUndo) {
          onUndo();
        } else {
          onRecallLast();
        }
        return;
      }
      if (key === "m") {
        event.preventDefault();
        onToggleMute();
        return;
      }
      if (key === "0") {
        event.preventDefault();
        onResetToExpo();
        return;
      }
      if (activeView === "tickets" && /^[1-9]$/.test(key)) {
        const idx = Number.parseInt(key, 10) - 1;
        const order = renderedOrders[idx];
        if (!order || order.status === "served") {
          return;
        }
        const allChecked =
          order.items.length > 0 && order.items.every((item) => item.checkedOff);
        const action = getNextAction(order.status, isAr, allChecked);
        const otherStationCooking =
          stationFilter !== undefined &&
          stationFilter !== "all" &&
          order.items.some((item) => item.station !== stationFilter && !item.checkedOff);
        if (!action || (action.next === "served" && otherStationCooking)) {
          return;
        }
        event.preventDefault();
        onAdvance(order, action.next);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeView,
    hasPendingUndo,
    isAr,
    onAdvance,
    onRecallLast,
    onResetToExpo,
    onToggleMute,
    onUndo,
    renderedOrders,
    stationFilter,
  ]);
}
