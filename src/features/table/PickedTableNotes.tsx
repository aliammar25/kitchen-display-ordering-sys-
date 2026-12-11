/** Pre-open notes for the picked table: later booking window and soft clearing state. */
import { useNowTick } from "@/components/shared/use-now-tick";
import type { FloorTableInfo } from "@/domain/contracts";
import { formatUtcMsToCairoTimeLabel } from "@/domain/reservation-time";

export function PickedTableNotes(props: {
  readonly pickedTable: FloorTableInfo;
  readonly isAr: boolean;
}) {
  const nowMs = useNowTick(30_000);
  const { pickedTable, isAr } = props;
  const clearing = pickedTable.clearingUntilMs !== undefined && pickedTable.clearingUntilMs > nowMs;
  const hasBooking = pickedTable.bookingStartMs !== undefined && pickedTable.finishByMs !== undefined;
  const walkInBlocked = pickedTable.walkInBlocked === true && pickedTable.bookingStartMs !== undefined;
  if (!clearing && !hasBooking && !walkInBlocked) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-surface-tint p-4 text-xs">
      {walkInBlocked ? (
        <p className="leading-relaxed text-muted-foreground">
          {isAr ? (
            <>
              الترابيزة دي محجوزة الساعة{" "}
              <bdi dir="ltr" className="font-bold text-foreground">
                {formatUtcMsToCairoTimeLabel(pickedTable.bookingStartMs!, false)}
              </bdi>
              . من فضلك اختار ترابيزة تانية.
            </>
          ) : (
            <>
              This table is booked at{" "}
              <bdi dir="ltr" className="font-bold text-foreground">
                {formatUtcMsToCairoTimeLabel(pickedTable.bookingStartMs!, false)}
              </bdi>
              . Please pick another table.
            </>
          )}
        </p>
      ) : hasBooking ? (
        <p className="leading-relaxed text-muted-foreground">
          {isAr ? (
            <>
              متاحة لحد الساعة{" "}
              <bdi dir="ltr" className="font-bold text-foreground">
                {formatUtcMsToCairoTimeLabel(pickedTable.finishByMs!, false)}
              </bdi>{" "}
              · محجوزة من الساعة{" "}
              <bdi dir="ltr" className="font-bold text-foreground">
                {formatUtcMsToCairoTimeLabel(pickedTable.bookingStartMs!, false)}
              </bdi>
            </>
          ) : (
            <>
              Free until{" "}
              <bdi dir="ltr" className="font-bold text-foreground">
                {formatUtcMsToCairoTimeLabel(pickedTable.finishByMs!, false)}
              </bdi>{" "}
              · booked from{" "}
              <bdi dir="ltr" className="font-bold text-foreground">
                {formatUtcMsToCairoTimeLabel(pickedTable.bookingStartMs!, false)}
              </bdi>
            </>
          )}
        </p>
      ) : null}
      {clearing ? (
        <p className="leading-relaxed text-muted-foreground">
          {isAr
            ? "الترابيزة دي بتتنضف — ادوها كام دقيقة. تقدروا تبدأوا الطلب على طول."
            : "This table is being cleared — please allow a few minutes. You can start ordering."}
        </p>
      ) : null}
    </div>
  );
}
