/** Staff phone-booking modal ("New booking") for cashier and admin reservations panels. */
import { useState, type FormEvent } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import { Add01Icon, AppIcon } from "@/components/icons";
import { useNowTick } from "@/components/shared/use-now-tick";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import {
  useBackendMode,
  useCreateStaffReservation,
  type CreateReservationMutationResult,
} from "@/data/api";
import type { SlotSuggestionItem } from "@/domain/contracts";
import {
  formatAssignedTablesLabel,
  MAX_BOOKING_HORIZON_DAYS,
  OPERATING_TIME_SLOTS,
} from "@/domain/reservation-engine";
import {
  getCairoDateOffset,
  toLocalIsoDate,
} from "@/features/reservations/reservation-date";
import { getAvailableStaffTimeSlots } from "@/features/staff/staff-booking-helpers";

const GUEST_OPTIONS: ReadonlyArray<number> = Array.from(
  { length: 20 },
  (_, index) => index + 1,
);

interface StaffBookingFormValues {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly guests: number;
  readonly date: string;
  readonly time: string;
  readonly specialRequest: string;
}

interface InitialBookingSlot {
  readonly date: string;
  readonly time: string;
}

function getInitialDateAndTime(nowMs: number): InitialBookingSlot {
  const todayIso = toLocalIsoDate(getCairoDateOffset(0, nowMs));
  const todaySlots = getAvailableStaffTimeSlots(todayIso, nowMs);
  if (todaySlots.length > 0) {
    return { date: todayIso, time: todaySlots[0]!.value };
  }
  const tomorrowIso = toLocalIsoDate(getCairoDateOffset(1, nowMs));
  return { date: tomorrowIso, time: OPERATING_TIME_SLOTS[0]!.value };
}

function StaffBookingForm({
  onSubmitBooking,
  onSuccess,
}: {
  readonly onSubmitBooking: (
    values: StaffBookingFormValues,
  ) => Promise<CreateReservationMutationResult>;
  readonly onSuccess: () => void;
}) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const nowMs = useNowTick(30_000);
  const [initial] = useState(() => getInitialDateAndTime(nowMs));

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [guests, setGuests] = useState(2);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [specialRequest, setSpecialRequest] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<ReadonlyArray<SlotSuggestionItem>>([]);

  const minDateIso = toLocalIsoDate(getCairoDateOffset(0, nowMs));
  const maxDateIso = toLocalIsoDate(getCairoDateOffset(MAX_BOOKING_HORIZON_DAYS, nowMs));
  const availableSlots = getAvailableStaffTimeSlots(date, nowMs);
  const timeOptions = availableSlots.length > 0 ? availableSlots : OPERATING_TIME_SLOTS;
  const effectiveTime = timeOptions.some((s) => s.value === time)
    ? time
    : (timeOptions[0]?.value ?? "7:00 PM");

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    setErrorText(null);
    setSuggestions([]);
    const slots = getAvailableStaffTimeSlots(nextDate, nowMs);
    if (slots.length > 0 && !slots.some((s) => s.value === time)) {
      setTime(slots[0]!.value);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setErrorText(null);
    setSuggestions([]);
    try {
      const result = await onSubmitBooking({
        name,
        phone,
        email,
        guests,
        date,
        time: effectiveTime,
        specialRequest,
      });
      if (result.ok) {
        const tableLabel = formatAssignedTablesLabel(result.assignedTableNumbers, isAr);
        toast.add({
          type: "success",
          title: isAr
            ? `تم تأكيد الحجز #${result.code} · ${tableLabel}`
            : `Booked #${result.code} · ${tableLabel}`,
        });
        onSuccess();
        return;
      }
      setErrorText(isAr ? result.errorAr : result.errorEn);
      if (result.suggestions && result.suggestions.length > 0) {
        setSuggestions(result.suggestions);
      }
    } catch {
      setErrorText(
        isAr
          ? "تعذر حفظ الحجز دلوقتي. جرب تاني."
          : "Could not save booking right now. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogContent showCloseButton={!busy} className="max-w-md rounded-3xl p-6">
      <DialogHeader className="gap-1">
        <DialogTitle className="text-base font-bold tracking-tight text-foreground">
          {isAr ? "حجز جديد (تليفون / استقبال)" : "New booking (phone / host)"}
        </DialogTitle>
        <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
          {isAr
            ? "يطبق نفس فحص الترابيزات وفارق الـ 20 دقيقة بدون شرط الساعتين أو إيقاف عدم الحضور."
            : "Uses the same table allocation and 20-min gaps without the 2-hour notice or no-show pause."}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="staff-booking-name" className="text-xs font-bold text-foreground">
              {isAr ? "اسم الضيف" : "Guest name"}
            </label>
            <Input
              id="staff-booking-name"
              required
              minLength={2}
              maxLength={80}
              disabled={busy}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isAr ? "مثال: أحمد علي" : "e.g. Mona Hassan"}
              className="h-9 rounded-2xl bg-surface-tint text-xs"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="staff-booking-phone" className="text-xs font-bold text-foreground">
              {isAr ? "رقم الموبايل" : "Phone"}
            </label>
            <Input
              id="staff-booking-phone"
              type="tel"
              required
              disabled={busy}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="010 2345 6789"
              dir="ltr"
              className="h-9 rounded-2xl bg-surface-tint text-xs tabular-price"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="staff-booking-email" className="text-xs font-bold text-foreground">
            {isAr ? "الإيميل (اختياري)" : "Email (optional)"}
          </label>
          <Input
            id="staff-booking-email"
            type="email"
            disabled={busy}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={
              isAr
                ? "سيبه فاضي لو مش محتاج إيميل تأكيد"
                : "Leave blank to skip confirmation email"
            }
            dir="ltr"
            className="h-9 rounded-2xl bg-surface-tint text-xs"
          />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="staff-booking-guests" className="text-xs font-bold text-foreground">
              {isAr ? "الأفراد" : "Party"}
            </label>
            <select
              id="staff-booking-guests"
              value={guests}
              disabled={busy}
              onChange={(e) => setGuests(Number(e.target.value))}
              className="h-9 rounded-2xl border border-border bg-surface-tint px-2.5 text-xs font-bold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {GUEST_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="staff-booking-date" className="text-xs font-bold text-foreground">
              {isAr ? "التاريخ" : "Date"}
            </label>
            <input
              id="staff-booking-date"
              type="date"
              required
              min={minDateIso}
              max={maxDateIso}
              disabled={busy}
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              dir="ltr"
              className="h-9 rounded-2xl border border-border bg-surface-tint px-2 text-xs font-bold text-foreground tabular-price outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="staff-booking-time" className="text-xs font-bold text-foreground">
              {isAr ? "الوقت" : "Time"}
            </label>
            <select
              id="staff-booking-time"
              value={effectiveTime}
              disabled={busy}
              onChange={(e) => setTime(e.target.value)}
              className="h-9 rounded-2xl border border-border bg-surface-tint px-2 text-xs font-bold text-foreground tabular-price outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {timeOptions.map((slot) => (
                <option key={slot.value} value={slot.value}>
                  {isAr ? slot.labelAr : slot.value}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="staff-booking-note" className="text-xs font-bold text-foreground">
            {isAr ? "ملاحظة (اختياري)" : "Note (optional)"}
          </label>
          <Input
            id="staff-booking-note"
            maxLength={240}
            disabled={busy}
            value={specialRequest}
            onChange={(e) => setSpecialRequest(e.target.value)}
            placeholder={
              isAr ? "مثال: ترابيزة هادية أو كرسي أطفال" : "e.g. quiet corner, high chair"
            }
            className="h-9 rounded-2xl bg-surface-tint text-xs"
          />
        </div>

        {errorText ? (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
          >
            <p className="font-bold">{errorText}</p>
            {suggestions.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((slot) => (
                  <button
                    key={slot.time}
                    type="button"
                    onClick={() => {
                      setTime(slot.time);
                      setErrorText(null);
                      setSuggestions([]);
                    }}
                    className="rounded-full bg-card px-2.5 py-1 text-xs font-bold text-foreground shadow-2xs hover:bg-secondary"
                  >
                    <bdi dir="ltr">{isAr ? slot.timeAr : slot.time}</bdi>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter className="mt-1 flex-row justify-end gap-2">
          <DialogClose
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                className="h-9 rounded-full px-4 text-xs font-bold"
              />
            }
          >
            {isAr ? "تراجع" : "Cancel"}
          </DialogClose>
          <Button
            type="submit"
            size="sm"
            disabled={busy}
            className="h-9 rounded-full px-4 text-xs font-bold"
          >
            {busy
              ? isAr
                ? "جارٍ الحفظ…"
                : "Booking…"
              : isAr
                ? "تأكيد الحجز"
                : "Create Booking"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function RemoteStaffBookingDialogBody({
  onSuccess,
}: {
  readonly onSuccess: () => void;
}) {
  const { locale } = useAppAppearance();
  const { authSessionToken } = useKraveStore();
  const createStaffReservation = useCreateStaffReservation();

  return (
    <StaffBookingForm
      onSuccess={onSuccess}
      onSubmitBooking={async (values) => {
        if (!authSessionToken) {
          return {
            ok: false,
            errorEn: "Your staff session expired. Sign in again.",
            errorAr: "انتهت جلستك. سجل دخول تاني.",
          };
        }
        return createStaffReservation({
          sessionToken: authSessionToken,
          name: values.name,
          phone: values.phone,
          email: values.email.trim() || undefined,
          guests: values.guests,
          date: values.date,
          time: values.time,
          specialRequest: values.specialRequest.trim() || undefined,
          originUrl: window.location.origin,
          locale,
        });
      }}
    />
  );
}

function OfflineStaffBookingDialogBody({
  onSuccess,
}: {
  readonly onSuccess: () => void;
}) {
  return (
    <StaffBookingForm
      onSuccess={onSuccess}
      onSubmitBooking={async () => ({
        ok: false,
        errorCode: "unavailable_offline",
        errorEn: "Phone bookings require the live server.",
        errorAr: "الحجز التليفوني محتاج الاتصال بالخادم.",
      })}
    />
  );
}

export function StaffNewBookingButton() {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const backendMode = useBackendMode();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-8 shrink-0 rounded-full px-3.5 text-xs font-bold"
      >
        <AppIcon icon={Add01Icon} size={13} data-icon="inline-start" />
        <span>{isAr ? "حجز جديد" : "New booking"}</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          backendMode.isRemoteActive ? (
            <RemoteStaffBookingDialogBody onSuccess={() => setOpen(false)} />
          ) : (
            <OfflineStaffBookingDialogBody onSuccess={() => setOpen(false)} />
          )
        ) : null}
      </Dialog>
    </>
  );
}
