/** Inline confirmation card shown after submitting a reservation from the homepage. */
import { Link } from "@tanstack/react-router";
import {
  Alert02Icon,
  AppIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  QrCode01Icon,
} from "@/components/icons";
import type { TableReservation } from "@/domain/contracts";
import { formatGuestCount } from "@/domain/formatters";
import {
  formatAssignedTablesLabel,
  formatZoneLabel,
  OPERATING_TIME_SLOTS,
} from "@/domain/reservation-engine";
import { cn } from "@/lib/utils";

function formatSlotLabel(slot: string, isAr: boolean): string {
  if (!isAr) {
    return slot;
  }
  return (
    OPERATING_TIME_SLOTS.find((entry) => entry.value === slot)?.labelAr ?? slot
  );
}

export function HomeReservationStatusCard({
  reservation,
  isAr,
}: {
  readonly reservation: TableReservation;
  readonly isAr: boolean;
}) {
  const isRunningLate = reservation.status === "no_show";
  const isInactive = reservation.status === "cancelled";

  const statusPrefix =
    reservation.status === "seated"
      ? isAr
        ? "تم التسكين "
        : "Seated "
      : reservation.status === "completed"
        ? isAr
          ? "مكتمل "
          : "Completed "
        : reservation.status === "cancelled"
          ? isAr
            ? "حجز ملغي "
            : "Cancelled "
          : isRunningLate
            ? isAr
              ? "متأخر "
              : "Running late "
            : isAr
              ? "حجز مؤكد "
              : "Confirmed ";

  return (
    <div
      data-surface={isInactive ? "dark-pass" : undefined}
      className={cn(
        "flex flex-col gap-2 rounded-[24px] p-3.5 text-xs shadow-card",
        isInactive
          ? "bg-pass text-pass-foreground"
          : "bg-card text-foreground",
      )}
    >
      <div
        className={cn(
          "flex items-start gap-2 font-bold",
          isInactive ? "text-primary" : isRunningLate ? "text-primary-ink" : "text-status-ready",
        )}
      >
        <AppIcon
          icon={
            reservation.status === "cancelled"
              ? Cancel01Icon
              : reservation.status === "no_show"
                ? Alert02Icon
                : CheckmarkCircle02Icon
          }
          size={15}
          className={cn(
            "mt-0.5 shrink-0",
            isInactive ? "text-primary" : isRunningLate ? "text-primary-ink" : "text-status-ready",
          )}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {statusPrefix}
            <bdi dir="ltr" className="tabular-price">
              #{reservation.id}
            </bdi>{" "}
            ({formatGuestCount(reservation.guests, isAr)} ·{" "}
            <bdi dir="ltr" className="tabular-price">
              {reservation.date}
            </bdi>{" "}
            ·{" "}
            <bdi dir="ltr" className="tabular-price">
              {formatSlotLabel(reservation.time, isAr)}
            </bdi>
            )
          </span>
          {reservation.assignedTableNumbers &&
          reservation.assignedTableNumbers.length > 0 ? (
            <span
              className={cn(
                "text-xs font-normal",
                isInactive ? "text-pass-muted" : "text-muted-foreground",
              )}
            >
              {formatAssignedTablesLabel(
                reservation.assignedTableNumbers,
                isAr,
              )}
              {reservation.assignedZone
                ? ` · ${formatZoneLabel(reservation.assignedZone, isAr)}`
                : ""}
            </span>
          ) : null}
          {isRunningLate ? (
            <span className="text-xs font-normal text-muted-foreground">
              {isAr
                ? "مهلة الحجز خلصت، بس لو ترابيزتك فاضية تقدر تقعد بكود الحجز خلال ساعة من الميعاد."
                : "Your hold has passed, but if your table is free you can still sit with this code within an hour of your time."}
            </span>
          ) : null}
        </div>
      </div>
      {reservation.manageToken ? (
        <Link
          to="/reserve/manage/$token"
          params={{ token: reservation.manageToken }}
          className="inline-flex w-fit items-center gap-1.5 rounded-full bg-status-ready px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-status-ready/90"
        >
          <AppIcon icon={QrCode01Icon} size={13} />
          <span>
            {isAr ? "التذكرة والطباعة والتعديل" : "Open Ticket & Manage"}
          </span>
        </Link>
      ) : null}
    </div>
  );
}
