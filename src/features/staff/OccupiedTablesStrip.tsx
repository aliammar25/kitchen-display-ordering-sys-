/** Live horizontal strip of currently occupied dining tables with force-close controls. */
import { useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import type { KitchenOrder } from "@/app/store/store-context";
import {
  ConfirmActionDialog,
  type ConfirmDetailRow,
} from "@/components/shared/ConfirmActionDialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { FloorTableDoc, SeatChangeResult, SeatRef, TableSeatChanges } from "@/data/api";
import { amountStillDuePiasters, formatEgp } from "@/domain/money";
import { formatZoneLabel } from "@/domain/reservation-engine";
import { MergeSeatsDialog } from "@/features/staff/MergeSeatsDialog";
import type { ForceCloseResult } from "@/features/staff/force-close-result";

function formatOpenDuration(
  openedAtMs: number | undefined,
  nowMs: number,
  isAr: boolean,
): string {
  if (!openedAtMs) {
    return isAr ? "جلسة نشطة" : "Active session";
  }
  const mins = Math.max(1, Math.round((nowMs - openedAtMs) / 60_000));
  if (mins < 60) {
    return isAr ? `مفتوحة منذ ${mins} دقيقة` : `Open for ${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return isAr ? `مفتوحة منذ ${hrs} س ${rem} د` : `Open for ${hrs}h ${rem}m`;
}

export function seatChangeToast(
  result: SeatChangeResult,
  kind: "add" | "remove",
  tableNumber: string,
  isAr: boolean,
): string {
  if (result.ok) {
    if (kind === "add") {
      return isAr ? `اتضاف كرسي لترابيزة T${tableNumber}` : `Added a seat to Table T${tableNumber}`;
    }
    return isAr ? `اتشال كرسي من ترابيزة T${tableNumber}` : `Removed an added seat from Table T${tableNumber}`;
  }
  switch (result.reason) {
    case "max_extra_seats":
      return isAr
        ? "وصلت لأقصى عدد كراسي إضافية للترابيزة دي"
        : "This table already has the most extra seats allowed";
    case "seats_taken":
      return isAr
        ? "كل الكراسي عليها ضيوف، مينفعش تشيل كرسي دلوقتي"
        : "Every seat has a guest, so no seat can be removed now";
    case "no_active_session":
      return isAr ? "الترابيزة دي اتقفلت خلاص" : "This table is already closed";
    case "no_extra_seats":
      return isAr ? "مفيش كراسي مضافة للترابيزة دي" : "This table has no added seats";
    default:
      return kind === "add"
        ? isAr
          ? "مقدرناش نزوّد كرسي"
          : "Could not add a seat"
        : isAr
          ? "مقدرناش نشيل الكرسي"
          : "Could not remove the seat";
  }
}


export function OccupiedTablesStrip({
  occupiedTables,
  orders,
  nowMs,
  onForceCloseTable,
  seatChanges,
}: {
  readonly occupiedTables: ReadonlyArray<FloorTableDoc>;
  readonly orders: ReadonlyArray<KitchenOrder>;
  readonly nowMs?: number;
  readonly onForceCloseTable: (
    tableNumber: string,
    expectedSessionId?: string,
  ) => Promise<ForceCloseResult>;
  /** Add or take back seats on an occupied table for this visit (live backend only). */
  readonly seatChanges?: TableSeatChanges;
}) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const [selection, setSelection] = useState<{
    readonly table: FloorTableDoc;
    readonly checkedAtMs: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [changingSeatsFor, setChangingSeatsFor] = useState<string | null>(null);
  const [mergeTable, setMergeTable] = useState<FloorTableDoc | null>(null);

  const mergeSeats = async (oldSeat: SeatRef, newSeat: SeatRef) => {
    if (!seatChanges || !mergeTable) {
      return;
    }
    const tableNumber = mergeTable.number;
    setChangingSeatsFor(tableNumber);
    try {
      const ok = await seatChanges.merge(tableNumber, oldSeat, newSeat);
      if (ok) {
        setMergeTable(null);
      }
      toast.add({
        type: ok ? "info" : "error",
        title: ok
          ? isAr ? `${newSeat.name} رجع لكرسيه على T${tableNumber}` : `${newSeat.name} is back in their seat at T${tableNumber}`
          : isAr ? "الكراسي اتغيرت أو الاتصال وقع. جرب تاني." : "The seats changed or the connection dropped. Try again.",
      });
    } finally {
      setChangingSeatsFor(null);
    }
  };

  const changeSeats = async (tableNumber: string, kind: "add" | "remove") => {
    if (!seatChanges) {
      return;
    }
    setChangingSeatsFor(tableNumber);
    try {
      const result = await seatChanges[kind](tableNumber);
      toast.add({
        type: result.ok ? "info" : "error",
        title: seatChangeToast(result, kind, tableNumber, isAr),
      });
    } finally {
      setChangingSeatsFor(null);
    }
  };

  const selectedTable = selection?.table ?? null;

  const dialogConfig = useMemo(() => {
    if (!selection) {
      return null;
    }
    const { table: activeTable, checkedAtMs } = selection;
    const openOrders = orders.filter(
      (o) =>
        o.tableNumber === activeTable.number &&
        o.status !== "cancelled" &&
        (o.paymentStatus === "unpaid" || o.status !== "served"),
    );
    const unpaidTotal = openOrders
      .filter((o) => o.paymentStatus === "unpaid")
      .reduce((sum, o) => sum + amountStillDuePiasters(o), 0);
    const dinerList =
      activeTable.activeDiners.length > 0
        ? activeTable.activeDiners.map((d) => d.name).join("، ")
        : isAr
          ? "لا يوجد ضيوف مسجلون"
          : "No named diners";

    const details: Array<ConfirmDetailRow> = [
      {
        label: isAr ? "الترابيزة والمنطقة" : "Table & zone",
        value: `T${activeTable.number} · ${formatZoneLabel(activeTable.zone, isAr)}`,
      },
      {
        label: isAr ? "الضيوف الجالسون" : "Seated diners",
        value: `${activeTable.activeDiners.length}/${activeTable.seats}, ${dinerList}`,
      },
      {
        label: isAr ? "مدة الجلسة" : "Session duration",
        value: formatOpenDuration(
          activeTable.openedAtMs,
          nowMs ?? checkedAtMs,
          isAr,
        ),
      },
      {
        label: isAr ? "الطلبات النشطة" : "Open orders on table",
        value:
          openOrders.length === 0
            ? isAr
              ? "لا توجد طلبات مفتوحة"
              : "None"
            : isAr
              ? `${openOrders.length} طلب (${unpaidTotal > 0 ? `غير مدفوع: ${formatEgp(unpaidTotal, "ar")}` : "مدفوع"})`
              : `${openOrders.length} open (${unpaidTotal > 0 ? `Unpaid: ${formatEgp(unpaidTotal, "en")}` : "Paid"})`,
      },
    ];

    return {
      title: isAr
        ? `تقفل وتفضّي ترابيزة T${activeTable.number}؟`
        : `Close & release Table T${activeTable.number}?`,
      description: isAr
        ? "راجع الضيوف والطلبات المفتوحة قبل ما تقفل. مفيش رجوع بعدها."
        : "Review seated guests and open checks before releasing. This action cannot be undone.",
      details,
      warningNote:
        unpaidTotal > 0
          ? isAr
            ? `تنبيه: يوجد رصيد غير مدفوع (${formatEgp(unpaidTotal, "ar")}) على هذه الترابيزة. إغلاق الترابيزة سيمسح السلة المشتركة ويفصل الضيوف فوراً. الطلبات اللي المطبخ لسه مبدأهاش هتتلغي وتترجع فلوسها، واللي بتتحضر هتتسجل إنها اتقدمت.`
            : `Warning: This table still has ${formatEgp(unpaidTotal, "en")} in unpaid counter holds. Closing immediately clears the shared bag and disconnects guests. Orders the kitchen has not started are cancelled and refunded; dishes already cooking are marked served.`
          : isAr
            ? "إغلاق الترابيزة يمسح أي أصناف غير مرسلة في السلة المشتركة ويجعلها متاحة فوراً لضيوف جدد. الطلبات اللي المطبخ لسه مبدأهاش هتتلغي وتترجع فلوسها، واللي بتتحضر هتتسجل إنها اتقدمت."
            : "Closing immediately clears any unsubmitted items in the shared bag and releases the table for new guests. Orders the kitchen has not started are cancelled and refunded; dishes already cooking are marked served.",
    };
  }, [isAr, nowMs, orders, selection]);

  if (occupiedTables.length === 0) {
    return null;
  }

  return (
    <div className="rounded-[24px] bg-card p-5 shadow-card">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">
          {isAr
            ? `الترابيزات المشغولة (${occupiedTables.length})`
            : `Occupied Tables (${occupiedTables.length})`}
        </h3>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {occupiedTables.map((table) => {
          const openCount = orders.filter(
            (o) =>
              o.tableNumber === table.number &&
              o.status !== "cancelled" &&
              (o.paymentStatus === "unpaid" || o.status !== "served"),
          ).length;
          return (
            <div
              key={table.number}
              className="flex items-center justify-between gap-3 rounded-2xl bg-surface-tint px-3.5 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground tabular-price">
                    <span
                      aria-hidden="true"
                      className="size-1.5 rounded-full bg-primary"
                    />
                    T{table.number}
                  </span>
                  <span className="font-normal text-muted-foreground tabular-price">
                    {table.activeDiners.length}/{table.seats}{" "}
                    {isAr ? "جالسين" : "seated"}
                    {table.extraSeats ? ` · +${table.extraSeats} ${isAr ? "مضافة" : "added"}` : ""}
                  </span>
                  {openCount > 0 ? (
                    <span className="font-bold text-primary-ink tabular-price dark:text-primary">
                      · {openCount} {isAr ? "مفتوح" : "open"}
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {table.activeDiners.length > 0
                    ? table.activeDiners.map((d) => d.name).join(", ")
                    : formatZoneLabel(table.zone, isAr)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {seatChanges && table.extraSeats ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={changingSeatsFor === table.number}
                    onClick={() => void changeSeats(table.number, "remove")}
                    aria-label={
                      isAr
                        ? `شيل كرسي مضاف من ترابيزة T${table.number}`
                        : `Remove an added seat from Table T${table.number}`
                    }
                    className="h-7 shrink-0 rounded-full bg-card px-3 text-xs font-bold text-foreground hover:bg-secondary"
                  >
                    {isAr ? "− كرسي" : "− Seat"}
                  </Button>
                ) : null}
                {seatChanges && table.activeDiners.length > 1 ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={changingSeatsFor === table.number}
                    onClick={() => setMergeTable(table)}
                    aria-label={isAr ? `ضيف رجع بموبايل تاني على ترابيزة T${table.number}` : `A guest at Table T${table.number} is back on another phone`}
                    className="h-7 shrink-0 rounded-full bg-card px-3 text-xs font-bold text-foreground hover:bg-secondary"
                  >
                    {isAr ? "نفس الضيف" : "Same guest"}
                  </Button>
                ) : null}
                {seatChanges ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={changingSeatsFor === table.number}
                    onClick={() => void changeSeats(table.number, "add")}
                    aria-label={
                      isAr
                        ? `إضافة كرسي لترابيزة T${table.number}`
                        : `Add a seat to Table T${table.number}`
                    }
                    className="h-7 shrink-0 rounded-full bg-card px-3 text-xs font-bold text-foreground hover:bg-secondary"
                  >
                    {isAr ? "+ كرسي" : "+ Seat"}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    setSelection({ table, checkedAtMs: Date.now() })
                  }
                  className="h-7 shrink-0 rounded-full bg-destructive/10 px-3 text-xs font-bold text-destructive hover:bg-destructive/15"
                >
                  {isAr ? "إغلاق" : "Close"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {mergeTable ? (
        <MergeSeatsDialog
          table={mergeTable}
          isAr={isAr}
          busy={changingSeatsFor === mergeTable.number}
          onConfirm={(oldSeat, newSeat) => void mergeSeats(oldSeat, newSeat)}
          onClose={() => setMergeTable(null)}
        />
      ) : null}

      {dialogConfig && selectedTable ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => !open && setSelection(null)}
          tone="destructive"
          title={dialogConfig.title}
          description={dialogConfig.description}
          details={dialogConfig.details}
          warningNote={dialogConfig.warningNote}
          confirmLabel={isAr ? "اقفل الترابيزة" : "Confirm Close Table"}
          cancelLabel={isAr ? "تراجع" : "Go Back"}
          busy={busy}
          onConfirm={async () => {
            setBusy(true);
            try {
              const result = await onForceCloseTable(
                selectedTable.number,
                selectedTable.activeSessionId,
              );
              const num = selectedTable.number;
              if (result.ok) {
                setSelection(null);
              }
              toast.add({
                type: result.ok ? "info" : "error",
                title: result.ok
                  ? isAr
                    ? `ترابيزة T${num} اتقفلت واتفضّت`
                    : `Closed & released Table T${num}`
                  : result.sessionChanged
                    ? isAr
                      ? "الترابيزة دي اتغيرت من ساعة ما فتحت الشاشة. راجع الترابيزة تاني قبل ما تقفلها."
                      : "This table changed since you opened the dialog. Check the table again before closing it."
                    : isAr
                      ? "مقدرناش نقفل الترابيزة. اتأكد من الاتصال وجرب تاني."
                      : "Couldn't close the table. Check the connection and try again.",
              });
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
    </div>
  );
}
