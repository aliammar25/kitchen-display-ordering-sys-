/** Live visual table ring showing seated diner avatars and seat occupancy. */
import type { SharedCartItem, TableSessionState } from "@/app/store/store-context";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { RESTAURANT_BRAND } from "@/config/brand";
import type { TableZone } from "@/domain/contracts";
import {
  formatTableDisplayName,
  groupNameParts,
  MAX_DISPLAY_NAME_LENGTH,
} from "@/domain/display-name";
import { formatDishCount } from "@/domain/formatters";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

interface SeatPosition {
  readonly top: string;
  readonly left: string;
}

function getSeatPositions(
  seats: number,
  shape: "round" | "booth",
  zone?: TableZone,
): ReadonlyArray<SeatPosition> {
  if (zone === "chef-counter") {
    if (seats <= 2) {
      return [
        { top: "78%", left: "34%" },
        { top: "78%", left: "66%" },
      ];
    }
    return [
      { top: "78%", left: "18%" },
      { top: "78%", left: "39%" },
      { top: "78%", left: "61%" },
      { top: "78%", left: "82%" },
    ];
  }
  if (shape === "booth" && seats >= 6) {
    if (seats >= 8) {
      return [
        { top: "14%", left: "24%" },
        { top: "14%", left: "42%" },
        { top: "14%", left: "58%" },
        { top: "14%", left: "76%" },
        { top: "86%", left: "24%" },
        { top: "86%", left: "42%" },
        { top: "86%", left: "58%" },
        { top: "86%", left: "76%" },
      ];
    }
    return [
      { top: "15%", left: "26%" },
      { top: "15%", left: "50%" },
      { top: "15%", left: "74%" },
      { top: "85%", left: "26%" },
      { top: "85%", left: "50%" },
      { top: "85%", left: "74%" },
    ];
  }
  if (seats <= 2) {
    return [
      { top: "50%", left: "14%" },
      { top: "50%", left: "86%" },
    ];
  }
  return [
    { top: "14%", left: "50%" },
    { top: "50%", left: "86%" },
    { top: "86%", left: "50%" },
    { top: "50%", left: "14%" },
  ];
}

interface SeatedTableVisualProps {
  readonly tableNumber: string;
  readonly seats: number;
  readonly shape: "round" | "booth";
  readonly zone?: TableZone;
  readonly session: TableSessionState;
  readonly cart: ReadonlyArray<SharedCartItem>;
  readonly cartTotalPiasters: number;
  readonly locale: "en" | "ar";
}

export function SeatedTableVisual({
  tableNumber,
  seats,
  shape,
  zone,
  session,
  cart,
  cartTotalPiasters,
  locale,
}: SeatedTableVisualProps) {
  const isAr = locale === "ar";
  const isCounter = zone === "chef-counter";
  const visibleSeatSlots = getSeatPositions(seats, shape, zone);
  const overflowDiners = session.diners.slice(visibleSeatSlots.length);
  const seatLabelsFit = !isCounter && !(shape === "booth" && seats >= 6);
  const listNamesOnPhone = seats >= 5 || !seatLabelsFit;
  const totalDishUnits = cart.reduce((sum, item) => sum + item.quantity, 0);
  const openSeatCount = Math.max(0, seats - session.diners.length);

  return (
    <div className="flex flex-col gap-3 rounded-[24px] border border-border bg-card p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            {isAr ? "خريطة الجالسين على الترابيزة" : "Live Table Seating"}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-normal text-foreground">
              <span className="size-2 rounded-full bg-primary" />
              <span className="tabular-price">
                {isAr
                  ? session.diners.length === 1
                    ? "جالس واحد"
                    : session.diners.length === 2
                      ? "جالسان"
                      : `${session.diners.length} جالسين`
                  : `${session.diners.length} seated`}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full border border-dashed border-muted-foreground/70" />
              <span className="tabular-price">
                {isAr
                  ? openSeatCount === 0
                    ? "ممتلئة"
                    : openSeatCount === 1
                      ? "مقعد متاح"
                      : openSeatCount === 2
                        ? "مقعدان متاحان"
                        : `${openSeatCount} مقاعد متاحة`
                  : openSeatCount === 1
                    ? "1 open seat"
                    : `${openSeatCount} open seats`}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Physical Top-Down Seated Table Canvas (LTR-locked geometric coordinates) */}
      <div
        dir="ltr"
        className="relative mx-auto my-1 flex h-72 w-full max-w-md items-center justify-center rounded-[16px] bg-surface-tint/85 ring-1 ring-border/70 sm:h-76"
      >
        <div
          className={cn(
            "relative flex flex-col items-center justify-center border-2 border-foreground/20 bg-gradient-to-b from-card to-surface-tint px-2 py-2 shadow-sm",
            isCounter
              ? "-translate-y-12 min-h-22 w-[82%] max-w-72 rounded-[16px]"
              : shape === "booth"
                ? "min-h-28 w-[68%] max-w-64 rounded-[22px]"
                : "size-36 rounded-full sm:size-40",
          )}
        >
          <span className="text-xs font-normal tracking-wider text-muted-foreground uppercase">
            {isAr ? RESTAURANT_BRAND.nameAr : RESTAURANT_BRAND.nameEn}
          </span>
          <span className="text-xl font-bold tracking-tight text-foreground tabular-price">
            T{tableNumber}
          </span>
          <span className="mt-0.5 text-xs font-normal text-muted-foreground">
            {formatDishCount(totalDishUnits, isAr)}
          </span>
          {cartTotalPiasters > 0 ? (
            <bdi
              dir="ltr"
              className="mt-0.5 text-xs font-bold text-primary-ink tabular-price"
            >
              {formatEgp(cartTotalPiasters, locale)}
            </bdi>
          ) : null}
        </div>

        
          {visibleSeatSlots.map((pos, idx) => {
            const diner = session.diners[idx];
            if (diner) {
              const count = cart
                .filter((item) => item.ownerDinerId === diner.id)
                .reduce((s, item) => s + item.quantity, 0);
              const shortSeatName = formatTableDisplayName(
                diner.isYou ? (groupNameParts(diner.name)[0] ?? diner.name) : diner.name,
                seats >= 8 ? 9 : 12,
              );
              const fullTitle = diner.isYou
                ? isAr
                  ? `${diner.name} (أنت)`
                  : `${diner.name} (You)`
                : diner.name;

              return (
                <div
                  key={diner.id}
                  
                  
                  
                  
                  style={{ top: pos.top, left: pos.left, maxWidth: "34%" }}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
                >
                  <div className="relative" title={fullTitle}>
                    <AvatarDot
                      avatarId={diner.avatarId}
                      name={diner.name}
                      mode={diner.avatarStyle ?? "face"}
                      imageUrl={diner.avatarImageUrl}
                      size="md"
                      className={cn(
                        diner.isYou &&
                          "ring-2 ring-primary ring-offset-2 ring-offset-surface-tint",
                      )}
                    />
                    {count > 0 ? (
                      <span className="absolute -end-1 -top-1 flex min-w-4.5 items-center justify-center rounded-full bg-foreground px-1 py-0.5 text-xs font-bold text-background tabular-price ring-2 ring-card">
                        {count}
                      </span>
                    ) : null}
                  </div>
                  <span
                    dir="auto"
                    title={fullTitle}
                    className={cn(
                      "items-center gap-1 rounded-full bg-raised px-2 py-0.5 text-xs font-bold text-foreground shadow-xs ring-1 sm:px-2.5",
                      !seatLabelsFit
                        ? "hidden"
                        : listNamesOnPhone
                          ? "hidden max-w-full sm:inline-flex"
                          : "inline-flex max-w-full",
                      diner.isYou ? "ring-primary/40" : "ring-border dark:ring-white/12",
                    )}
                  >
                    <span className="min-w-0 truncate">{shortSeatName}</span>
                    {diner.isYou ? (
                      <span className="shrink-0 font-bold text-primary-ink">
                        · {isAr ? "أنت" : "You"}
                      </span>
                    ) : null}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={`open-seat-${idx}`}
                style={{ top: pos.top, left: pos.left }}
                aria-hidden="true"
                className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
              >
                <span className="flex size-9 items-center justify-center rounded-full border border-dashed border-border bg-transparent text-muted-foreground/70">
                  <span className="size-1.5 rounded-full bg-border" />
                </span>
                <span className="text-xs font-normal text-muted-foreground/80">
                  {isAr ? "متاح" : "Open"}
                </span>
              </div>
            );
          })}
        

        {overflowDiners.length > 0 ? (
          <span
            title={overflowDiners.map((d) => d.name).join(", ")}
            className="absolute end-3 bottom-3 inline-flex items-center rounded-full border border-border bg-raised px-2.5 py-0.5 text-xs font-bold text-foreground shadow-xs tabular-price dark:border-white/12"
          >
            +{overflowDiners.length}
          </span>
        ) : null}
      </div>

      {/* Narrow-Mobile Legend for 5+ Seat Booths (Keeps Table Visual Crisp & Zero Overlapping Pills) */}
      {(listNamesOnPhone || overflowDiners.length > 0) && session.diners.length > 0 ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-1.5",
            seatLabelsFit && overflowDiners.length === 0 && "sm:hidden",
          )}
        >
          {session.diners.map((diner) => {
            const count = cart
              .filter((item) => item.ownerDinerId === diner.id)
              .reduce((s, item) => s + item.quantity, 0);
            return (
              <span
                key={`legend-${diner.id}`}
                dir="auto"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full bg-surface-tint px-2.5 py-1 text-xs font-bold text-foreground ring-1",
                  diner.isYou ? "ring-primary/40" : "ring-border",
                )}
              >
                <AvatarDot
                  avatarId={diner.avatarId}
                  name={diner.name}
                  mode={diner.avatarStyle ?? "face"}
                  imageUrl={diner.avatarImageUrl}
                  size="xs"
                  ringless
                />
                <span className="max-w-[220px] truncate">
                  {formatTableDisplayName(diner.name, MAX_DISPLAY_NAME_LENGTH)}
                </span>
                {diner.isYou ? (
                  <span className="text-primary-ink">
                    · {isAr ? "أنت" : "You"}
                  </span>
                ) : null}
                {count > 0 ? (
                  <span className="rounded-full bg-foreground px-1.5 py-0.5 text-xs text-background tabular-price">
                    {count}
                  </span>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
