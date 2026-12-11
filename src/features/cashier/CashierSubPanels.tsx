/** Cashier hold approval queue and reservation arrival check-in panels. */
import { useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import type { KitchenOrder } from "@/app/store/store-context";
import { Alert02Icon, AppIcon, SparklesIcon } from "@/components/icons";
import { IdentityMismatchBadge } from "@/features/admin/IdentityMismatchBadge";
import { ConfirmActionDialog, type ConfirmDetailRow } from "@/components/shared/ConfirmActionDialog";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { toast } from "@/components/ui/toast"; import type { ForceCloseResult } from "@/features/staff/force-close-result";
import type {
  FloorTableDoc,
  StaffReservationDoc,
  TableSeatChanges,
  UpdateReservationStatusResult,
} from "@/data/api";
import type { ReservationStatus } from "@/domain/contracts";
import {
  formatAssignedTablesLabel,
  formatOccasionLabel,
  formatZoneLabel,
  getEffectiveReservationStatus,
  resolveReservationTiming,
} from "@/domain/reservation-engine";
import { CashierReceiptsPanel } from "@/features/cashier/CashierReceiptsPanel";
import { OccupiedTablesStrip } from "@/features/staff/OccupiedTablesStrip";
import { SeatReservationDialog } from "@/features/staff/SeatReservationDialog";
import { StaffNewBookingButton } from "@/features/staff/StaffNewBookingDialog";
import { cn } from "@/lib/utils";

export { CashierReceiptsPanel };

interface PendingResConfirm {
  readonly res: StaffReservationDoc;
  readonly nextStatus: ReservationStatus;
  readonly successEn: string;
  readonly successAr: string;
  readonly toastType: "success" | "info";
}

function formatCashierReservationStatus(
  status: ReservationStatus,
  isAr: boolean,
): string {
  switch (status) {
    case "confirmed":
      return isAr ? "مؤكد" : "Confirmed";
    case "seated":
      return isAr ? "تم التسكين" : "Seated";
    case "completed":
      return isAr ? "مكتمل" : "Completed";
    case "cancelled":
      return isAr ? "ملغي" : "Cancelled";
    case "no_show":
      return isAr ? "لم يحضر" : "No-Show";
  }
}

export function CashierReservationsPanel({
  reservations,
  occupiedTables,
  orders = [],
  nowMs,
  onUpdateStatus,
  onForceCloseTable,
  seatChanges,
}: {
  readonly reservations: ReadonlyArray<StaffReservationDoc>;
  readonly occupiedTables: ReadonlyArray<FloorTableDoc>;
  readonly orders?: ReadonlyArray<KitchenOrder>;
  readonly nowMs: number;
  readonly onUpdateStatus: (
    code: string,
    status: ReservationStatus,
    tableNumber?: string,
  ) => Promise<UpdateReservationStatusResult>;
  readonly onForceCloseTable: (tableNumber: string, expectedSessionId?: string) => Promise<ForceCloseResult>;
  readonly seatChanges?: TableSeatChanges;
}) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const [pending, setPending] = useState<PendingResConfirm | null>(null);
  const [seatTarget, setSeatTarget] = useState<StaffReservationDoc | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const handleStatusChange = async (
    res: StaffReservationDoc,
    nextStatus: ReservationStatus,
    successEn: string,
    successAr: string,
    toastType: "success" | "info",
    tableNumber?: string,
  ): Promise<boolean> => {
    const result = await onUpdateStatus(res.code, nextStatus, tableNumber);
    if (result.ok) {
      toast.add({ type: toastType, title: isAr ? successAr : successEn });
      return true;
    }
    toast.add({
      type: "error",
      title: isAr
        ? (result.errorAr ?? "تعذر تحديث حالة الحجز")
        : (result.errorEn ?? "Could not update reservation status"),
    });
    return false;
  };

  const confirmConfig = useMemo(() => {
    if (!pending) {
      return null;
    }
    const res = pending.res;
    const details: Array<ConfirmDetailRow> = [
      { label: isAr ? "الحجز" : "Reservation", value: `#${res.code} · ${res.name}` },
      {
        label: isAr ? "الموعد والعدد" : "Slot & party",
        value: `${res.date} · ${res.time} · ${res.guests} ${isAr ? "أفراد" : "guests"}`,
      },
      {
        label: isAr ? "الترابيزات" : "Tables",
        value:
          res.assignedTableNumbers && res.assignedTableNumbers.length > 0
            ? formatAssignedTablesLabel(res.assignedTableNumbers, isAr)
            : "-",
      },
    ];

    if (pending.nextStatus === "completed") {
      return {
        tone: "warning" as const,
        title: isAr
          ? `إنهاء الزيارة وتحرير الترابيزة لـ #${res.code}؟`
          : `Complete visit & release table for #${res.code}?`,
        description: isAr
          ? "سيتم إنهاء الحجز وإغلاق جلسة الترابيزة المرتبطة به فوراً."
          : "Marks this reservation completed and closes its linked table session immediately.",
        details,
        warningNote: isAr
          ? "تأكد أن الضيوف غادروا وتمت تسوية الحساب بالكامل."
          : "Confirm the party has finished and settled their check.",
        confirmLabel: isAr ? "إنهاء وتحرير" : "Complete & Release",
      };
    }

    if (pending.nextStatus === "no_show") {
      return {
        tone: "warning" as const,
        title: isAr
          ? `تسجيل عدم حضور لـ #${res.code}؟`
          : `Mark #${res.code} as No-Show?`,
        description: isAr
          ? "سيتم تحرير الترابيزة المحجوزة وتسجيل عدم حضور على الضيف."
          : "Releases the assigned table(s) and logs a no-show on this booking.",
        details,
        warningNote: undefined,
        confirmLabel: isAr ? "تأكيد عدم الحضور" : "Confirm No-Show",
      };
    }

    return {
      tone: "destructive" as const,
      title: isAr ? `إلغاء حجز #${res.code}؟` : `Cancel reservation #${res.code}?`,
      description: isAr
        ? "سيتم إلغاء الحجز نهائياً وتحرير الترابيزات وإرسال إشعار إلغاء للضيف."
        : "Cancels this booking permanently, releases assigned tables, and emails the guest.",
      details,
      warningNote: isAr
        ? "لا يمكن إعادة فتح الحجز بعد إلغائه."
        : "Cancelled bookings cannot be reopened.",
      confirmLabel: isAr ? "تأكيد الإلغاء" : "Confirm Cancel",
    };
  }, [isAr, pending]);

  return (
    <div className="flex flex-col gap-5">
      <OccupiedTablesStrip
        occupiedTables={occupiedTables}
        orders={orders}
        nowMs={nowMs}
        onForceCloseTable={onForceCloseTable}
        seatChanges={seatChanges}
      />

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-foreground">
          {isAr ? "الحجوزات" : "Reservations"}
        </h2>
        <StaffNewBookingButton />
      </div>

      {reservations.length === 0 ? (
        <Empty className="rounded-[24px] bg-card py-14 shadow-card">
          <EmptyHeader>
            <EmptyTitle>
              {isAr ? "لا توجد حجوزات مطابقة" : "No reservations found"}
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {reservations.map((res) => {
            const effectiveStatus = getEffectiveReservationStatus(res, nowMs);
            const timing = resolveReservationTiming(res);
            const canReinstateNoShow =
              effectiveStatus === "no_show" &&
              res.status === "no_show" &&
              timing !== null &&
              timing.graceExpiresAtMs > nowMs;
            const canMarkNoShow = timing === null || timing.startMs <= nowMs;

            const statusDotCls =
              effectiveStatus === "seated" || effectiveStatus === "completed"
                ? "bg-status-ready"
                : effectiveStatus === "cancelled"
                  ? "bg-destructive"
                  : effectiveStatus === "no_show"
                    ? "bg-muted-foreground"
                    : "bg-primary";

            const statusTextCls =
              effectiveStatus === "seated" || effectiveStatus === "completed"
                ? "text-status-ready"
                : effectiveStatus === "cancelled"
                  ? "text-destructive"
                  : effectiveStatus === "no_show"
                    ? "text-muted-foreground"
                    : "text-primary-ink dark:text-primary";

            return (
              <div
                key={res.code}
                className="flex flex-col justify-between gap-4 rounded-[24px] bg-card p-4 shadow-card"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <bdi
                        dir="ltr"
                        className="text-xs font-bold text-primary-ink tabular-price"
                      >
                        #{res.code}
                      </bdi>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 text-xs font-bold",
                          statusTextCls,
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn("size-1.5 rounded-full", statusDotCls)}
                        />
                        <span>
                          {formatCashierReservationStatus(effectiveStatus, isAr)}
                        </span>
                      </span>
                    </div>

                    {res.occasion && res.occasion !== "none" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-primary-ink dark:text-primary">
                        <AppIcon icon={SparklesIcon} size={11} />
                        <span>{formatOccasionLabel(res.occasion, isAr)}</span>
                      </span>
                    ) : null}
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-foreground">
                      {res.name}
                    </h3>
                    <p className="text-xs text-muted-foreground tabular-price">
                      <bdi dir="ltr">{res.date}</bdi> ·{" "}
                      <bdi dir="ltr">{res.time}</bdi> ·{" "}
                      <bdi dir="ltr">{res.guests}</bdi>{" "}
                      {isAr ? "أفراد" : "guests"}
                      {res.seatingDurationMinutes ? (
                        <>
                          {" "}
                          · <bdi dir="ltr">{res.seatingDurationMinutes}m</bdi>
                        </>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-price">
                      <bdi dir="ltr">{res.phone}</bdi>
                    </p>
                  </div>

                  {(res.assignedTableNumbers &&
                    res.assignedTableNumbers.length > 0) ||
                  res.assignedZone ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {res.assignedTableNumbers &&
                      res.assignedTableNumbers.length > 0 ? (
                        <span className="font-bold text-foreground tabular-price">
                          {formatAssignedTablesLabel(
                            res.assignedTableNumbers,
                            isAr,
                          )}
                        </span>
                      ) : null}
                      {res.assignedTableNumbers &&
                      res.assignedTableNumbers.length > 0 &&
                      res.assignedZone ? (
                        <span aria-hidden="true" className="text-muted-foreground">
                          ·
                        </span>
                      ) : null}
                      {res.assignedZone ? (
                        <span className="font-normal text-muted-foreground">
                          {formatZoneLabel(res.assignedZone, isAr)}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {res.identityMismatchFlag || res.repeatedNoShowFlag ? (
                    <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-primary-ink dark:text-primary">
                      {res.identityMismatchFlag ? (
                        <IdentityMismatchBadge reservationId={res._id} isAr={isAr} />
                      ) : null}
                      {res.repeatedNoShowFlag ? (
                        <span className="inline-flex items-center gap-1">
                          <AppIcon icon={Alert02Icon} size={12} />
                          <span>
                            {isAr
                              ? `تكرار عدم حضور (${res.priorNoShowCount ?? 2})`
                              : `Repeat No-Show (${res.priorNoShowCount ?? 2})`}
                          </span>
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {res.specialRequest?.trim() ? (
                    <div className="rounded-2xl bg-surface-tint px-3 py-2 text-xs leading-snug text-foreground">
                      <span className="font-bold text-muted-foreground">
                        {isAr ? "ملاحظة: " : "Note: "}
                      </span>
                      {res.specialRequest.trim()}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {effectiveStatus === "confirmed" ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 flex-1 rounded-full text-xs font-bold"
                        onClick={() => setSeatTarget(res)}
                      >
                        {isAr ? "تسجيل وصول وتسكين" : "Check In & Seat"}
                      </Button>
                      {canMarkNoShow ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 rounded-full bg-surface-tint px-3 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground"
                          onClick={() =>
                            setPending({
                              res,
                              nextStatus: "no_show",
                              successEn: `Marked No-Show #${res.code}`,
                              successAr: `تم تسجيل لم يحضر #${res.code}`,
                              toastType: "info",
                            })
                          }
                        >
                          {isAr ? "لم يحضر" : "No-Show"}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 rounded-full bg-destructive/10 px-3 text-xs font-bold text-destructive hover:bg-destructive/15"
                        onClick={() =>
                          setPending({
                            res,
                            nextStatus: "cancelled",
                            successEn: `Cancelled #${res.code}`,
                            successAr: `تم إلغاء حجز #${res.code}`,
                            toastType: "info",
                          })
                        }
                      >
                        {isAr ? "إلغاء" : "Cancel"}
                      </Button>
                    </>
                  ) : effectiveStatus === "seated" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 flex-1 rounded-full bg-status-ready-bg text-xs font-bold text-status-ready hover:bg-status-ready/20"
                      onClick={() =>
                        setPending({
                          res,
                          nextStatus: "completed",
                          successEn: `Completed visit & closed table for #${res.code}`,
                          successAr: `تم إنهاء الزيارة وإغلاق الترابيزة لـ #${res.code}`,
                          toastType: "success",
                        })
                      }
                    >
                      {isAr
                        ? "إنهاء الزيارة وتحرير الترابيزة"
                        : "Complete & Release Table"}
                    </Button>
                  ) : effectiveStatus === "no_show" ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 flex-1 rounded-full bg-surface-tint text-xs font-bold text-foreground hover:bg-secondary"
                        onClick={() => setSeatTarget(res)}
                      >
                        {isAr ? "تسكين متأخر" : "Seat Late"}
                      </Button>
                      {canReinstateNoShow ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 rounded-full bg-surface-tint px-3 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground"
                          onClick={() =>
                            void handleStatusChange(
                              res,
                              "confirmed",
                              `Reinstated #${res.code}`,
                              `تم إعادة تأكيد #${res.code}`,
                              "success",
                            )
                          }
                        >
                          {isAr ? "إعادة التأكيد" : "Reinstate"}
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SeatReservationDialog
        reservation={seatTarget}
        occupiedTables={occupiedTables}
        busy={confirmBusy}
        onOpenChange={(open) => !open && setSeatTarget(null)}
        onConfirm={async (tableNumber) => {
          if (!seatTarget) { return; }
          setConfirmBusy(true);
          try {
            const ok = await handleStatusChange(seatTarget, "seated", `Checked in & seated ${seatTarget.name}`, `تم تسجيل وصول وتسكين ${seatTarget.name}`, "success", tableNumber);
            if (ok) { setSeatTarget(null); }
          } finally {
            setConfirmBusy(false);
          }
        }}
      />

      {confirmConfig && pending ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => !open && setPending(null)}
          title={confirmConfig.title}
          description={confirmConfig.description}
          tone={confirmConfig.tone}
          details={confirmConfig.details}
          warningNote={confirmConfig.warningNote}
          confirmLabel={confirmConfig.confirmLabel}
          cancelLabel={isAr ? "تراجع" : "Go Back"}
          busy={confirmBusy}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              await handleStatusChange(
                pending.res,
                pending.nextStatus,
                pending.successEn,
                pending.successAr,
                pending.toastType,
              );
              setPending(null);
            } finally {
              setConfirmBusy(false);
            }
          }}
        />
      ) : null}
    </div>
  );
}
