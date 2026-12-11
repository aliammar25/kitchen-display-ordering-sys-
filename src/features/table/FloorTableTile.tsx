/** One table tile in the dining-room floor plan. */
import { AppIcon, LockIcon } from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import type { FloorTableInfo, TableZone } from "@/domain/contracts";
import { formatSeatCount } from "@/domain/formatters";
import { formatUtcMsToCairoTimeLabel } from "@/domain/reservation-time";
import { cn } from "@/lib/utils";


function getMiniChairPositions(
  seats: number,
  shape: "round" | "booth",
  zone: TableZone,
): ReadonlyArray<{ readonly top: string; readonly left: string }> {
  if (zone === "chef-counter") {
    if (seats <= 2) {
      return [
        { top: "82%", left: "34%" },
        { top: "82%", left: "66%" },
      ];
    }
    return [
      { top: "82%", left: "20%" },
      { top: "82%", left: "40%" },
      { top: "82%", left: "60%" },
      { top: "82%", left: "80%" },
    ];
  }
  if (shape === "booth" && seats >= 10) {
    return [
      { top: "6%", left: "16%" },
      { top: "6%", left: "33%" },
      { top: "6%", left: "50%" },
      { top: "6%", left: "67%" },
      { top: "6%", left: "84%" },
      { top: "94%", left: "16%" },
      { top: "94%", left: "33%" },
      { top: "94%", left: "50%" },
      { top: "94%", left: "67%" },
      { top: "94%", left: "84%" },
    ];
  }
  if (shape === "booth" && seats >= 8) {
    return [
      { top: "6%", left: "23%" },
      { top: "6%", left: "41%" },
      { top: "6%", left: "59%" },
      { top: "6%", left: "77%" },
      { top: "94%", left: "23%" },
      { top: "94%", left: "41%" },
      { top: "94%", left: "59%" },
      { top: "94%", left: "77%" },
    ];
  }
  if (shape === "booth" && seats >= 6) {
    return [
      { top: "6%", left: "26%" },
      { top: "6%", left: "50%" },
      { top: "6%", left: "74%" },
      { top: "94%", left: "26%" },
      { top: "94%", left: "50%" },
      { top: "94%", left: "74%" },
    ];
  }
  if (seats <= 2) {
    return [
      { top: "50%", left: "8%" },
      { top: "50%", left: "92%" },
    ];
  }
  return [
    { top: "6%", left: "50%" },
    { top: "50%", left: "92%" },
    { top: "94%", left: "50%" },
    { top: "50%", left: "8%" },
  ];
}

export function FloorTableTile({
  table,
  selected,
  isAr,
  isVenueClosed = false,
  onPick,
}: {
  readonly table: FloorTableInfo;
  readonly selected: boolean;
  readonly isAr: boolean;
  readonly isVenueClosed?: boolean;
  readonly onPick: () => void;
}) {
  const isCounter = table.zone === "chef-counter";
  const chairs = getMiniChairPositions(table.seats, table.shape, table.zone);
  const isReserved = Boolean(table.reserved && !table.occupied);
  const isHeld = isReserved || Boolean(table.walkInBlocked && !table.occupied);
  const isMine = table.activeDiners.some((d) => d.isYou);

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={cn(
        "group relative flex flex-col items-center justify-between gap-2.5 rounded-2xl p-3.5 text-center transition-[scale,background-color,box-shadow] duration-200 active:scale-[0.97] motion-reduce:active:scale-100",
        selected
          ? "bg-primary/[0.09] ring-2 ring-primary/60"
          : isHeld
            ? "bg-secondary/80 hover:bg-secondary"
            : table.occupied
              ? "bg-primary/[0.06] hover:bg-primary/[0.1]"
              : "bg-surface-tint/75 hover:bg-secondary/80",
      )}
    >
      {/* Top Meta: Capacity + Live Status Dot */}
      <div className="flex w-full items-center justify-between gap-1 text-xs font-bold">
        <span className="truncate text-muted-foreground tabular-price">
          {formatSeatCount(table.seats, isAr)}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "size-2 shrink-0 rounded-full",
            isHeld
              ? "bg-foreground/55 ring-2 ring-foreground/15"
              : table.occupied
                ? isMine
                  ? "bg-primary ring-2 ring-primary/25"
                  : "bg-primary"
                : isVenueClosed
                  ? "bg-muted-foreground/40"
                  : "bg-status-ready",
          )}
        />
      </div>

      {/* Architectural Top-Down Table & Chair Dots */}
      <div
        dir="ltr"
        className="relative flex h-[76px] w-full items-center justify-center"
      >
        {chairs.map((pos, idx) => {
          const seatedDiner = table.activeDiners[idx];
          return (
            <span
              key={`${table.number}-chair-${idx}`}
              style={{ top: pos.top, left: pos.left }}
              className={cn(
                "absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-150",
                seatedDiner
                  ? "size-2.5 bg-primary ring-2 ring-card"
                  : isReserved
                    ? "size-2 bg-foreground/40"
                    : selected
                      ? "size-2 bg-primary/50"
                      : "size-2 bg-foreground/30 group-hover:bg-foreground/50",
              )}
            />
          );
        })}

        <div
          className={cn(
            "relative flex items-center justify-center border-[1.5px] bg-card font-bold transition-colors duration-150",
            selected
              ? "border-primary bg-primary text-primary-foreground shadow-sm"
              : isReserved
                ? "border-foreground/30 bg-card text-foreground"
                : table.occupied
                  ? "border-primary/45 text-foreground"
                  : "border-foreground/20 text-foreground group-hover:border-foreground/40",
            isCounter
              ? "-translate-y-3 h-7 w-[86%] max-w-[118px] rounded-lg"
              : table.shape === "booth"
                ? "h-11 w-[74%] max-w-[92px] rounded-xl"
                : "size-12 rounded-full",
          )}
        >
          <span className="text-xs tracking-tight tabular-price sm:text-sm">
            T{table.number}
          </span>
        </div>
      </div>

      <div className="flex h-5 w-full items-center justify-center gap-0.5 text-xs sm:gap-1">
        {isReserved ? (
          <>
            <AppIcon icon={LockIcon} size={11} className="shrink-0" />
            <span className="font-bold text-foreground">
              {isAr ? "محجوزة" : "Reserved"}
            </span>
            {table.reservedUntilLabel ? (
              <bdi
                dir="ltr"
                className="truncate font-normal text-muted-foreground tabular-price"
              >
                <span className="hidden sm:inline">{isAr ? "حتى " : "until "}</span>
                {table.reservedUntilLabel}
              </bdi>
            ) : null}
          </>
        ) : table.occupied ? (
          <>
            <div className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse">
              {table.activeDiners.slice(0, 2).map((d) => (
                <AvatarDot
                  key={d.id}
                  avatarId={d.avatarId}
                  name={d.name}
                  mode={d.avatarStyle ?? "face"}
                  imageUrl={d.avatarImageUrl}
                  size="xs"
                  className="size-4.5 ring-2 ring-card"
                />
              ))}
              {table.activeDiners.length > 2 ? (
                <span className="inline-flex size-4.5 shrink-0 items-center justify-center rounded-full bg-surface-tint text-xs font-bold text-foreground tabular-price ring-2 ring-card">
                  +{table.activeDiners.length - 2}
                </span>
              ) : null}
            </div>
            <span className="truncate font-bold text-primary-ink tabular-price">
              {isMine
                ? isAr
                  ? "ترابيزتك"
                  : "Yours"
                : isAr
                  ? `كود · ${table.activeDiners.length}/${table.seats}`
                  : `PIN · ${table.activeDiners.length}/${table.seats}`}
            </span>
          </>
        ) : table.clearing ? (
          <span className="truncate font-bold text-muted-foreground">
            {isAr ? "بتتنضف" : "Being cleared"}
          </span>
        ) : table.walkInBlocked && table.bookingStartMs !== undefined ? (
          <span className="truncate font-bold text-foreground tabular-price">
            {isAr ? "محجوزة " : "Booked at "}
            <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(table.bookingStartMs, false)}</bdi>
          </span>
        ) : isVenueClosed ? (
          <span className="font-normal text-muted-foreground">
            {isAr ? "تفتح 12 الظهر" : "Opens 12 PM"}
          </span>
        ) : table.finishByMs !== undefined ? (
          <span className="truncate font-bold text-status-ready tabular-price">
            {isAr ? "متاحة لحد " : "Free until "}
            <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(table.finishByMs, false)}</bdi>
          </span>
        ) : (
          <span className="font-bold text-status-ready">
            {isAr ? "متاحة" : "Open"}
          </span>
        )}
      </div>
    </button>
  );
}
