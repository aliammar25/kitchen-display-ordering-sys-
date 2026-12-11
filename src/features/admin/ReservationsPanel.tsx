/** Admin/host reservation management board for check-in, no-show, and cancellation. */
import { useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { AppIcon, Delete02Icon, Search01Icon, SparklesIcon } from "@/components/icons";
import { ConfirmActionDialog, type ConfirmDetailRow } from "@/components/shared/ConfirmActionDialog";
import { useNowTick } from "@/components/shared/use-now-tick";
import { FilterRail } from "@/components/shared/FilterRail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import type { StaffReservationDoc } from "@/data/api";
import type { ReservationStatus } from "@/domain/contracts";
import {
  formatAssignedTablesLabel,
  formatOccasionLabel,
  formatZoneLabel,
  getEffectiveReservationStatus,
  resolveReservationTiming,
} from "@/domain/reservation-engine";
import type { AdminDashboardData } from "@/features/admin/AdminDataBridge";
import { IdentityMismatchBadge } from "@/features/admin/IdentityMismatchBadge";
import { SeatReservationDialog } from "@/features/staff/SeatReservationDialog";
import { StaffNewBookingButton } from "@/features/staff/StaffNewBookingDialog";
import { StaffReservationLookupBridge } from "@/features/staff/StaffReservationLookupBridge";
import { mergeStaffReservationSearch } from "@/features/staff/staff-booking-helpers";
import { cn } from "@/lib/utils";

type ResFilter = "all" | "confirmed" | "seated" | "past";

type PendingResConfirm =
  | { readonly kind: "status"; readonly res: StaffReservationDoc; readonly nextStatus: ReservationStatus }
  | { readonly kind: "delete"; readonly res: StaffReservationDoc };

const RESERVATION_STATUS_LABELS: Readonly<
  Record<ReservationStatus, { readonly en: string; readonly ar: string }>
> = {
  confirmed: { en: "Confirmed", ar: "مؤكد" },
  seated: { en: "Seated", ar: "تم التسكين" },
  completed: { en: "Completed", ar: "مكتمل" },
  cancelled: { en: "Cancelled", ar: "ملغي" },
  no_show: { en: "No-Show", ar: "لم يحضر" },
};

function formatReservationStatusLabel(status: ReservationStatus, isAr: boolean): string {
  return isAr ? RESERVATION_STATUS_LABELS[status].ar : RESERVATION_STATUS_LABELS[status].en;
}

function matchesResFilter(
  res: StaffReservationDoc,
  filter: ResFilter,
  nowMs: number,
): boolean {
  const effectiveStatus = getEffectiveReservationStatus(res, nowMs);
  if (filter === "confirmed") { return effectiveStatus === "confirmed"; }
  if (filter === "seated") { return effectiveStatus === "seated"; }
  if (filter === "past") {
    return effectiveStatus === "completed" || effectiveStatus === "cancelled" || effectiveStatus === "no_show";
  }
  return true;
}

export function ReservationsPanel({ data }: { readonly data: AdminDashboardData }) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  const [filter, setFilter] = useState<ResFilter>("all");
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<PendingResConfirm | null>(null);
  const [seatTarget, setSeatTarget] = useState<StaffReservationDoc | null>(null);
  const [busy, setBusy] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();

  const nowMs = useNowTick();

  const filtered = useMemo(
    () =>
      data.reservations.filter((res) => {
        if (!matchesResFilter(res, filter, nowMs)) { return false; }
        if (!normalizedQuery) { return true; }
        return (
          res.code.toLowerCase().includes(normalizedQuery) ||
          res.name.toLowerCase().includes(normalizedQuery) ||
          res.phone.includes(normalizedQuery)
        );
      }),
    [data.reservations, filter, normalizedQuery, nowMs],
  );

  const executeSeat = async (tableNumber?: string) => {
    if (!seatTarget) { return; }
    setBusy(true);
    try {
      const result = await data.updateReservationStatus(seatTarget.code, "seated", tableNumber);
      if (result.ok) {
        toast.add({
          type: "success",
          title: isAr ? `تم تسكين ${seatTarget.name}` : `Seated ${seatTarget.name}`,
        });
        setSeatTarget(null);
      } else {
        toast.add({
          type: "error",
          title: isAr ? (result.errorAr ?? "تعذر تحديث الحجز") : (result.errorEn ?? "Could not update reservation"),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmed = async () => {
    if (!pending) {
      return;
    }
    setBusy(true);
    try {
      if (pending.kind === "delete") {
        const result = await data.deleteReservation(pending.res.code);
        setPending(null);
        toast.add({
          type: result.ok ? "info" : "error",
          title: result.ok
            ? isAr
              ? `تم حذف الحجز #${pending.res.code} نهائياً`
              : `Deleted reservation #${pending.res.code}`
            : isAr
              ? result.errorAr
              : result.errorEn,
        });
        return;
      }

      const result = await data.updateReservationStatus(pending.res.code, pending.nextStatus);
      setPending(null);
      if (result.ok) {
        toast.add({
          type: "info",
          title: isAr
            ? `تم تحديث حالة الحجز #${pending.res.code} إلى ${formatReservationStatusLabel(pending.nextStatus, true)}`
            : `Updated #${pending.res.code} to ${formatReservationStatusLabel(pending.nextStatus, false)}`,
        });
      } else {
        toast.add({
          type: "error",
          title: isAr
            ? (result.errorAr ?? "تعذر تحديث الحجز")
            : (result.errorEn ?? "Could not update reservation"),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmDialogConfig = useMemo(() => {
    if (!pending) {
      return null;
    }
    const res = pending.res;
    const details: Array<ConfirmDetailRow> = [
      { label: isAr ? "كود الحجز" : "Reservation code", value: `#${res.code}` },
      { label: isAr ? "الضيف والموبايل" : "Guest & phone", value: `${res.name} · ${res.phone}` },
      {
        label: isAr ? "الموعد والعدد" : "Slot & party",
        value: `${res.date} · ${res.time} · ${res.guests} ${isAr ? "أفراد" : "guests"}`,
      },
      {
        label: isAr ? "الترابيزات المخصصة" : "Assigned tables",
        value:
          res.assignedTableNumbers && res.assignedTableNumbers.length > 0
            ? `${formatAssignedTablesLabel(res.assignedTableNumbers, isAr)}${res.assignedZone ? ` (${formatZoneLabel(res.assignedZone, isAr)})` : ""}`
            : "-",
      },
    ];

    if (pending.kind === "delete") {
      return {
        tone: "destructive" as const,
        title: isAr
          ? `حذف الحجز #${res.code} نهائياً؟`
          : `Permanently delete reservation #${res.code}?`,
        description: isAr
          ? "سيتم إزالة سجل الحجز نهائياً وإغلاق أي جلسة ترابيزة مرتبطة به."
          : "This permanently deletes the reservation record and releases any linked table session.",
        details,
        warningNote: isAr
          ? "لا يمكن التراجع عن الحذف النهائي. يتم تسجيل العملية في سجل المراجعة."
          : "This cannot be undone. An entry remains in the Admin Audit Log.",
        confirmLabel: isAr ? "حذف نهائي" : "Delete Permanently",
      };
    }

    if (pending.nextStatus === "completed") {
      return {
        tone: "warning" as const,
        title: isAr
          ? `إنهاء زيارة #${res.code} وتحرير الترابيزة؟`
          : `Complete visit #${res.code} & release table?`,
        description: isAr
          ? "سيتم إنهاء الحجز وإغلاق جلسة الترابيزة المرتبطة فوراً."
          : "Marks the booking completed and closes any active linked table session immediately.",
        details,
        warningNote: isAr
          ? "تأكد من تسوية حساب الترابيزة قبل تحريرها للضيوف الجدد."
          : "Confirm the table's check is settled before releasing the table.",
        confirmLabel: isAr ? "إنهاء وتحرير الترابيزة" : "Complete & Release",
      };
    }

    if (pending.nextStatus === "no_show") {
      return {
        tone: "warning" as const,
        title: isAr
          ? `تسجيل عدم حضور لـ #${res.code}؟`
          : `Mark #${res.code} as No-Show?`,
        description: isAr
          ? "سيتم تحرير الترابيزة المحجوزة وتسجيل عدم حضور على حساب الضيف."
          : "Releases the held table(s) and increments the guest's no-show counter.",
        details,
        warningNote: undefined,
        confirmLabel: isAr ? "تأكيد عدم الحضور" : "Confirm No-Show",
      };
    }

    return {
      tone: "destructive" as const,
      title: isAr ? `إلغاء الحجز #${res.code}؟` : `Cancel reservation #${res.code}?`,
      description: isAr
        ? "سيتم إلغاء الحجز وتحرير الترابيزات وإرسال إشعار إلغاء بالبريد الإلكتروني."
        : "Cancels the booking, releases assigned tables, and emails a cancellation notice.",
      details,
      warningNote: isAr
        ? "لا يمكن إعادة فتح الحجز بعد إلغائه."
        : "Cancelled reservations cannot be reopened.",
      confirmLabel: isAr ? "تأكيد الإلغاء" : "Confirm Cancel",
    };
  }, [isAr, pending]);

  return (
    <div className="flex flex-col gap-5">
      <StaffReservationLookupBridge query={query}>
        {(serverMatches) => {
          const displayed = mergeStaffReservationSearch(
            filtered,
            serverMatches?.filter((res) => matchesResFilter(res, filter, nowMs)),
          );
          return (
      <div className="overflow-hidden rounded-[24px] bg-card shadow-card">
        <div className="flex flex-col gap-3 px-5 pt-5 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex min-w-0 items-baseline gap-1 text-sm font-bold text-foreground">
              <span className="truncate">
                {isAr ? "إدارة الحجوزات" : "Reservations Control"}
              </span>
              <span className="min-w-[2ch] shrink-0 text-xs font-normal text-muted-foreground tabular-price">
                {displayed.length}
              </span>
            </h2>
            <StaffNewBookingButton />
          </div>

          <FilterRail
            ariaLabel={isAr ? "تصفية الحجوزات" : "Filter reservations"}
            chips={(
              [
                { id: "all", en: "All", ar: "الكل" },
                { id: "confirmed", en: "Upcoming", ar: "مؤكد" },
                { id: "seated", en: "Seated", ar: "جالس الآن" },
                { id: "past", en: "Completed / Past", ar: "السابقة" },
              ] as const
            ).map((tab) => ({
              id: tab.id,
              label: isAr ? tab.ar : tab.en,
            }))}
            activeId={filter}
            onSelect={setFilter}
          />

          <div className="relative w-full sm:max-w-xs">
            <AppIcon
              icon={Search01Icon}
              size={14}
              className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isAr
                  ? "ابحث بكود الحجز أو الاسم أو الموبايل..."
                  : "Search code, guest, or phone..."
              }
              className="h-10 w-full rounded-full bg-surface-tint ps-8 text-xs"
            />
          </div>
        </div>

        {displayed.length === 0 ? (
          <p className="p-8 text-center text-xs text-muted-foreground">
            {isAr ? "لا توجد حجوزات مطابقة." : "No matching reservations."}
          </p>
        ) : (
          <div className="flex flex-col gap-1 p-2 pt-0">
            {displayed.slice(0, 40).map((res) => {
              const effectiveStatus = getEffectiveReservationStatus(res, nowMs);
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
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-xs transition-colors hover:bg-surface-tint/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <bdi
                        dir="ltr"
                        className="font-bold text-primary-ink tabular-price"
                      >
                        #{res.code}
                      </bdi>
                      <span className="max-w-full font-bold text-foreground [overflow-wrap:anywhere]">
                        {res.name}
                      </span>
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
                          {formatReservationStatusLabel(effectiveStatus, isAr)}
                        </span>
                      </span>
                      {res.assignedTableNumbers &&
                      res.assignedTableNumbers.length > 0 ? (
                        <span className="font-bold text-foreground tabular-price">
                          {formatAssignedTablesLabel(
                            res.assignedTableNumbers,
                            isAr,
                          )}
                        </span>
                      ) : null}
                      {res.assignedZone ? (
                        <span className="font-normal text-muted-foreground">
                          {formatZoneLabel(res.assignedZone, isAr)}
                        </span>
                      ) : null}
                      {res.occasion && res.occasion !== "none" ? (
                        <span className="inline-flex items-center gap-1 font-bold text-primary-ink dark:text-primary">
                          <AppIcon icon={SparklesIcon} size={11} />
                          <span>{formatOccasionLabel(res.occasion, isAr)}</span>
                        </span>
                      ) : null}
                      {res.identityMismatchFlag ? (
                        <IdentityMismatchBadge reservationId={res._id} isAr={isAr} />
                      ) : null}
                    </div>
                    <p className="mt-1 text-muted-foreground tabular-price [overflow-wrap:anywhere]">
                      <bdi dir="ltr">{res.date}</bdi> ·{" "}
                      <bdi dir="ltr">{res.time}</bdi> ·{" "}
                      {res.guests === 1
                        ? isAr
                          ? "فرد واحد"
                          : "1 guest"
                        : `${res.guests} ${isAr ? "أفراد" : "guests"}`}{" "}
                      · <bdi dir="ltr">{res.phone}</bdi>
                      {res.specialRequest?.trim()
                        ? ` · "${res.specialRequest.trim()}"`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {effectiveStatus === "confirmed" ? (
                      <>
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => setSeatTarget(res)}
                          className="h-7 rounded-full px-3 text-xs font-bold"
                        >
                          {isAr ? "تسكين" : "Seat"}
                        </Button>
                        {/* Before the booked time a no-show is a cancel. */}
                        {(resolveReservationTiming(res)?.startMs ?? 0) <= nowMs ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            onClick={() => setPending({ kind: "status", res, nextStatus: "no_show" })}
                            className="h-7 rounded-full bg-surface-tint px-2.5 text-xs font-bold text-muted-foreground hover:bg-secondary hover:text-foreground"
                          >
                            {isAr ? "لم يحضر" : "No-Show"}
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          onClick={() => setPending({ kind: "status", res, nextStatus: "cancelled" })}
                          className="h-7 rounded-full bg-destructive/10 px-2.5 text-xs font-bold text-destructive hover:bg-destructive/15"
                        >
                          {isAr ? "إلغاء" : "Cancel"}
                        </Button>
                      </>
                    ) : effectiveStatus === "seated" ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setPending({ kind: "status", res, nextStatus: "completed" })}
                        className="h-7 rounded-full bg-status-ready-bg px-3 text-xs font-bold text-status-ready hover:bg-status-ready/20"
                      >
                        {isAr ? "إنهاء وتحرير" : "Complete & Release"}
                      </Button>
                    ) : effectiveStatus === "no_show" ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setSeatTarget(res)}
                        className="h-7 rounded-full bg-surface-tint px-3 text-xs font-bold text-foreground hover:bg-secondary"
                      >
                        {isAr ? "تسكين متأخر" : "Seat Late"}
                      </Button>
                    ) : null}

                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-label={isAr ? "حذف الحجز" : "Delete reservation"}
                      onClick={() => setPending({ kind: "delete", res })}
                      className="h-7 rounded-full px-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <AppIcon icon={Delete02Icon} size={13} />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
          );
        }}
      </StaffReservationLookupBridge>

      <SeatReservationDialog
        reservation={seatTarget}
        occupiedTables={data.occupiedTables}
        busy={busy}
        onOpenChange={(open) => !open && setSeatTarget(null)}
        onConfirm={executeSeat}
      />

      {confirmDialogConfig ? (
        <ConfirmActionDialog
          open={Boolean(pending)}
          onOpenChange={(open) => !open && setPending(null)}
          title={confirmDialogConfig.title}
          description={confirmDialogConfig.description}
          tone={confirmDialogConfig.tone}
          details={confirmDialogConfig.details}
          warningNote={confirmDialogConfig.warningNote}
          confirmLabel={confirmDialogConfig.confirmLabel}
          cancelLabel={isAr ? "تراجع" : "Go Back"}
          busy={busy}
          onConfirm={executeConfirmed}
        />
      ) : null}
    </div>
  );
}
