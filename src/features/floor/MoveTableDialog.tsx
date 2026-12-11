/** Floor staff move a seated party to another table. A booked target needs a second, explicit tap. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FloorTableDoc, MoveTableResult } from "@/data/api";
import { formatZoneLabel } from "@/domain/reservation-time";
import { formatUtcMsToCairoTimeLabel } from "@/domain/reservation-time";
import { cn } from "@/lib/utils";

/** Chairs staff may add beyond a table's own seats (server: MAX_EXTRA_SEATS). */
const MAX_EXTRA_SEATS = 4;

function targetNote(table: FloorTableDoc, isAr: boolean): string | null {
  if (table.clearing) {
    return isAr ? "بتتنضف" : "Being cleared";
  }
  if (table.reserved || table.walkInBlocked) {
    return isAr ? "محجوزة" : "Booked";
  }
  return null;
}

export function moveTableToast(
  result: MoveTableResult | undefined,
  from: string,
  to: string,
  isAr: boolean,
): string {
  if (result === undefined) {
    return isAr ? "مقدرناش ننقل الترابيزة. جرب تاني." : "Couldn't move the table. Try again.";
  }
  if (result.ok) {
    return isAr ? `الضيوف اتنقلوا من T${from} لـ T${to}` : `Moved the party from T${from} to T${to}`;
  }
  switch (result.reason) {
    case "occupied":
      return isAr ? `ترابيزة T${to} اتشغلت. اختار ترابيزة تانية.` : `Table T${to} was just taken. Pick another table.`;
    case "too_small":
      return isAr ? `ترابيزة T${to} صغيرة على المجموعة دي.` : `Table T${to} is too small for this party.`;
    case "booked":
      return isAr
        ? `ترابيزة T${to} محجوزة ${result.label ?? ""}. اطلب من الكاشير لو لازم.`
        : `Table T${to} is booked${result.label ? ` at ${result.label}` : ""}. Ask the cashier if it must be this one.`;
    case "no_visit":
      return isAr ? `مفيش زيارة شغالة على T${from}.` : `There's no visit at T${from} any more.`;
    case "unknown_table":
      return isAr ? "الترابيزة دي مش موجودة." : "That table doesn't exist.";
  }
}

/** A target with a booking today (or held for one now) must not be picked by one tired tap. */
export function hasBookingSoon(table: FloorTableDoc): boolean {
  return table.bookingStartMs !== undefined || table.reserved === true || table.walkInBlocked === true;
}

function bookingTimeLabel(table: FloorTableDoc, isAr: boolean): string | null {
  return table.bookingStartMs === undefined
    ? null
    : formatUtcMsToCairoTimeLabel(table.bookingStartMs, isAr);
}

export function MoveTableDialog(props: {
  readonly from: FloorTableDoc;
  readonly tables: ReadonlyArray<FloorTableDoc>;
  readonly busy: boolean;
  readonly isAr: boolean;
  /** Floor staff get no "Move anyway?" on a table booked now or too soon. */
  readonly cannotMoveOntoBooked: boolean;
  readonly onPick: (toTable: string) => void;
  readonly onClose: () => void;
}) {
  const { from, isAr } = props;
  const [pendingBooked, setPendingBooked] = useState<FloorTableDoc | null>(null);
  const partySize = from.activeDiners.length;
  const targets = props.tables
    .filter((t) => !t.occupied && t.number !== from.number)
    .toSorted((a, b) => Number(targetNote(a, isAr) !== null) - Number(targetNote(b, isAr) !== null));

  const pickTarget = (t: FloorTableDoc) => {
    const serverDecides = props.cannotMoveOntoBooked && (t.reserved === true || t.walkInBlocked === true);
    if (hasBookingSoon(t) && !serverDecides) {
      setPendingBooked(t);
      return;
    }
    props.onPick(t.number);
  };
  const pendingTime = pendingBooked ? bookingTimeLabel(pendingBooked, isAr) : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open || props.busy) {
          return;
        }
        setPendingBooked(null);
        props.onClose();
      }}
    >
      <DialogContent showCloseButton={!props.busy} className="max-w-md rounded-3xl p-6">
        <DialogHeader className="gap-1.5">
          <DialogTitle>{isAr ? `نقل ترابيزة T${from.number}` : `Move Table T${from.number}`}</DialogTitle>
          <DialogDescription>
            {isAr
              ? "اختار الترابيزة الجديدة. الطلبات والسلة والحجز بيتنقلوا معاهم، وموبايلاتهم بتتحدث لوحدها."
              : "Pick the new table. Orders, the bag and any booking move with them, and their phones update on their own."}
          </DialogDescription>
        </DialogHeader>
        {pendingBooked ? (
          <div className="flex flex-col gap-3 rounded-2xl bg-secondary p-4">
            <p className="text-sm font-bold text-foreground">
              {pendingTime !== null
                ? isAr
                  ? `محجوزة الساعة ${pendingTime}. تنقلهم برضه؟`
                  : `Booked at ${pendingTime}. Move anyway?`
                : isAr
                  ? "الترابيزة دي محجوزة. تنقلهم برضه؟"
                  : "This table is booked. Move anyway?"}
            </p>
            <p className="text-xs text-muted-foreground">
              {isAr
                ? `الترابيزة T${pendingBooked.number} عليها حجز قريب. الحجز مش هيتلغي ومش هيتنقل لوحده.`
                : `Table T${pendingBooked.number} has a booking coming up. The booking will not be cancelled or moved.`}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={props.busy}
                onClick={() => setPendingBooked(null)}
                className="flex-1 rounded-full font-bold"
              >
                {isAr ? "ارجع اختار" : "Go back"}
              </Button>
              <Button
                type="button"
                disabled={props.busy}
                onClick={() => {
                  const to = pendingBooked.number;
                  setPendingBooked(null);
                  props.onPick(to);
                }}
                className="flex-1 rounded-full font-bold"
              >
                {isAr ? "انقلهم برضه" : "Move anyway"}
              </Button>
            </div>
          </div>
        ) : targets.length === 0 ? (
          <p className="rounded-2xl bg-secondary p-4 text-center text-sm text-muted-foreground">
            {isAr ? "مفيش ترابيزات فاضية دلوقتي." : "No free tables right now."}
          </p>
        ) : (
          <div className="grid max-h-[50dvh] grid-cols-3 gap-2 overflow-y-auto">
            {targets.map((t) => {
              const tooSmall = partySize > t.seats + MAX_EXTRA_SEATS;
              const note = tooSmall ? (isAr ? "صغيرة" : "Too small") : targetNote(t, isAr);
              return (
                <Button
                  key={t.number}
                  type="button"
                  variant="secondary"
                  disabled={props.busy || tooSmall}
                  onClick={() => pickTarget(t)}
                  aria-label={isAr ? `انقل لترابيزة T${t.number}` : `Move to Table T${t.number}`}
                  className={cn("h-auto flex-col gap-0.5 rounded-2xl py-2.5", note !== null && "opacity-70")}
                >
                  <span className="text-sm font-bold tabular-price">T{t.number}</span>
                  <span className="text-[11px] text-muted-foreground tabular-price">
                    {note ?? `${t.seats} ${isAr ? "كراسي" : "seats"} · ${formatZoneLabel(t.zone, isAr)}`}
                  </span>
                </Button>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
