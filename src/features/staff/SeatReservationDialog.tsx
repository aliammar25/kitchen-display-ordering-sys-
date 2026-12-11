/** Staff seat confirmation modal with optional alternate-table selection. */
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FloorTableDoc, StaffReservationDoc } from "@/data/api";
import {
  formatAssignedTablesLabel,
  formatZoneLabel,
  MAADI_FLOOR_TABLES,
} from "@/domain/reservation-engine";

export interface SeatReservationDialogProps {
  readonly reservation: StaffReservationDoc | null;
  readonly occupiedTables: ReadonlyArray<FloorTableDoc>;
  readonly busy?: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: (tableNumber?: string) => void | Promise<void>;
}

function SeatReservationBody({
  reservation,
  occupiedTables,
  busy,
  onConfirm,
}: {
  readonly reservation: StaffReservationDoc;
  readonly occupiedTables: ReadonlyArray<FloorTableDoc>;
  readonly busy: boolean;
  readonly onConfirm: (tableNumber?: string) => void | Promise<void>;
}) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const assigned = reservation.assignedTableNumbers ?? [];
  const defaultTable = assigned.length === 1 ? (assigned[0] ?? "") : "";
  const [selectedTable, setSelectedTable] = useState(defaultTable);

  const occupiedSet = new Set(occupiedTables.map((t) => t.number));
  const options = MAADI_FLOOR_TABLES.filter(
    (t) => t.seats >= reservation.guests || (assigned.length === 1 && t.number === assigned[0]),
  );
  const selectedIsOccupied = selectedTable !== "" && occupiedSet.has(selectedTable);
  const assignedOccupied =
    selectedTable === "" && assigned.some((num) => occupiedSet.has(num));

  return (
    <DialogContent showCloseButton={!busy} className="max-w-md rounded-3xl p-6">
      <DialogHeader className="gap-1.5">
        <DialogTitle className="text-base font-bold tracking-tight text-foreground">
          {isAr
            ? `تسكين #${reservation.code} · ${reservation.name}`
            : `Seat #${reservation.code} · ${reservation.name}`}
        </DialogTitle>
        <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
          <bdi dir="ltr">{reservation.date}</bdi> · <bdi dir="ltr">{reservation.time}</bdi> ·{" "}
          <bdi dir="ltr">{reservation.guests}</bdi> {isAr ? "أفراد" : "guests"}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="seat-table-select"
          className="text-xs font-bold text-foreground"
        >
          {isAr ? "الترابيزة" : "Table"}
        </label>
        <select
          id="seat-table-select"
          value={selectedTable}
          disabled={busy}
          onChange={(e) => setSelectedTable(e.target.value)}
          className="h-10 w-full rounded-2xl border border-border bg-surface-tint px-3 text-xs font-bold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {assigned.length !== 1 ? (
            <option value="">
              {assigned.length > 1
                ? `${formatAssignedTablesLabel(assigned, isAr)} (${isAr ? "المحجوزة" : "Assigned"})`
                : isAr
                  ? "بدون تحديد ترابيزة"
                  : "Keep unassigned"}
            </option>
          ) : null}
          {options.map((t) => {
            const isAssigned = assigned.length === 1 && t.number === assigned[0];
            const isOcc = occupiedSet.has(t.number);
            return (
              <option key={t.number} value={t.number}>
                {`T${t.number} · ${t.seats} ${isAr ? "كراسي" : "seats"} · ${formatZoneLabel(t.zone, isAr)}`}
                {isAssigned ? (isAr ? " (المحجوزة)" : " (Assigned)") : ""}
                {isOcc ? (isAr ? " · مشغولة" : " · Occupied") : ""}
              </option>
            );
          })}
        </select>
      </div>

      {selectedIsOccupied || assignedOccupied ? (
        <div
          role="alert"
          className="rounded-2xl border border-primary/35 bg-primary/10 px-3.5 py-2.5 text-xs leading-relaxed text-primary-ink dark:text-primary"
        >
          {isAr
            ? "الترابيزة دي عليها جلسة شغالة دلوقتي. اختار ترابيزة فاضية تانية أو اقفلها الأول."
            : "This table currently has an active session. Pick a free table or close it first."}
        </div>
      ) : null}

      {reservation.status === "no_show" ? (
        <p className="rounded-2xl bg-surface-tint px-3.5 py-2 text-xs text-muted-foreground">
          {isAr
            ? "تسكين الوصول المتأخر هيلغي علامة عدم الحضور من حساب الضيف."
            : "Seating this late arrival will remove the no-show strike from the guest."}
        </p>
      ) : null}

      <DialogFooter className="mt-1 flex-row justify-end gap-2">
        <DialogClose
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              className="h-9 rounded-full px-4 text-xs font-bold"
            />
          }
        >
          {isAr ? "تراجع" : "Cancel"}
        </DialogClose>
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => void onConfirm(selectedTable || undefined)}
          className="h-9 rounded-full px-4 text-xs font-bold"
        >
          {isAr ? "تأكيد التسكين" : "Confirm Seat"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function SeatReservationDialog({
  reservation,
  occupiedTables,
  busy = false,
  onOpenChange,
  onConfirm,
}: SeatReservationDialogProps) {
  return (
    <Dialog
      open={Boolean(reservation)}
      onOpenChange={(next) => !busy && onOpenChange(next)}
    >
      {reservation ? (
        <SeatReservationBody
          key={reservation._id}
          reservation={reservation}
          occupiedTables={occupiedTables}
          busy={busy}
          onConfirm={onConfirm}
        />
      ) : null}
    </Dialog>
  );
}
