/** Table opening, reservation code claim, and 4-digit PIN join form. */
import { Link } from "@tanstack/react-router";
import { useId } from "react";
import type { FloorTableInfo, TableReservation } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowRight02Icon,
  Calendar03Icon,
  ShoppingBag01Icon,
} from "@/components/icons";
import {
  AVATAR_DOT_PRESETS,
  AvatarDot,
} from "@/components/shared/AvatarDot";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { MAX_DISPLAY_NAME_LENGTH } from "@/domain/display-name";
import { formatSeatCount } from "@/domain/formatters";
import {
  normalizeDigitsOnly,
  sanitizePersonNameInput,
} from "@/domain/input-validation";
import { formatZoneLabel } from "@/domain/reservation-engine"; import { PickedTableNotes } from "@/features/table/PickedTableNotes";
import type { ServiceHoursStatus } from "@/domain/service-hours";
import { cn } from "@/lib/utils";

export function formatPinCooldown(sec: number, isAr: boolean): string {
  const safe = Math.max(0, Math.ceil(sec));
  if (safe < 60) {
    return isAr ? `${safe} ثانية` : `${safe}s`;
  }
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  if (rem === 0) {
    return isAr
      ? mins === 1
        ? "دقيقة واحدة"
        : `${mins} دقائق`
      : `${mins}m`;
  }
  return isAr ? `${mins} د ${rem} ث` : `${mins}m ${rem}s`;
}

export function formatPinAttemptsLeft(count: number, isAr: boolean): string {
  if (isAr) {
    if (count === 1) {
      return "متبقي محاولة واحدة";
    }
    if (count === 2) {
      return "متبقي محاولتان";
    }
    return `متبقي ${count} محاولات`;
  }
  return count === 1 ? "1 attempt left" : `${count} attempts left`;
}

interface TableCheckInFormProps {
  readonly isAr: boolean;
  readonly isStaff: boolean;
  readonly isVenueClosedForNewTables: boolean;
  readonly serviceStatus: ServiceHoursStatus;
  readonly pickedTable: FloorTableInfo | undefined;
  readonly firstOpenTable: FloorTableInfo | undefined;
  readonly isMeSeatedOnPickedTable: boolean;
  readonly myReservationForPickedTable: TableReservation | undefined;
  readonly isPickedTableReservedForWalkIn: boolean;
  readonly preBagItemCount: number;
  readonly reservationCodeDraft: string;
  readonly onReservationCodeChange: (value: string) => void;
  readonly pin: string;
  readonly onPinChange: (digits: string) => void;
  readonly pinError: boolean;
  readonly pinAttemptsLeft: number | null;
  readonly pinLockoutSec: number;
  readonly pinTableThrottled: boolean;
  readonly guestName: string;
  readonly onGuestNameChange: (value: string) => void;
  readonly nameError: boolean;
  readonly selectedAvatarId: number;
  readonly onSelectAvatar: (avatarId: number) => void;
  readonly seatingPending: boolean;
  readonly onQuickPickTable: (tableNumber: string) => void;
  readonly onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

export function TableCheckInForm({
  isAr,
  isStaff,
  isVenueClosedForNewTables,
  serviceStatus,
  pickedTable,
  firstOpenTable,
  isMeSeatedOnPickedTable,
  myReservationForPickedTable,
  isPickedTableReservedForWalkIn,
  preBagItemCount,
  reservationCodeDraft,
  onReservationCodeChange,
  pin,
  onPinChange,
  pinError,
  pinAttemptsLeft,
  pinLockoutSec,
  pinTableThrottled,
  guestName,
  onGuestNameChange,
  nameError,
  selectedAvatarId,
  onSelectAvatar,
  seatingPending,
  onQuickPickTable,
  onSubmit,
}: TableCheckInFormProps) {
  const uid = useId();
  if (
    isVenueClosedForNewTables &&
    !(pickedTable?.occupied && isMeSeatedOnPickedTable)
  ) {
    return (
      <div className="flex flex-col gap-4 py-1">
        {pickedTable ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-surface-tint px-4 py-3 text-xs">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-bold text-foreground">
                {isAr
                  ? `ترابيزة ${pickedTable.number}`
                  : `Table ${pickedTable.number}`}
              </span>
              <span className="truncate text-muted-foreground">
                {formatZoneLabel(pickedTable.zone, isAr)} ·{" "}
                {formatSeatCount(pickedTable.seats, isAr)}
              </span>
            </div>
            <span className="shrink-0 text-xs font-normal text-muted-foreground">
              {isAr ? `تفتح ${serviceStatus.opensAtLabelAr}` : `Opens ${serviceStatus.opensAtLabelEn}`}
            </span>
          </div>
        ) : null}

        <p className="text-xs leading-relaxed text-muted-foreground">
          {isAr
            ? `المطعم مغلق دلوقتي وبنفتح يومياً من ${serviceStatus.opensAtLabelAr} لـ ${serviceStatus.closesAtLabelAr}. تقدر تحجز ترابيزة للنهاردة أو تجهّز أطباقك في السلة من دلوقتي عشان تكون جاهزة أول ما نقعد.`
            : `Dining tables open daily ${serviceStatus.opensAtLabelEn} – ${serviceStatus.closesAtLabelEn} Cairo. Reserve a table for today, or browse the menu and pre-build your bag now, it stays saved in this browser until we open.`}
        </p>

        <div className="flex flex-col gap-2.5">
          <Link
            to="/"
            hash="reserve"
            className={cn(
              buttonVariants({ variant: "default", size: "lg" }),
              "h-11 w-full rounded-full font-bold",
            )}
          >
            <AppIcon icon={Calendar03Icon} size={15} data-icon="inline-start" />
            <span>
              {isAr ? "احجز ترابيزة للنهاردة" : "Reserve a Table for Today"}
            </span>
            <AppIcon
              icon={ArrowRight02Icon}
              size={15}
              data-icon="inline-end"
              mirrorInRtl
            />
          </Link>

          <Link
            to="/menu"
            className={cn(
              buttonVariants({ variant: "secondary", size: "lg" }),
              "h-11 w-full rounded-full font-bold",
            )}
          >
            <AppIcon
              icon={ShoppingBag01Icon}
              size={15}
              data-icon="inline-start"
            />
            <span>
              {preBagItemCount > 0
                ? isAr
                  ? `متابعة تجهيز السلة (${preBagItemCount})`
                  : `Continue Building Bag (${preBagItemCount})`
                : isAr
                  ? "تصفح المنيو وجهّز سلتك بدري"
                  : "Browse Menu & Pre-Build Bag"}
            </span>
          </Link>
        </div>
      </div>
    );
  }

  if (!pickedTable) {
    return (
      <div className="flex flex-col gap-4 py-1">
        {firstOpenTable ? (
          <Button
            type="button"
            size="lg"
            onClick={() => onQuickPickTable(firstOpenTable.number)}
            className="h-11 w-full rounded-full font-bold"
          >
            <span>
              {isAr
                ? `اختر أقرب ترابيزة متاحة (ترابيزة ${firstOpenTable.number})`
                : `Quick-pick Open Table ${firstOpenTable.number}`}
            </span>
            <AppIcon
              icon={ArrowRight02Icon}
              data-icon="inline-end"
              mirrorInRtl
            />
          </Button>
        ) : null}
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isAr
            ? "أو اضغط على أي ترابيزة من الخريطة للبدء."
            : "Or tap any table directly on the floor plan."}
        </p>
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-tint p-4 text-xs">
          <div className="flex items-start gap-2.5">
            <span className="mt-1 size-2.5 shrink-0 rounded-full bg-status-ready" />
            <div className="flex flex-col gap-0.5">
              <span className="font-bold text-foreground">
                {isAr ? "ترابيزة متاحة" : "Open table"}
              </span>
              <span className="text-muted-foreground">
                {isAr
                  ? "تفتح فورا وتطلعلك كود من 4 أرقام تشاركه مع صحابك."
                  : "Starts right away and generates a fresh 4-digit PIN for friends."}
              </span>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="mt-1 size-2.5 shrink-0 rounded-full bg-primary" />
            <div className="flex flex-col gap-0.5">
              <span className="font-bold text-foreground">
                {isAr ? "ترابيزة مشغولة" : "Occupied table"}
              </span>
              <span className="text-muted-foreground">
                {isAr
                  ? "تطلب كود الترابيزة (4 أرقام) من أي حد قاعد عليها للانضمام لنفس السلة."
                  : "Enter the 4-digit PIN shown on any seated tablemate's screen."}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <PickedTableNotes pickedTable={pickedTable} isAr={isAr} />{pickedTable.reserved && !pickedTable.occupied ? (
        <div className="flex flex-col gap-2.5 rounded-2xl bg-surface-tint p-4 text-xs">
          <div className="flex items-center justify-between gap-2 font-bold text-foreground">
            <span>
              {myReservationForPickedTable
                ? isAr
                  ? `دي ترابيزتك المحجوزة (ترابيزة ${pickedTable.number})`
                  : `This is your reserved table (Table ${pickedTable.number})`
                : isAr
                  ? `ترابيزة ${pickedTable.number} محجوزة لحجز مؤكد`
                  : `Table ${pickedTable.number} is held for a reservation`}
            </span>
            {pickedTable.reservedUntilLabel ? (
              <bdi dir="ltr" className="text-xs font-bold text-primary-ink tabular-price">
                {isAr ? "حتى " : "until "}
                {pickedTable.reservedUntilLabel}
              </bdi>
            ) : null}
          </div>
          <p className="leading-relaxed text-muted-foreground">
            {myReservationForPickedTable ? (
              isAr ? (
                "اضغط بالأسفل لتأكيد وصولك وفتح الترابيزة فورا."
              ) : (
                "Tap below to check in and start ordering at your reserved table."
              )
            ) : isAr ? (
              <>
                الترابيزة محجوزة لحد الساعة{" "}
                <bdi dir="ltr" className="font-bold text-foreground">
                  {pickedTable.reservedUntilLabel ?? ""}
                </bdi>
                . لو ده حجزك، اكتب كود الحجز بتاعك تحت لاستلام الترابيزة، أو
                اختار أي ترابيزة خضراء متاحة للجلوس فورا.
              </>
            ) : (
              <>
                Held until{" "}
                <bdi dir="ltr" className="font-bold text-foreground">
                  {pickedTable.reservedUntilLabel ?? ""}
                </bdi>
                . If this is your booking, enter your reservation code below to
                claim your table, or tap any open green table.
              </>
            )}
          </p>
          {!myReservationForPickedTable && !isStaff ? (
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${uid}reservation-claim-code`}
                className="text-xs font-bold text-foreground"
              >
                {isAr
                  ? "كود الحجز (للضيوف أصحاب الحجز)"
                  : "Reservation Code (Booking Holder)"}
              </label>
              <Input
                id={`${uid}reservation-claim-code`}
                dir="ltr"
                value={reservationCodeDraft}
                maxLength={16}
                onChange={(event) =>
                  onReservationCodeChange(
                    event.target.value
                      .toUpperCase()
                      .replaceAll(/[^A-Z0-9-]/g, ""),
                  )
                }
                placeholder="KR-XXXXXX"
                className="h-9 rounded-full bg-raised text-xs uppercase"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {pickedTable.occupied ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-primary/8 px-3.5 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse">
              {pickedTable.activeDiners.map((d) => (
                <AvatarDot
                  key={d.id}
                  avatarId={d.avatarId}
                  name={d.name}
                  mode={d.avatarStyle ?? "face"}
                  imageUrl={d.avatarImageUrl}
                  size="xs"
                  className="ring-2 ring-card"
                />
              ))}
            </div>
            <span
              title={pickedTable.activeDiners
                .map((d) => d.name)
                .join(isAr ? " و" : " & ")}
              className="truncate font-bold text-foreground"
            >
              {pickedTable.activeDiners.every((d) => d.name === "Guest")
                ? (isAr ? "الترابيزة عليها ضيوف" : "Guests at this table")
                : `${isAr ? "الجالسين الآن: " : "Seated now: "}${pickedTable.activeDiners.map((d) => d.name).join(isAr ? " و" : " & ")}`}
            </span>
          </div>
          <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-price">
            {pickedTable.activeDiners.length}/{pickedTable.seats}{" "}
            {isAr ? "جالسين" : "seated"}
          </span>
        </div>
      ) : null}

      <FieldGroup className="gap-4">
        {pickedTable.occupied && !isMeSeatedOnPickedTable ? (
          <Field data-invalid={pinError || undefined}>
            <FieldLabel htmlFor={`${uid}table-pin-input`}>
              {isAr ? "كود الترابيزة (4 أرقام)" : "4-Digit Table PIN"}
            </FieldLabel>
            <div dir="ltr" className="w-fit">
              <InputOTP
                id={`${uid}table-pin-input`}
                maxLength={4}
                inputMode="numeric"
                pattern="^[0-9\u0660-\u0669\u06F0-\u06F9]*$"
                value={pin}
                disabled={pinLockoutSec > 0}
                onChange={(val) => onPinChange(normalizeDigitsOnly(val, 4))}
                aria-invalid={pinError || undefined}
                aria-describedby={
                  pinError ? `${uid}table-pin-error` : `${uid}table-pin-hint`
                }
                aria-label={isAr ? "كود الترابيزة" : "Table PIN"}
              >
                <InputOTPGroup>
                  <InputOTPSlot
                    index={0}
                    className="size-11 text-base font-bold"
                  />
                  <InputOTPSlot
                    index={1}
                    className="size-11 text-base font-bold"
                  />
                  <InputOTPSlot
                    index={2}
                    className="size-11 text-base font-bold"
                  />
                  <InputOTPSlot
                    index={3}
                    className="size-11 text-base font-bold"
                  />
                </InputOTPGroup>
              </InputOTP>
            </div>
            {pinLockoutSec > 0 ? (
              <p
                id={`${uid}table-pin-error`}
                role="alert"
                className="text-xs font-bold leading-relaxed text-destructive tabular-price"
              >
                {pinTableThrottled
                  ? isAr
                    ? `تم إيقاف محاولات الانضمام لهذه الترابيزة مؤقتاً، جرب تاني بعد ${formatPinCooldown(pinLockoutSec, true)}. اطلب من حد قاعد عليها يوريك الكود، أو كلم حد من فريقنا.`
                    : `Too many wrong guesses on this table, try again in ${formatPinCooldown(pinLockoutSec, false)}. Ask someone seated there to show you the PIN, or ask our team.`
                  : isAr
                    ? `محاولات خاطئة كتير، جرب تاني بعد ${formatPinCooldown(pinLockoutSec, true)}. اتأكد من الكود من أي حد قاعد على الترابيزة (الكود ظاهر فوق في شاشته).`
                    : `Too many wrong attempts, wait ${formatPinCooldown(pinLockoutSec, false)}. Ask anyone seated at this table (the PIN is shown at the top of their screen).`}
              </p>
            ) : pinError ? (
              <p
                id={`${uid}table-pin-error`}
                role="alert"
                className="text-xs font-bold leading-relaxed text-destructive"
              >
                {pinAttemptsLeft !== null
                  ? isAr
                    ? `الكود غير صحيح (${formatPinAttemptsLeft(pinAttemptsLeft, true)}). اسأل أي حد قاعد على ترابيزة ${pickedTable.number}, الكود ظاهر فوق في شاشته.`
                    : `Incorrect PIN (${formatPinAttemptsLeft(pinAttemptsLeft, false)}). Ask anyone seated at Table ${pickedTable.number}, the PIN is at the top of their screen.`
                  : isAr
                    ? `كود ترابيزة ${pickedTable.number} غير صحيح. اسأل أي حد قاعد على الترابيزة, كود الـ 4 أرقام ظاهر فوق في شاشته.`
                    : `Incorrect PIN for Table ${pickedTable.number}. Ask anyone already seated there, the 4-digit PIN is shown at the top of their screen.`}
              </p>
            ) : (
              <FieldDescription id={`${uid}table-pin-hint`}>
                {isAr
                  ? "اسأل أي حد قاعد على الترابيزة دي, كود الـ 4 أرقام ظاهر فوق في شاشته. أو اختار ترابيزة خضراء متاحة للبدء فورا."
                  : "Ask anyone already seated at this table, the 4-digit PIN is shown at the top of their screen. Or tap any green open table to start fresh."}
              </FieldDescription>
            )}
          </Field>
        ) : null}

        <Field data-invalid={nameError || undefined}>
          <FieldLabel htmlFor={`${uid}guest-first-name`}>
            {isAr ? "اسمك على الترابيزة" : "Your Name at Table"}
          </FieldLabel>
          <Input
            id={`${uid}guest-first-name`}
            required
            minLength={2}
            value={guestName}
            maxLength={MAX_DISPLAY_NAME_LENGTH}
            aria-invalid={nameError || undefined}
            aria-describedby={nameError ? `${uid}guest-name-error` : undefined}
            onChange={(event) =>
              onGuestNameChange(
                sanitizePersonNameInput(
                  event.target.value,
                  MAX_DISPLAY_NAME_LENGTH,
                ),
              )
            }
            placeholder={isAr ? "مثال: كريم" : "e.g. Karim"}
            autoComplete="given-name"
          />
          {nameError ? (
            <p
              id={`${uid}guest-name-error`}
              role="alert"
              className="text-xs font-bold text-destructive"
            >
              {isAr
                ? "اكتب اسمك (حرفين على الأقل) عشان صحابك على الترابيزة يعرفوا أطباقك."
                : "Enter your name (at least 2 characters) so tablemates recognize your dishes."}
            </p>
          ) : null}
        </Field>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold text-foreground">
            {isAr ? "لون الأفاتار" : "Avatar color"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {AVATAR_DOT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-label={preset.label}
                aria-pressed={selectedAvatarId === preset.id}
                onClick={() => onSelectAvatar(preset.id)}
                className={cn(
                  "rounded-full p-0.5 transition-[scale,opacity] duration-150 ease-[var(--ease-out)] motion-reduce:transition-opacity",
                  selectedAvatarId === preset.id
                    ? "scale-110 ring-2 ring-foreground motion-reduce:scale-100"
                    : "scale-100 opacity-75 hover:opacity-100",
                )}
              >
                <AvatarDot avatarId={preset.id} size="sm" />
              </button>
            ))}
          </div>
        </div>
      </FieldGroup>

      <Button
        type="submit"
        size="lg"
        disabled={
          seatingPending || pinLockoutSec > 0 || isPickedTableReservedForWalkIn
        }
        className="h-11 w-full rounded-full font-bold active:scale-[0.96]"
      >
        <span>
          {isPickedTableReservedForWalkIn
            ? isAr
              ? "الترابيزة محجوزة (أدخل كود الحجز)"
              : "Reserved (Enter Booking Code)"
            : pickedTable.reserved && !pickedTable.occupied
              ? isAr
                ? `تأكيد الوصول وفتح ترابيزة ${pickedTable.number}`
                : `Check In & Open Table ${pickedTable.number}`
              : pinLockoutSec > 0
                ? isAr
                  ? `انتظر ${formatPinCooldown(pinLockoutSec, true)}`
                  : `Wait ${formatPinCooldown(pinLockoutSec, false)}`
                : pickedTable.occupied
                  ? isMeSeatedOnPickedTable
                    ? isAr
                      ? `متابعة ترابيزة ${pickedTable.number}`
                      : `Resume Table ${pickedTable.number}`
                    : isAr
                      ? `انضم لترابيزة ${pickedTable.number}`
                      : `Join Table ${pickedTable.number}`
                  : isAr
                    ? `افتح ترابيزة ${pickedTable.number}`
                    : `Open Table ${pickedTable.number}`}
        </span>
        <AppIcon
          icon={ArrowRight02Icon}
          data-icon="inline-end"
          mirrorInRtl
        />
      </Button>
    </form>
  );
}
