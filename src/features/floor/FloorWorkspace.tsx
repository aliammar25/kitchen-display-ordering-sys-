/** Floor staff workspace: booking alerts, live table grid, cleaning and close actions. */
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { AppIcon, Alert02Icon, Call02Icon, CheckmarkCircle02Icon } from "@/components/icons";
import {
  ConfirmActionDialog,
  type ConfirmDetailRow,
} from "@/components/shared/ConfirmActionDialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import type { FloorTableDoc, StaffTableAlertDoc } from "@/data/api";
import { formatUtcMsToCairoTimeLabel } from "@/domain/reservation-time";
import { formatZoneLabel } from "@/domain/reservation-time";
import { bookingGuestLabel } from "@/features/floor/floor-booking-label";
import type { FloorFeed } from "@/features/floor/FloorFeedBridge";
import { MoveTableDialog, moveTableToast } from "@/features/floor/MoveTableDialog";
import { OccupiedTileStatus } from "@/features/floor/OccupiedTileStatus";
import { seatChangeToast } from "@/features/staff/OccupiedTablesStrip";
import { StaffWorkspaceHeader } from "@/features/staff/StaffWorkspaceHeader";
import { cn } from "@/lib/utils";

function timeLabel(ms: number): string {
  return formatUtcMsToCairoTimeLabel(ms, false);
}

function AlertsPanel(props: { readonly alerts: ReadonlyArray<StaffTableAlertDoc>; readonly isAr: boolean }) {
  if (props.alerts.length === 0) {
    return null;
  }
  return (
    <section aria-label={props.isAr ? "تنبيهات الحجوزات" : "Booking alerts"} className="flex flex-col gap-2.5">
      {props.alerts.map((alert) => {
        const isRed = alert.severity === "red";
        return (
          <div
            key={`${alert.tableNumber}-${alert.reservationId}`}
            role={isRed ? "alert" : "status"}
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm",
              isRed
                ? "border-destructive/45 bg-destructive/8"
                : "border-primary/30 bg-primary/8",
            )}
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <AppIcon icon={Alert02Icon} size={16} className={cn("mt-0.5 shrink-0", isRed ? "text-destructive" : "text-primary-ink dark:text-primary")} />
              <div className="flex flex-col gap-0.5">
                <p className="font-bold text-foreground tabular-price">
                  {props.isAr ? (
                    <>ترابيزة T{alert.tableNumber} محجوزة الساعة <bdi dir="ltr">{timeLabel(alert.bookingStartMs)}</bdi></>
                  ) : (
                    <>Table T{alert.tableNumber} is booked at <bdi dir="ltr">{timeLabel(alert.bookingStartMs)}</bdi></>
                  )}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {isRed
                    ? props.isAr
                      ? "من فضلك اطلب من الضيوف يخلصوا دلوقتي، أو انقلهم لترابيزة تانية."
                      : "Please ask the guests to finish now, or move them to another table."
                    : props.isAr
                      ? <>الضيوف لسه على الترابيزة. لازم يخلصوا قبل <bdi dir="ltr">{timeLabel(alert.finishByMs)}</bdi>.</>
                      : <>Guests are still seated. They should finish by <bdi dir="ltr">{timeLabel(alert.finishByMs)}</bdi>.</>}
                </p>
                <p className="text-xs font-bold text-foreground">
                  <bdi>{bookingGuestLabel(alert.bookingName, alert.bookingGuests) ?? alert.bookingName}</bdi>
                </p>
                {alert.bookingSpecialRequest ? (
                  <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    <bdi>{alert.bookingSpecialRequest}</bdi>
                  </p>
                ) : null}
              </div>
            </div>
            {isRed && alert.bookingPhone ? (
              <a
                href={`tel:${alert.bookingPhone.replaceAll(/\s+/g, "")}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-bold text-foreground shadow-2xs hover:bg-secondary"
              >
                <AppIcon icon={Call02Icon} size={13} />
                <bdi dir="ltr" className="tabular-price">{alert.bookingPhone}</bdi>
              </a>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

type TableState =
  | { readonly kind: "occupied" }
  | { readonly kind: "clearing"; readonly readyAtMs: number }
  | { readonly kind: "booked_soon"; readonly finishByMs: number; readonly label: string; readonly guestLabel?: string; readonly specialRequest?: string }
  | { readonly kind: "reserved"; readonly label?: string; readonly guestLabel?: string; readonly specialRequest?: string }
  | { readonly kind: "free" };

function tableState(table: FloorTableDoc): TableState {
  if (table.occupied) {
    return { kind: "occupied" };
  }
  if (table.clearing && table.readyAtMs !== undefined) {
    return { kind: "clearing", readyAtMs: table.readyAtMs };
  }
  if (table.bookingStartMs !== undefined && table.finishByMs !== undefined) {
    return {
      kind: "booked_soon",
      finishByMs: table.finishByMs,
      label: timeLabel(table.bookingStartMs),
      guestLabel: bookingGuestLabel(table.bookingName, table.bookingGuests) ?? undefined,
      specialRequest: table.bookingSpecialRequest,
    };
  }
  if (table.reserved) {
    return {
      kind: "reserved",
      label: table.reservedUntilLabel,
      guestLabel: bookingGuestLabel(table.bookingName, table.bookingGuests) ?? undefined,
      specialRequest: table.bookingSpecialRequest,
    };
  }
  return { kind: "free" };
}

export function FloorWorkspace({ feed }: { readonly feed: FloorFeed }) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const [closeTarget, setCloseTarget] = useState<FloorTableDoc | null>(null);
  const [moveSource, setMoveSource] = useState<FloorTableDoc | null>(null);
  const [busyTable, setBusyTable] = useState<string | null>(null);

  const handleMarkReady = (tableNumber: string) => {
    setBusyTable(tableNumber);
    void feed
      .markTableReady(tableNumber)
      .then((ok) => {
        toast.add({
          type: ok ? "info" : "error",
          title: ok
            ? isAr
              ? `ترابيزة T${tableNumber} جاهزة`
              : `Table T${tableNumber} is ready`
            : isAr
              ? "مقدرناش نأكد إنها جاهزة"
              : "Couldn't mark the table ready",
        });
      })
      .finally(() => setBusyTable(null));
  };

  const handleSeatChange = (tableNumber: string, kind: "add" | "remove") => {
    const seatChanges = feed.seatChanges;
    if (!seatChanges) {
      return;
    }
    setBusyTable(tableNumber);
    void seatChanges[kind](tableNumber)
      .then((result) => {
        toast.add({
          type: result.ok ? "info" : "error",
          title: seatChangeToast(result, kind, tableNumber, isAr),
        });
      })
      .finally(() => setBusyTable(null));
  };

  const handleHoldForFirstOrder = (tableNumber: string) => {
    const hold = feed.holdForFirstOrder;
    if (!hold) {
      return;
    }
    setBusyTable(tableNumber);
    void hold(tableNumber)
      .then((reason) => {
        toast.add({
          type: reason === null ? "info" : "error",
          title: holdToastTitle(reason, tableNumber, isAr),
        });
      })
      .finally(() => setBusyTable(null));
  };

  const handleMove = (from: string, to: string) => {
    const moveTable = feed.moveTable;
    if (!moveTable) {
      return;
    }
    setBusyTable(from);
    void moveTable(from, to)
      .then((result) => {
        if (result?.ok === true) {
          setMoveSource(null);
        }
        toast.add({ type: result?.ok === true ? "info" : "error", title: moveTableToast(result, from, to, isAr) });
      })
      .finally(() => setBusyTable(null));
  };

  const closeDetails: ReadonlyArray<ConfirmDetailRow> = closeTarget
    ? [
        {
          label: isAr ? "الترابيزة والمنطقة" : "Table & zone",
          value: `T${closeTarget.number} · ${formatZoneLabel(closeTarget.zone, isAr)}`,
        },
        {
          label: isAr ? "الضيوف الجالسون" : "Seated diners",
          value: `${closeTarget.activeDiners.length}/${closeTarget.seats}`,
        },
      ]
    : [];

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* Same frame as /admin and /cashier, so switching staff pages never moves the header. */}
      <StaffWorkspaceHeader
        titleEn="Floor"
        titleAr="الصالة"
        currentPath="/floor"
      />
      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">

      <AlertsPanel alerts={feed.alerts} isAr={isAr} />

      {feed.isHydrating ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : feed.tables.length === 0 ? (
        <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground shadow-card">
          {isAr ? "مفيش ترابيزات تتعرض دلوقتي." : "No tables to show right now."}
        </p>
      ) : (
        <section aria-label={isAr ? "ترابيزات الصالة" : "Floor tables"} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {feed.tables.map((table) => {
            const state = tableState(table);
            const isClearing = table.clearing && table.readyAtMs !== undefined;
            return (
              <div
                key={table.number}
                className="flex flex-col gap-2 rounded-2xl bg-card p-3.5 shadow-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-foreground tabular-price">T{table.number}</span>
                  <span className="text-xs text-muted-foreground tabular-price">
                    {table.activeDiners.length}/{table.seats}
                  </span>
                </div>
                {state.kind === "occupied" ? (
                  <OccupiedTileStatus table={table} isClearing={Boolean(isClearing)} isAr={isAr} />
                ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {state.kind === "clearing"
                      ? isAr
                        ? <>بتتنضف · جاهزة <bdi dir="ltr">{timeLabel(state.readyAtMs)}</bdi></>
                        : <>Being cleared · ready at <bdi dir="ltr">{timeLabel(state.readyAtMs)}</bdi></>
                      : state.kind === "booked_soon"
                        ? isAr
                          ? <>محجوزة من <bdi dir="ltr">{state.label}</bdi>{state.guestLabel ? <> · <bdi>{state.guestLabel}</bdi></> : null} · خلصوا على <bdi dir="ltr">{timeLabel(state.finishByMs)}</bdi></>
                          : <>Booked from <bdi dir="ltr">{state.label}</bdi>{state.guestLabel ? <> · <bdi>{state.guestLabel}</bdi></> : null} · finish by <bdi dir="ltr">{timeLabel(state.finishByMs)}</bdi></>
                        : state.kind === "reserved"
                          ? isAr
                            ? <>{state.guestLabel ? <>محجوزة · <bdi>{state.guestLabel}</bdi></> : "محجوزة"}</>
                            : <>{state.guestLabel ? <>Reserved · <bdi>{state.guestLabel}</bdi></> : "Reserved"}</>
                          : isAr
                            ? "متاحة"
                            : "Free"}
                </p>
                )}
                {(state.kind === "booked_soon" || state.kind === "reserved") && state.specialRequest ? (
                  <p className="rounded-xl bg-primary/[0.08] px-2.5 py-1.5 text-xs text-foreground [overflow-wrap:anywhere]">
                    <bdi>{state.specialRequest}</bdi>
                  </p>
                ) : null}
                <div className="mt-auto flex flex-col gap-2">
                  {isClearing ? (
                    <Button
                      type="button"
                      size="xs"
                      disabled={busyTable === table.number}
                      onClick={() => handleMarkReady(table.number)}
                      className="rounded-full font-bold"
                    >
                      <AppIcon icon={CheckmarkCircle02Icon} size={13} />
                      <span>{isAr ? "خلصت تنضيف" : "Done cleaning"}</span>
                    </Button>
                  ) : null}
                  {state.kind === "occupied" && feed.seatChanges ? (
                    <div className="flex gap-2">
                      {table.extraSeats ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="secondary"
                          disabled={busyTable === table.number}
                          onClick={() => handleSeatChange(table.number, "remove")}
                          aria-label={isAr ? `شيل كرسي مضاف من ترابيزة T${table.number}` : `Remove an added seat from Table T${table.number}`}
                          className="flex-1 rounded-full font-bold"
                        >
                          {isAr ? "− كرسي" : "− Seat"}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        disabled={busyTable === table.number}
                        onClick={() => handleSeatChange(table.number, "add")}
                        aria-label={isAr ? `إضافة كرسي لترابيزة T${table.number}` : `Add a seat to Table T${table.number}`}
                        className="flex-1 rounded-full font-bold"
                      >
                        {isAr ? "+ كرسي" : "+ Seat"}
                      </Button>
                    </div>
                  ) : null}
                  {state.kind === "occupied" && table.visit?.releaseMode === "no_order" && feed.holdForFirstOrder ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      disabled={busyTable === table.number}
                      onClick={() => handleHoldForFirstOrder(table.number)}
                      aria-label={isAr ? `خلي ترابيزة T${table.number} محجوزة 15 دقيقة كمان لحد ما يطلبوا` : `Keep Table T${table.number} 15 more minutes for its first order`}
                      className="rounded-full font-bold"
                    >
                      {isAr ? "+15 دقيقة" : "+15 min"}
                    </Button>
                  ) : null}
                  {state.kind === "occupied" && feed.moveTable ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      disabled={busyTable === table.number}
                      onClick={() => setMoveSource(table)}
                      className="rounded-full font-bold"
                    >
                      {isAr ? "نقل لترابيزة تانية" : "Move table"}
                    </Button>
                  ) : null}
                  {state.kind === "occupied" ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => setCloseTarget(table)}
                      className="rounded-full bg-destructive/10 font-bold text-destructive hover:bg-destructive/15"
                    >
                      {isAr ? "إغلاق الترابيزة" : "Close table"}
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {moveSource ? (
        <MoveTableDialog
          from={moveSource}
          tables={feed.tables}
          busy={busyTable === moveSource.number}
          isAr={isAr}
          cannotMoveOntoBooked={feed.cannotMoveOntoBooked === true}
          onPick={(to) => handleMove(moveSource.number, to)}
          onClose={() => setMoveSource(null)}
        />
      ) : null}

      {closeTarget ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => !open && setCloseTarget(null)}
          tone="destructive"
          title={isAr ? `تقفل وتفضّي ترابيزة T${closeTarget.number}؟` : `Close & release Table T${closeTarget.number}?`}
          description={isAr ? "الضيوف هيتفصلوا على طول والسلة المشتركة هتتمسح. مفيش رجوع بعدها." : "Guests are disconnected immediately and the shared bag is cleared. This cannot be undone."}
          details={closeDetails}
          confirmLabel={isAr ? "اقفل الترابيزة" : "Confirm Close Table"}
          cancelLabel={isAr ? "تراجع" : "Go Back"}
          busy={busyTable === closeTarget.number}
          onConfirm={async () => {
            const num = closeTarget.number;
            setBusyTable(num);
            try {
              const outcome = await feed.forceCloseTableSession(num, closeTarget.activeSessionId);
              const settled = outcome === "closed" || outcome === "already_closed";
              if (settled) {
                setCloseTarget(null);
              }
              toast.add({
                type: settled ? "info" : "error",
                title:
                  outcome === "closed"
                    ? isAr
                      ? `ترابيزة T${num} اتقفلت واتفضّت`
                      : `Closed & released Table T${num}`
                    : outcome === "already_closed"
                      ? isAr
                        ? `ترابيزة T${num} كانت اتقفلت خلاص`
                        : `Table T${num} was already closed`
                      : outcome === "orders_open"
                        ? isAr
                          ? "الترابيزة دي لسه عليها طلبات بتتحضر. اطلب من الكاشير يقفلها."
                          : "This table still has orders being prepared. Ask the cashier to close it."
                        : outcome === "session_changed"
                          ? isAr
                            ? "الترابيزة دي اتغيرت من ساعة ما فتحت الشاشة. راجع الترابيزة تاني قبل ما تقفلها."
                            : "This table changed since you opened the dialog. Check the table again before closing it."
                          : isAr
                          ? "مقدرناش نقفل الترابيزة. اتأكد من الاتصال وجرب تاني."
                          : "Couldn't close the table. Check the connection and try again.",
              });
            } finally {
              setBusyTable(null);
            }
          }}
        />
      ) : null}
      </main>
    </div>
  );
}

function holdToastTitle(reason: string | null, tableNumber: string, isAr: boolean): string {
  switch (reason) {
    case null:
      return isAr ? `ترابيزة T${tableNumber} محجوزة 15 دقيقة كمان` : `Table T${tableNumber} kept 15 more minutes`;
    case "ordered":
      return isAr ? "الترابيزة دي طلبت خلاص، الطلب ليه وقته." : "This table already ordered; the order keeps it.";
    case "limit":
      return isAr ? "اتزوّد الوقت مرتين خلاص قبل أول طلب." : "Already kept twice before a first order.";
    case "booked":
      return isAr ? "فيه حجز جاي على الترابيزة دي." : "Another booking needs this table soon.";
    default:
      return isAr ? "مقدرناش نمدّ الوقت. جرب تاني." : "Couldn't add the time. Try again.";
  }
}
