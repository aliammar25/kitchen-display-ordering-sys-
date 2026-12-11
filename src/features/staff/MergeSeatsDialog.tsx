/** A guest whose phone died rejoined on another phone and got a new seat. The cashier */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FloorTableDoc } from "@/data/api";
import { formatUtcMsToCairoTimeLabel } from "@/domain/reservation-time";
import { cn } from "@/lib/utils";

export interface Seat {
  readonly slot: number;
  readonly name: string;
  readonly joinedAtMs?: number;
  readonly bagDishes: number;
  readonly orderDishes: number;
  readonly orderCount: number;
}

function seatFromDiner(d: FloorTableDoc["activeDiners"][number]): Seat {
  return {
    slot: d.slot,
    name: d.name,
    joinedAtMs: d.joinedAtMs,
    bagDishes: d.bagDishes ?? 0,
    orderDishes: d.orderDishes ?? 0,
    orderCount: d.orderCount ?? 0,
  };
}

function seatTimeLabel(seat: Seat, isAr: boolean): string | null {
  return seat.joinedAtMs === undefined
    ? null
    : formatUtcMsToCairoTimeLabel(seat.joinedAtMs, isAr);
}

export function seatDetailLine(seat: Seat, isAr: boolean): string {
  const time = seatTimeLabel(seat, isAr);
  const joined = time === null ? null : isAr ? `قعد ${time}` : `joined ${time}`;
  const counts = isAr
    ? `${seat.bagDishes} في السلة · ${seat.orderDishes} اتطلبوا`
    : `${seat.bagDishes} in bag · ${seat.orderDishes} ordered`;
  return joined === null ? counts : `${joined} · ${counts}`;
}

function SeatChoice(props: {
  readonly seats: ReadonlyArray<Seat>;
  readonly chosen: Seat | null;
  readonly onChoose: (seat: Seat) => void;
  readonly label: string;
  readonly isAr: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-bold text-foreground">{props.label}</legend>
      <div className="flex flex-wrap gap-2">
        {props.seats.map((seat) => (
          <Button
            key={seat.slot}
            type="button"
            variant={props.chosen?.slot === seat.slot ? "default" : "secondary"}
            aria-pressed={props.chosen?.slot === seat.slot}
            onClick={() => props.onChoose(seat)}
            className="h-auto flex-col items-start gap-0.5 rounded-2xl px-3 py-1.5 text-start"
          >
            <span className="text-sm font-bold">
              <bdi>{seat.name}</bdi>
            </span>
            <span
              className={cn(
                "text-[11px] font-normal tabular-nums",
                props.chosen?.slot === seat.slot ? "opacity-90" : "text-muted-foreground",
              )}
            >
              {seatDetailLine(seat, props.isAr)}
            </span>
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

export function MergeSeatsDialog(props: {
  readonly table: FloorTableDoc;
  readonly isAr: boolean;
  readonly busy: boolean;
  readonly onConfirm: (oldSeat: Seat, newSeat: Seat) => void;
  readonly onClose: () => void;
}) {
  const { table, isAr } = props;
  const [newSeat, setNewSeat] = useState<Seat | null>(null);
  const [oldSeat, setOldSeat] = useState<Seat | null>(null);
  const seats = table.activeDiners.map(seatFromDiner);
  const oldChoices = seats.filter((s) => s.slot !== newSeat?.slot);
  const movingDishes = oldSeat === null ? 0 : oldSeat.bagDishes + oldSeat.orderDishes;
  const oldTime = oldSeat === null ? null : seatTimeLabel(oldSeat, isAr);
  const newTime = newSeat === null ? null : seatTimeLabel(newSeat, isAr);
  const seatTag = (seat: Seat, time: string | null) =>
    time === null ? seat.name : `${seat.name} (${time})`;

  return (
    <Dialog open onOpenChange={(open) => !open && !props.busy && props.onClose()}>
      <DialogContent showCloseButton={!props.busy} className="max-w-md rounded-3xl p-6">
        <DialogHeader className="gap-1.5">
          <DialogTitle>{isAr ? `ضيف رجع بموبايل تاني · T${table.number}` : `Guest back on another phone · T${table.number}`}</DialogTitle>
          <DialogDescription>
            {isAr
              ? "أطباقه وطلباته وحسابه بيتنقلوا من الكرسي القديم للموبايل الجديد، والكرسي القديم بيفضى."
              : "Their dishes, orders and bill move from the old seat to the new phone, and the old seat frees up."}
          </DialogDescription>
        </DialogHeader>
        <div className={cn("flex flex-col gap-4", props.busy && "pointer-events-none opacity-60")}>
          <SeatChoice
            seats={seats}
            chosen={newSeat}
            onChoose={(seat) => {
              setNewSeat(seat);
              if (oldSeat?.slot === seat.slot) {
                setOldSeat(null);
              }
            }}
            label={isAr ? "1. مين على الموبايل الجديد؟" : "1. Who is on the new phone?"}
            isAr={isAr}
          />
          {newSeat ? (
            <SeatChoice
              seats={oldChoices}
              chosen={oldSeat}
              onChoose={setOldSeat}
              label={isAr ? "2. وكان قاعد على أنهي كرسي قبل كده؟" : "2. Which seat was theirs before?"}
              isAr={isAr}
            />
          ) : null}
        </div>
        <DialogFooter>
          <Button
            type="button"
            disabled={props.busy || newSeat === null || oldSeat === null}
            onClick={() => newSeat && oldSeat && props.onConfirm(oldSeat, newSeat)}
            className="h-auto w-full whitespace-normal py-2 text-center leading-snug rounded-full font-bold"
          >
            {oldSeat && newSeat
              ? isAr
                ? movingDishes > 0
                  ? <>انقل {movingDishes} {movingDishes === 1 ? "طبق" : "أطباق"} من <bdi>{seatTag(oldSeat, oldTime)}</bdi> لـ <bdi>{seatTag(newSeat, newTime)}</bdi></>
                  : <>انقل <bdi>{seatTag(oldSeat, oldTime)}</bdi> لـ <bdi>{seatTag(newSeat, newTime)}</bdi></>
                : movingDishes > 0
                  ? <>Move <bdi>{seatTag(oldSeat, oldTime)}</bdi>’s {movingDishes} {movingDishes === 1 ? "dish" : "dishes"} to <bdi>{seatTag(newSeat, newTime)}</bdi></>
                  : <>Move <bdi>{seatTag(oldSeat, oldTime)}</bdi> to <bdi>{seatTag(newSeat, newTime)}</bdi></>
              : isAr
                ? "اختار الكرسيين"
                : "Pick both seats"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
