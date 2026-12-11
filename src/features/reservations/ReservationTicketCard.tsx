/** Visual booking pass card displaying reservation code, time, zone, and table hold. */
import { QRCodeSVG } from "qrcode.react";
import { KraveMark } from "@/components/brand/KraveMark";
import {
  AppIcon,
  Call02Icon,
  Clock01Icon,
  Location01Icon,
  SparklesIcon,
} from "@/components/icons";
import { RESTAURANT_BRAND } from "@/config/brand";
import type { ManageReservationDoc } from "@/data/api";
import type { ReservationStatus } from "@/domain/contracts";
import { formatGuestCount } from "@/domain/formatters";
import { formatEgyptianMobileDisplay } from "@/domain/phone";
import {
  formatAssignedTablesLabel,
  formatOccasionLabel,
  formatUtcMsToCairoTimeLabel,
  formatZoneLabel,
  GRACE_PERIOD_MINUTES,
  OPERATING_TIME_SLOTS,
} from "@/domain/reservation-engine";
import { cn } from "@/lib/utils";

function formatReadableDate(iso: string, isAr: boolean): string {
  const parts = iso.split("-").map((part) => Number.parseInt(part, 10));
  const d = new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
  try {
    return new Intl.DateTimeFormat(isAr ? "ar-EG-u-nu-latn" : "en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(d);
  } catch {
    return iso;
  }
}

function formatSlotTime(slot: string, isAr: boolean): string {
  if (!isAr) {
    return slot;
  }
  return (
    OPERATING_TIME_SLOTS.find((entry) => entry.value === slot)?.labelAr ?? slot
  );
}

function formatStatusLabel(status: ReservationStatus, isAr: boolean): string {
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

interface TicketStatusTone {
  readonly textClass: string;
  readonly dotClass: string;
}

function getStatusTone(status: ReservationStatus): TicketStatusTone {
  switch (status) {
    case "confirmed":
    case "completed":
      return {
        textClass: "text-status-ready",
        dotClass: "bg-status-ready",
      };
    case "seated":
      return {
        textClass: "text-primary",
        dotClass: "bg-primary",
      };
    case "cancelled":
      return {
        textClass: "text-destructive",
        dotClass: "bg-destructive",
      };
    case "no_show":
      return {
        textClass: "text-pass-muted",
        dotClass: "bg-pass-muted",
      };
  }
}

export function ReservationTicketCard({
  reservation,
  isAr,
}: {
  readonly reservation: ManageReservationDoc;
  readonly isAr: boolean;
}) {
  const graceTimeLabel = formatUtcMsToCairoTimeLabel(
    reservation.graceExpiresAtMs,
    isAr,
  );
  const checkinQrValue = `KRAVE:RESERVATION:${reservation.code}`;

  const statusTone = getStatusTone(reservation.status);

  return (
    <article
      data-print-receipt="true"
      className="overflow-hidden rounded-2xl bg-card shadow-card lg:col-span-6 print:border-2 print:border-zinc-900 print:bg-white print:text-zinc-950 print:shadow-none"
    >
      <div
        data-surface="dark-pass"
        className="flex items-center justify-between gap-3 border-b-4 border-primary bg-pass px-6 py-5 text-pass-foreground"
      >
        <div className="flex items-center gap-3">
          <KraveMark variant="ember" className="size-9 shrink-0" />
          <div className="flex flex-col">
            <span className="text-base font-bold tracking-tight">
              {isAr ? "كريف · المعادي" : "Krave · Maadi"}
            </span>
            <span className="text-xs font-normal text-pass-muted">
              {isAr ? "تذكرة حجز ترابيزة" : "Dining Reservation Ticket"}
            </span>
          </div>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 text-xs font-bold",
            statusTone.textClass,
          )}
        >
          <span className={cn("size-2 rounded-full", statusTone.dotClass)} />
          <span>{formatStatusLabel(reservation.status, isAr)}</span>
        </span>
      </div>

      <div className="flex flex-col gap-5 p-6 print:bg-white print:text-zinc-950">
        <div className="flex flex-col items-center gap-3 rounded-xl bg-surface-tint p-5 text-center print:border print:border-zinc-300 print:bg-white print:text-zinc-950">
          <div className="rounded-xl bg-white p-3 shadow-2xs print:border print:border-zinc-300">
            <QRCodeSVG
              value={checkinQrValue}
              size={156}
              level="H"
              bgColor="#ffffff"
              fgColor="#181412"
            />
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <bdi
              dir="ltr"
              className="text-xl font-bold tracking-wider text-foreground tabular-price"
            >
              #{reservation.code}
            </bdi>
            <span className="text-xs font-normal text-muted-foreground">
              {isAr
                ? "اعرض الكود ده عند الاستقبال لتسجيل وصولك فورا"
                : "Show this QR code at the host desk for instant check-in"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-xl bg-surface-tint/70 p-4 sm:grid-cols-2 print:border print:border-zinc-300 print:bg-white print:text-zinc-950">
          <div>
            <div className="text-xs font-normal text-muted-foreground">
              {isAr ? "التاريخ" : "Date"}
            </div>
            <div className="mt-1 text-sm font-bold text-foreground">
              {formatReadableDate(reservation.date, isAr)}
            </div>
            <bdi
              dir="ltr"
              className="text-xs text-muted-foreground tabular-price"
            >
              {reservation.date}
            </bdi>
          </div>
          <div>
            <div className="text-xs font-normal text-muted-foreground">
              {isAr ? "الميعاد والمدة" : "Seating Time"}
            </div>
            <div className="mt-1 text-sm font-bold text-foreground">
              <bdi dir="ltr" className="tabular-price">
                {formatSlotTime(reservation.time, isAr)}
              </bdi>
            </div>
            <span className="text-xs text-muted-foreground tabular-price">
              {isAr ? (
                <>
                  جلسة <bdi dir="ltr">{reservation.seatingDurationMinutes}</bdi>{" "}
                  دقيقة
                </>
              ) : (
                `${reservation.seatingDurationMinutes} min seating`
              )}
            </span>
          </div>
          <div>
            <div className="text-xs font-normal text-muted-foreground">
              {isAr ? "الترابيزة المخصصة" : "Assigned Table"}
            </div>
            <div className="mt-1 text-sm font-bold text-primary-ink">
              {formatAssignedTablesLabel(reservation.assignedTableNumbers, isAr)}
            </div>
            <span className="text-xs text-muted-foreground">
              {formatZoneLabel(reservation.assignedZone, isAr)}
            </span>
          </div>
          <div className="min-w-0">
            <div className="text-xs font-normal text-muted-foreground">
              {isAr ? "الضيف والعدد" : "Guest & Party"}
            </div>
            <div
              title={reservation.name}
              className="mt-1 truncate text-sm font-bold text-foreground"
            >
              {reservation.name}
            </div>
            <span className="text-xs text-muted-foreground">
              {formatGuestCount(reservation.guests, isAr)}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 rounded-xl bg-surface-tint/60 p-4 text-xs">
          <div className="flex items-center justify-between gap-2 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <AppIcon icon={Call02Icon} size={13} />
              <span>{isAr ? "الموبايل" : "Mobile"}</span>
            </span>
            <bdi dir="ltr" className="font-bold text-foreground">
              {formatEgyptianMobileDisplay(reservation.phone)}
            </bdi>
          </div>
          {reservation.occasion !== "none" ? (
            <div className="flex items-center justify-between gap-2 text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <AppIcon
                  icon={SparklesIcon}
                  size={13}
                  className="text-primary"
                />
                <span>{isAr ? "المناسبة" : "Occasion"}</span>
              </span>
              <span className="font-bold text-foreground">
                {formatOccasionLabel(reservation.occasion, isAr)}
              </span>
            </div>
          ) : null}
          {reservation.specialRequest ? (
            <div className="flex flex-col gap-1 pt-1">
              <span className="text-xs font-bold text-muted-foreground">
                {isAr ? "طلب خاص" : "Special Request"}
              </span>
              <p className="font-normal text-foreground">
                {reservation.specialRequest}
              </p>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl bg-primary/10 px-4 py-3 text-xs leading-relaxed text-primary-ink dark:text-primary">
          <div className="flex items-start gap-2">
            <AppIcon
              icon={Clock01Icon}
              size={15}
              className="mt-0.5 shrink-0 text-primary-ink dark:text-primary"
            />
            <span>
              {isAr ? (
                <>
                  <strong>
                    سياسة المهلة (<bdi dir="ltr">{GRACE_PERIOD_MINUTES}</bdi>{" "}
                    دقيقة):
                  </strong>{" "}
                  ترابيزتك محجوزة لحد الساعة <bdi dir="ltr">{graceTimeLabel}</bdi>
                  . بعد مرور 20 دقيقة بدون تسجيل وصول بيتم تحرير الترابيزة تلقائيا.
                </>
              ) : (
                <>
                  <strong>{GRACE_PERIOD_MINUTES}-Minute Grace Policy:</strong>{" "}
                  Your assigned table is held until{" "}
                  <bdi dir="ltr">{graceTimeLabel}</bdi>. Unclaimed tables release
                  automatically after 20 minutes.
                </>
              )}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <AppIcon icon={Location01Icon} size={13} className="text-primary" />
            <span>
              {isAr ? RESTAURANT_BRAND.locationAr : RESTAURANT_BRAND.locationEn}
            </span>
          </span>
          <a
            href={RESTAURANT_BRAND.mapsUrl}
            target="_blank"
            rel="noreferrer"
            data-no-print="true"
            className="font-bold text-primary-ink hover:underline"
          >
            {isAr ? "الاتجاهات" : "Directions"}
          </a>
        </div>
      </div>
    </article>
  );
}
