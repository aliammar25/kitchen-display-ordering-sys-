/** Customer upcoming and past table reservations list with cancel support. */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  AppIcon,
  ArrowRight02Icon,
  Calendar03Icon,
  Clock01Icon,
  UserGroupIcon,
} from "@/components/icons";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { useNowTick } from "@/components/shared/use-now-tick";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { toast } from "@/components/ui/toast";
import type { TableReservation } from "@/domain/contracts";
import { formatGuestCount } from "@/domain/formatters";
import {
  formatAssignedTablesLabel,
  formatOccasionLabel,
  formatZoneLabel,
  getEffectiveReservationStatus,
  OPERATING_TIME_SLOTS,
} from "@/domain/reservation-engine";
import { cn } from "@/lib/utils";

function formatReservationTime(time: string, isAr: boolean): string {
  if (!isAr) {
    return time;
  }
  return (
    OPERATING_TIME_SLOTS.find((entry) => entry.value === time)?.labelAr ?? time
  );
}

export function AccountReservationsSection({
  reservations,
  highlightCode,
  isAr,
  onCancelReservation,
}: {
  readonly reservations: ReadonlyArray<TableReservation>;
  readonly highlightCode?: string;
  readonly isAr: boolean;
  readonly onCancelReservation: (code: string) => Promise<boolean>;
}) {
  const nowMs = useNowTick();
  const [confirmCancelResId, setConfirmCancelResId] = useState<string | null>(
    null,
  );

  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
        {isAr ? "الحجوزات" : "Reservations"}
      </h2>

      {reservations.length === 0 ? (
        <Empty className="rounded-[28px] bg-card py-14 shadow-card">
          <EmptyHeader>
            <EmptyMedia>
              <EmptySpotIcon variant="kitchen" />
            </EmptyMedia>
            <EmptyTitle>
              {isAr ? "مفيش حجوزات قادمة" : "No upcoming reservations"}
            </EmptyTitle>
            <EmptyDescription>
              {isAr
                ? "احجز ترابيزتك في كريف وهتظهر كل تفاصيل الحجز هنا."
                : "Book a table at Krave and your confirmed bookings will appear here."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              to="/"
              hash="reserve"
              className={cn(
                buttonVariants({ variant: "default" }),
                "rounded-full",
              )}
            >
              {isAr ? "احجز ترابيزة" : "Book a Table"}
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {reservations.map((booking) => {
            const effectiveStatus = getEffectiveReservationStatus(
              booking,
              nowMs,
            );
            const isHighlighted =
              Boolean(highlightCode) &&
              booking.id.toUpperCase() === highlightCode?.trim().toUpperCase();
            const statusTextClass =
              effectiveStatus === "no_show" || effectiveStatus === "cancelled"
                ? "text-muted-foreground"
                : effectiveStatus === "seated"
                  ? "text-primary-ink"
                  : "text-status-ready";
            const statusDotClass =
              effectiveStatus === "no_show" || effectiveStatus === "cancelled"
                ? "bg-muted-foreground/50"
                : effectiveStatus === "seated"
                  ? "bg-primary"
                  : "bg-status-ready";
            const statusLabel =
              effectiveStatus === "seated"
                ? isAr
                  ? "تم التسكين"
                  : "Seated"
                : effectiveStatus === "completed"
                  ? isAr
                    ? "مكتمل"
                    : "Completed"
                  : effectiveStatus === "cancelled"
                    ? isAr
                      ? "ملغي"
                      : "Cancelled"
                    : effectiveStatus === "no_show"
                      ? isAr
                        ? "لم يحضر"
                        : "No-Show"
                      : isAr
                        ? "مؤكد"
                        : "Confirmed";
            const detailParts: Array<string> = [];
            if (
              booking.assignedTableNumbers &&
              booking.assignedTableNumbers.length > 0
            ) {
              detailParts.push(
                formatAssignedTablesLabel(booking.assignedTableNumbers, isAr),
              );
            }
            if (booking.assignedZone) {
              detailParts.push(formatZoneLabel(booking.assignedZone, isAr));
            }
            if (booking.occasion && booking.occasion !== "none") {
              detailParts.push(formatOccasionLabel(booking.occasion, isAr));
            }

            return (
              <div
                key={booking.id}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-card p-5 shadow-card transition-shadow hover:shadow-card-hover",
                  isHighlighted && "ring-2 ring-primary/45",
                )}
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <bdi
                      dir="ltr"
                      className="text-base font-bold text-foreground tabular-price"
                    >
                      #{booking.id}
                    </bdi>
                    <span aria-hidden="true" className="text-muted-foreground/50">
                      ·
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 font-bold",
                        statusTextClass,
                      )}
                    >
                      <span
                        className={cn("size-1.5 rounded-full", statusDotClass)}
                      />
                      <span>{statusLabel}</span>
                    </span>
                    {detailParts.length > 0 ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="text-muted-foreground/50"
                        >
                          ·
                        </span>
                        <span className="font-normal text-muted-foreground">
                          {detailParts.join(" · ")}
                        </span>
                      </>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <AppIcon icon={Calendar03Icon} size={13} />
                      <bdi dir="ltr" className="tabular-price">
                        {booking.date}
                      </bdi>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <AppIcon icon={Clock01Icon} size={13} />
                      <bdi dir="ltr" className="tabular-price">
                        {formatReservationTime(booking.time, isAr)}
                      </bdi>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <AppIcon icon={UserGroupIcon} size={13} />
                      <span>{formatGuestCount(booking.guests, isAr)}</span>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {confirmCancelResId === booking.id ? (
                    <>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="rounded-full"
                        onClick={() => {
                          void (async () => {
                            const ok = await onCancelReservation(booking.id);
                            setConfirmCancelResId(null);
                            if (ok) {
                              toast.add({
                                type: "info",
                                title: isAr
                                  ? `تم إلغاء الحجز #${booking.id}`
                                  : `Cancelled booking #${booking.id}`,
                              });
                            } else {
                              toast.add({
                                type: "error",
                                title: isAr
                                  ? "لا يمكن إلغاء هذا الحجز حالياً"
                                  : "This reservation can no longer be cancelled",
                              });
                            }
                          })();
                        }}
                      >
                        {isAr ? "تأكيد الإلغاء" : "Confirm Cancel"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="rounded-full"
                        onClick={() => setConfirmCancelResId(null)}
                      >
                        {isAr ? "تراجع" : "Keep"}
                      </Button>
                    </>
                  ) : (
                    <>
                      {booking.manageToken ? (
                        <Link
                          to="/reserve/manage/$token"
                          params={{ token: booking.manageToken }}
                          className={cn(
                            buttonVariants({ variant: "default", size: "sm" }),
                            "rounded-full",
                          )}
                        >
                          <span>
                            {isAr ? "التذكرة وإدارة الحجز" : "Ticket & Manage"}
                          </span>
                          <AppIcon
                            icon={ArrowRight02Icon}
                            size={13}
                            mirrorInRtl
                          />
                        </Link>
                      ) : null}
                      <Link
                        to="/menu"
                        className={cn(
                          buttonVariants({ variant: "secondary", size: "sm" }),
                          "rounded-full",
                        )}
                      >
                        <span>{isAr ? "تصفح المنيو" : "Preview Menu"}</span>
                        <AppIcon
                          icon={ArrowRight02Icon}
                          size={13}
                          mirrorInRtl
                        />
                      </Link>
                      {effectiveStatus === "confirmed" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmCancelResId(booking.id)}
                          className="rounded-full text-muted-foreground hover:text-destructive"
                        >
                          {isAr ? "إلغاء" : "Cancel"}
                        </Button>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
