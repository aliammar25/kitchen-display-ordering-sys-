/** Homepage reservation booking widget with live Cairo slot availability and Turnstile. */
import { Link } from "@tanstack/react-router";
import { arEG, enUS } from "react-day-picker/locale";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  useKraveStore,
  type ReservationOccasion,
  type SeatingPreference,
  type SlotSuggestionItem,
  type TableReservation,
} from "@/app/store/store-context";
import {
  Alert02Icon,
  AppIcon,
  ArrowDown01Icon,
  ArrowRight02Icon,
  Calendar03Icon,
  Call02Icon,
  Clock01Icon,
  Location01Icon,
  Mail01Icon,
  QrCode01Icon,
  SparklesIcon,
  UserGroupIcon,
} from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import { useTurnstile } from "@/components/shared/use-turnstile";
import { HomeReservationStatusCard } from "@/features/reservations/HomeReservationStatusCard";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { RESTAURANT_BRAND } from "@/config/brand";
import { bookingFailureMessage } from "@/features/reservations/booking-error-copy";
import {
  useSlotAvailabilityBackend,
  type SlotAvailabilityDoc,
} from "@/data/api";
import { formatGuestCount } from "@/domain/formatters";
import {
  hasMeaningfulName,
  isValidEmailAddress,
  sanitizePersonNameInput,
  sanitizePhoneInput,
} from "@/domain/input-validation";
import { isValidEgyptianMobile } from "@/domain/phone";
import {
  cairoLocalDateTimeToUtcMs,
  formatAssignedTablesLabel,
  formatOccasionLabel,
  formatZoneLabel,
  getSeatingDurationMinutes,
  GRACE_PERIOD_MINUTES,
  MIN_LEAD_TIME_MS,
  parseTimeSlotToMinutes,
} from "@/domain/reservation-engine";
import { getReservationTimeAvailability } from "@/domain/slot-availability";
import {
  formatReadableBookingDate,
  formatTimeSlotLabel,
  parseIsoDateToLocal,
  selectLatestHomeReservation,
} from "@/features/reservations/home-reservation-selection";
import {
  getCairoDateOffset,
  toLocalIsoDate,
} from "@/features/reservations/reservation-date";
import { cn } from "@/lib/utils";

const GUEST_COUNTS: ReadonlyArray<number> = Array.from(
  { length: 20 },
  (_, index) => index + 1,
);

const OCCASION_OPTIONS: ReadonlyArray<ReservationOccasion> = [
  "none",
  "birthday",
  "anniversary",
  "family",
  "business",
  "date",
];

const SEATING_ZONE_OPTIONS: ReadonlyArray<SeatingPreference> = [
  "any",
  "indoor",
  "patio",
  "chef-counter",
  "private",
];

function RemoteSlotAvailabilityProbe({
  date,
  time,
  guests,
  seatingZone,
  onUpdate,
}: {
  readonly date: string;
  readonly time: string;
  readonly guests: number;
  readonly seatingZone: SeatingPreference;
  readonly onUpdate: (data: SlotAvailabilityDoc | undefined) => void;
}) {
  const result = useSlotAvailabilityBackend({
    date,
    time,
    guests,
    seatingZone,
  });

  useEffect(() => {
    onUpdate(result);
  }, [onUpdate, result]);

  return null;
}

export function ReserveTableSection() {
  const { locale, dir } = useAppAppearance();
  const { backendMode, account, createReservation, reservations } =
    useKraveStore();
  const isAr = locale === "ar";

  const [clockNowMs, setClockNowMs] = useState<number>(() => Date.now());

  const todayDate = getCairoDateOffset(0, clockNowMs);
  const tomorrowDate = getCairoDateOffset(1, clockNowMs);
  const maxDate = getCairoDateOffset(30, clockNowMs);
  const todayIso = toLocalIsoDate(todayDate);
  const tomorrowIso = toLocalIsoDate(tomorrowDate);

  const [resNameDraft, setResNameDraft] = useState<string | null>(null);
  const [resPhoneDraft, setResPhoneDraft] = useState<string | null>(null);
  const [resEmailDraft, setResEmailDraft] = useState<string | null>(null);
  const [resDate, setResDate] = useState<string>(tomorrowIso);
  const [resTime, setResTime] = useState("8:00 PM");
  const [resGuests, setResGuests] = useState(4);
  const [resOccasion, setResOccasion] = useState<ReservationOccasion>("none");
  const [resZone, setResZone] = useState<SeatingPreference>("any");
  const [resSpecialRequest, setResSpecialRequest] = useState("");
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const turnstile = useTurnstile(
    "reserve",
    isAr ? "فشل التحقق. جرّب تاني." : "Verification failed. Retry",
  );
  const [errorSuggestions, setErrorSuggestions] = useState<
    ReadonlyArray<SlotSuggestionItem>
  >([]);
  const [liveAvailability, setLiveAvailability] = useState<
    SlotAvailabilityDoc | undefined
  >(undefined);
  const [justBooked, setJustBooked] = useState<TableReservation | null>(null);
  const [seenJustBookedId, setSeenJustBookedId] = useState<string | null>(null);

  if (justBooked) {
    const inLive = reservations.some((r) => r.id === justBooked.id);
    if (inLive && seenJustBookedId !== justBooked.id) {
      setSeenJustBookedId(justBooked.id);
    } else if (!inLive && seenJustBookedId === justBooked.id) {
      setJustBooked(null);
      setSeenJustBookedId(null);
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => setClockNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const accountFullName =
    [account?.firstName, account?.lastName].filter(Boolean).join(" ").trim() ||
    account?.name ||
    "";
  const resName = resNameDraft ?? accountFullName;
  const resPhone = resPhoneDraft ?? account?.phone ?? "";
  const resEmail = resEmailDraft ?? account?.email ?? "";

  const { availableTimeSlots, todayHasBookableSlots } = useMemo(
    () => getReservationTimeAvailability(todayIso, resDate, clockNowMs),
    [clockNowMs, resDate, todayIso],
  );

  const effectiveTime = useMemo(() => {
    if (availableTimeSlots.some((slot) => slot.value === resTime)) {
      return resTime;
    }
    return availableTimeSlots[0]?.value ?? "8:00 PM";
  }, [availableTimeSlots, resTime]);

  const latestReservation = useMemo(
    () =>
      selectLatestHomeReservation({
        justBooked,
        seenJustBookedInLive: seenJustBookedId === justBooked?.id,
        reservations,
        clockNowMs,
      }),
    [clockNowMs, justBooked, reservations, seenJustBookedId],
  );
  const selectedDateObj = parseIsoDateToLocal(resDate);
  const seatingDurationMinutes = getSeatingDurationMinutes(resGuests);

  const displayedSuggestions: ReadonlyArray<SlotSuggestionItem> =
    errorSuggestions.length > 0
      ? errorSuggestions
      : liveAvailability && !liveAvailability.available
        ? liveAvailability.suggestions
        : [];

  const handleSubmitReservation = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setFormError(null);
    setErrorSuggestions([]);

    if (!hasMeaningfulName(resName)) {
      setFormError(
        isAr
          ? "اكتب اسمك الكامل بحروف حقيقية للمتابعة."
          : "Enter your full name using real letters.",
      );
      return;
    }
    if (!isValidEgyptianMobile(resPhone)) {
      setFormError(
        isAr
          ? "اكتب رقم موبايل مصري حقيقي (مثال: 010 2345 6789). الأرقام المكررة أو الوهمية غير مقبولة."
          : "Enter a real Egyptian mobile number (e.g. 010 2345 6789). Repeated or placeholder digits are not accepted.",
      );
      return;
    }
    const cleanedEmail = resEmail.trim().toLowerCase();
    if (!isValidEmailAddress(cleanedEmail)) {
      setFormError(
        isAr
          ? "اكتب بريد إلكتروني صحيح لنبعتلك عليه التذكرة ورابط التعديل."
          : "Enter a valid email address so we can send your ticket and manage link.",
      );
      return;
    }
    if (resDate < todayIso) {
      setFormError(
        isAr
          ? "اختار تاريخ النهاردة أو أي يوم خلال 30 يوم."
          : "Pick today or any date up to 30 days ahead.",
      );
      setResDate(tomorrowIso);
      return;
    }
    const slotMinutes = parseTimeSlotToMinutes(effectiveTime);
    const slotStartMs =
      slotMinutes !== null
        ? cairoLocalDateTimeToUtcMs(resDate, slotMinutes)
        : null;
    if (slotStartMs === null || slotStartMs < Date.now() + MIN_LEAD_TIME_MS) {
      setFormError(
        isAr
          ? "الحجز الأونلاين يتطلب ساعتين مقدماً على الأقل. يمكنك الحضور مباشرة أو اختيار وقت لاحق."
          : "Online bookings require at least 2 hours notice. Walk-ins are welcome, or pick a later slot.",
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const turnstileToken = await turnstile.ensureToken();
      if (turnstile.isEnabled && !turnstileToken) {
        setFormError(
          isAr
            ? "تعذر إكمال التحقق الأمني. تأكد من الاتصال وحاول مرة تانية."
            : "Security verification could not complete. Check your connection and try again.",
        );
        return;
      }

      const result = await createReservation({
        name: resName,
        phone: resPhone,
        email: cleanedEmail,
        date: resDate,
        time: effectiveTime,
        guests: resGuests,
        occasion: resOccasion,
        seatingZone: resZone,
        specialRequest: resSpecialRequest.trim() || undefined,
        locale,
        turnstileToken: turnstileToken ?? undefined,
      });

      if (!result.ok) {
        setFormError(bookingFailureMessage(result, isAr));
        if (result.suggestions && result.suggestions.length > 0) {
          setErrorSuggestions(result.suggestions);
        }
        return;
      }

      const booking = result.reservation;
      setSeenJustBookedId(null);
      setJustBooked(booking);
      setResNameDraft(null);
      setResPhoneDraft(null);
      setResEmailDraft(null);
      setResSpecialRequest("");
      setFormError(null);
      setErrorSuggestions([]);

      const tableNote = formatAssignedTablesLabel(
        booking.assignedTableNumbers,
        isAr,
      );

      toast.add({
        type: "success",
        title: isAr
          ? `تم تأكيد الحجز \u2066#${booking.id}\u2069`
          : `Booking confirmed (#${booking.id})`,
        description: isAr
          ? `${tableNote} · ${formatReadableBookingDate(booking.date, true)} · ${formatTimeSlotLabel(booking.time, true)}`
          : `${tableNote} · ${formatReadableBookingDate(booking.date, false)} at ${booking.time}`,
      });
    } catch {
      setFormError(
        isAr
          ? "تعذر إتمام الحجز حاليا. حاول مرة تانية."
          : "Could not complete your reservation right now. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      turnstile.reset();
    }
  };

  return (
    <section
      id="reserve"
      className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20"
    >
      {backendMode !== "local" ? (
        <RemoteSlotAvailabilityProbe
          date={resDate}
          time={effectiveTime}
          guests={resGuests}
          seatingZone={resZone}
          onUpdate={setLiveAvailability}
        />
      ) : null}

      <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Left Column (5 cols): Standalone Rounded Dining Room Visual + Confirmed Ticket Card */}
        <div className="relative flex min-h-[280px] flex-col justify-between overflow-hidden rounded-[28px] bg-pass shadow-card lg:col-span-5 lg:min-h-full">
            <DishImage
              src="/images/krave-dining-room.jpg"
              alt={
                isAr
                  ? "صالة مطعم كريف المفتوحة على المطبخ"
                  : "Sunlit Krave open-kitchen dining room"
              }
              outlined={false}
              className="absolute inset-0 size-full"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/28 to-black/42"
            />

            <div className="relative z-10 flex items-center justify-between gap-2 p-4 sm:p-5">
              <a
                href={RESTAURANT_BRAND.mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-black/52 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md transition-colors hover:bg-black/70"
              >
                <AppIcon icon={Location01Icon} size={13} className="text-hero-accent" />
                <span>
                  {isAr ? RESTAURANT_BRAND.locationAr : RESTAURANT_BRAND.locationEn}
                </span>
              </a>
              <span className="rounded-full bg-black/52 px-2.5 py-1 text-xs font-bold text-white/90 backdrop-blur-md tabular-price">
                <bdi dir="ltr">{isAr ? "12:00 م - 11:30 م" : "12 PM - 11:30 PM"}</bdi>
              </span>
            </div>

            <div className="relative z-10 flex flex-col gap-2.5 p-4 sm:p-5">
              {latestReservation ? (
                <HomeReservationStatusCard
                  reservation={latestReservation}
                  isAr={isAr}
                />
              ) : null}

              <div className="flex items-center justify-between gap-2 rounded-2xl bg-black/55 px-3.5 py-2.5 text-xs text-white backdrop-blur-md">
                <span className="inline-flex items-center gap-1.5 text-white/90">
                  <AppIcon icon={Clock01Icon} size={14} className="text-hero-accent" />
                  <span>{isAr ? "جاي دلوقتي بدون حجز؟" : "Walking in right now?"}</span>
                </span>
                <Link
                  to="/table"
                  className="inline-flex items-center gap-1 font-bold text-hero-accent transition-colors hover:text-white"
                >
                  <AppIcon icon={QrCode01Icon} size={13} />
                  <span>{isAr ? "خريطة الترابيزات" : "Open Floor Plan"}</span>
                </Link>
              </div>
            </div>
        </div>

        {/* Right Column (7 cols): Open-Canvas Reservation Studio (Zero Outer Card Box) */}
        <div className="flex flex-col justify-between gap-5 py-1 lg:col-span-7">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-2xl font-bold tracking-[-0.03em] text-balance text-foreground sm:text-3xl">
                  {isAr ? "احجز ترابيزتك مسبقا." : "Reserve your table ahead."}
                </h2>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground tabular-price">
                  <AppIcon icon={Clock01Icon} size={13} className="text-primary" />
                  <span>
                    {isAr ? (
                      <>
                        جلسة <bdi dir="ltr">{seatingDurationMinutes}</bdi> دقيقة
                      </>
                    ) : (
                      `${seatingDurationMinutes} min seating`
                    )}
                  </span>
                </span>
              </div>
              <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
                {isAr
                  ? "احجز من فرد لـ 20 ضيف. المجموعات الكبيرة بتتقعد تلقائياً على ترابيزات متجاورة."
                  : "Book for 1–20 guests. Larger groups are automatically seated at adjoining tables."}
              </p>
            </div>

            <form
              onFocusCapture={turnstile.arm}
              onPointerDownCapture={turnstile.arm}
              onSubmit={(event) => {
                void handleSubmitReservation(event);
              }}
              className="flex flex-col gap-3.5"
            >
              {/* Row 1: Date + Time + Party Size (1-20) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-normal text-muted-foreground">
                    {isAr ? "التاريخ" : "Date"}
                  </span>
                  <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                    <PopoverTrigger
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          aria-label={isAr ? "تاريخ الحجز" : "Reservation date"}
                          className="h-11 w-full justify-between rounded-xl border-input bg-card px-3 text-start text-sm font-bold hover:bg-secondary/60"
                        />
                      }
                    >
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <AppIcon icon={Calendar03Icon} size={15} className="shrink-0 text-primary" />
                        <span className="truncate">
                          {formatReadableBookingDate(resDate, isAr)}
                        </span>
                      </span>
                      <AppIcon icon={ArrowDown01Icon} size={14} className="shrink-0 text-muted-foreground" />
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      sideOffset={8}
                      className="w-auto rounded-2xl border border-border bg-card p-1 shadow-[0_24px_48px_-12px_rgba(18,18,22,0.28)] ring-1 ring-black/8"
                    >
                      <Calendar
                        mode="single"
                        dir={dir}
                        locale={isAr ? arEG : enUS}
                        selected={selectedDateObj}
                        defaultMonth={selectedDateObj}
                        disabled={(date) =>
                          date < (todayHasBookableSlots ? todayDate : tomorrowDate) ||
                          date > maxDate
                        }
                        onSelect={(picked) => {
                          if (!picked) {
                            return;
                          }
                          const minAllowedIso = todayHasBookableSlots
                            ? todayIso
                            : tomorrowIso;
                          const nextIso = toLocalIsoDate(picked);
                          setResDate(
                            nextIso < minAllowedIso ? minAllowedIso : nextIso,
                          );
                          setFormError(null);
                          setErrorSuggestions([]);
                          setCalendarOpen(false);
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-normal text-muted-foreground">
                    {isAr ? "الوقت" : "Time"}
                  </span>
                  <Select
                    value={effectiveTime}
                    onValueChange={(value) => {
                      if (value) {
                        setResTime(value);
                        setFormError(null);
                        setErrorSuggestions([]);
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label={isAr ? "وقت الحجز" : "Reservation time"}
                      className="h-11 w-full rounded-xl border border-input bg-card px-3 text-sm font-bold hover:bg-secondary/60 data-[size=default]:h-11"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <AppIcon icon={Clock01Icon} size={15} className="shrink-0 text-primary" />
                        <SelectValue>
                          <bdi dir="ltr" className="tabular-price">
                            {formatTimeSlotLabel(effectiveTime, isAr)}
                          </bdi>
                        </SelectValue>
                      </span>
                    </SelectTrigger>
                    <SelectContent align="start" className="max-h-64">
                      {availableTimeSlots.length > 0 ? (
                        availableTimeSlots.map((slot) => (
                          <SelectItem key={slot.value} value={slot.value}>
                            <bdi dir="ltr" className="tabular-price">
                              {isAr ? slot.labelAr : slot.value}
                            </bdi>
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="8:00 PM" disabled>
                          {isAr
                            ? "لا توجد مواعيد متبقية اليوم"
                            : "No slots left today"}
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-normal text-muted-foreground">
                    {isAr ? "عدد الأفراد (1 - 20)" : "Party size (1 - 20)"}
                  </span>
                  <Select
                    value={String(resGuests)}
                    onValueChange={(value) => {
                      const parsed = Number(value);
                      if (parsed >= 1 && parsed <= 20) {
                        setResGuests(parsed);
                        setFormError(null);
                        setErrorSuggestions([]);
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label={isAr ? "عدد الأفراد" : "Party size"}
                      className="h-11 w-full rounded-xl border border-input bg-card px-3 text-sm font-bold hover:bg-secondary/60 data-[size=default]:h-11"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <AppIcon icon={UserGroupIcon} size={15} className="shrink-0 text-primary" />
                        <SelectValue>
                          {formatGuestCount(resGuests, isAr)}
                        </SelectValue>
                      </span>
                    </SelectTrigger>
                    <SelectContent align="start" className="max-h-64">
                      {GUEST_COUNTS.map((count) => (
                        <SelectItem key={count} value={String(count)}>
                          {formatGuestCount(count, isAr)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Live Nearest-Time Suggestion Chips whenever selected slot is full */}
              {displayedSuggestions.length > 0 ? (
                <div
                  role="status"
                  className="flex flex-col gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-bold text-primary-ink dark:text-primary">
                    {isAr
                      ? "الميعاد المختار ممتلئ. أقرب مواعيد متاحة لنفس العدد:"
                      : "Selected time is full. Nearest open slots for your party:"}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {displayedSuggestions.map((slot) => (
                      <button
                        key={slot.time}
                        type="button"
                        onClick={() => {
                          setResTime(slot.time);
                          setFormError(null);
                          setErrorSuggestions([]);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-primary/35 bg-card px-3 py-1 text-xs font-bold text-primary-ink transition-colors hover:bg-primary hover:text-primary-foreground"
                      >
                        <AppIcon icon={Clock01Icon} size={12} />
                        <bdi dir="ltr" className="tabular-price">
                          {isAr ? slot.timeAr : slot.time}
                        </bdi>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Row 2: Guest Details */}
              <FieldGroup className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <Field>
                  <FieldLabel
                    htmlFor="res-name"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    {isAr ? "الاسم بالكامل" : "Full name"}
                  </FieldLabel>
                  <Input
                    id="res-name"
                    required
                    autoComplete="name"
                    maxLength={60}
                    value={resName}
                    onChange={(event) => {
                      setResNameDraft(
                        sanitizePersonNameInput(event.target.value, 60),
                      );
                      setFormError(null);
                    }}
                    placeholder={isAr ? "كريم منصور" : "Karim Mansour"}
                    className="h-11 rounded-xl bg-card"
                  />
                </Field>

                <Field>
                  <FieldLabel
                    htmlFor="res-phone"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    {isAr ? "الموبايل" : "Mobile"}
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="res-phone"
                      required
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={18}
                      value={resPhone}
                      onChange={(event) => {
                        setResPhoneDraft(
                          sanitizePhoneInput(event.target.value),
                        );
                        setFormError(null);
                      }}
                      placeholder="010 2345 6789"
                      className="h-11 rounded-xl bg-card ps-8"
                    />
                    <AppIcon
                      icon={Call02Icon}
                      size={14}
                      className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                  </div>
                </Field>

                <Field>
                  <FieldLabel
                    htmlFor="res-email"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    {isAr ? (
                      <>البريد الإلكتروني <span aria-hidden="true">*</span><span className="sr-only">(مطلوب)</span></>
                    ) : (
                      <>Email <span aria-hidden="true">*</span><span className="sr-only">(required)</span></>
                    )}
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="res-email"
                      required
                      aria-required="true"
                      type="email"
                      autoComplete="email"
                      maxLength={120}
                      value={resEmail}
                      onChange={(event) => {
                        setResEmailDraft(event.target.value);
                        setFormError(null);
                      }}
                      placeholder="you@example.com"
                      className="h-11 rounded-xl bg-card ps-8"
                    />
                    <AppIcon
                      icon={Mail01Icon}
                      size={14}
                      className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                  </div>
                </Field>
              </FieldGroup>

              {/* Progressive Disclosure for Optional Preferences (Borderless, Zero Nested Cards) */}
              <div className="pt-0.5">
                <button
                  type="button"
                  aria-expanded={preferencesOpen}
                  onClick={() => setPreferencesOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 py-1 text-start text-sm font-normal text-muted-foreground transition-colors hover:text-foreground"
                >
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <AppIcon
                      icon={SparklesIcon}
                      size={14}
                      className="shrink-0 text-primary"
                    />
                    <span>
                      {isAr
                        ? "تفضيلات الجلوس، المناسبة، أو ملاحظات الحساسية (اختياري)"
                        : "Seating area, occasion, or dietary note (optional)"}
                    </span>
                    {!preferencesOpen &&
                    (resZone !== "any" ||
                      resOccasion !== "none" ||
                      resSpecialRequest.trim().length > 0) ? (
                      <span className="rounded-full bg-primary/12 px-2 py-0.5 text-xs font-bold text-primary-ink">
                        {[
                          resZone !== "any" ? formatZoneLabel(resZone, isAr) : null,
                          resOccasion !== "none"
                            ? formatOccasionLabel(resOccasion, isAr)
                            : null,
                          resSpecialRequest.trim()
                            ? isAr
                              ? "ملاحظة"
                              : "Note"
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    ) : null}
                  </span>
                  <AppIcon
                    icon={ArrowDown01Icon}
                    size={14}
                    className={cn(
                      "shrink-0 text-muted-foreground transition-transform duration-200",
                      preferencesOpen && "rotate-180",
                    )}
                  />
                </button>

                {preferencesOpen ? (
                  <div className="mt-2.5 grid grid-cols-1 gap-3 border-t border-border/60 pt-4 sm:grid-cols-3">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-normal text-muted-foreground">
                        {isAr ? "المنطقة المفضلة" : "Seating area"}
                      </span>
                      <Select
                        value={resZone}
                        onValueChange={(value) => {
                          if (value) {
                            setResZone(value as SeatingPreference);
                            setFormError(null);
                            setErrorSuggestions([]);
                          }
                        }}
                      >
                        <SelectTrigger
                          aria-label={isAr ? "المنطقة المفضلة" : "Seating area"}
                          className="h-10 w-full rounded-xl border border-input bg-card px-3 text-xs font-bold hover:bg-secondary/60"
                        >
                          <SelectValue>
                            {formatZoneLabel(resZone, isAr)}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent align="start">
                          {SEATING_ZONE_OPTIONS.map((zoneOpt) => (
                            <SelectItem key={zoneOpt} value={zoneOpt}>
                              {formatZoneLabel(zoneOpt, isAr)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-normal text-muted-foreground">
                        {isAr ? "المناسبة" : "Occasion"}
                      </span>
                      <Select
                        value={resOccasion}
                        onValueChange={(value) => {
                          if (value) {
                            setResOccasion(value as ReservationOccasion);
                          }
                        }}
                      >
                        <SelectTrigger
                          aria-label={isAr ? "المناسبة" : "Occasion"}
                          className="h-10 w-full rounded-xl border border-input bg-card px-3 text-xs font-bold hover:bg-secondary/60"
                        >
                          <SelectValue>
                            {formatOccasionLabel(resOccasion, isAr)}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent align="start">
                          {OCCASION_OPTIONS.map((occ) => (
                            <SelectItem key={occ} value={occ}>
                              {formatOccasionLabel(occ, isAr)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="res-special-request"
                        className="text-xs font-normal text-muted-foreground"
                      >
                        {isAr ? "ملاحظة أو حساسية" : "Dietary or note"}
                      </label>
                      <Input
                        id="res-special-request"
                        maxLength={200}
                        value={resSpecialRequest}
                        onChange={(event) =>
                          setResSpecialRequest(event.target.value)
                        }
                        placeholder={
                          isAr
                            ? "كرسي أطفال، حساسية مكسرات..."
                            : "High chair, nut allergy..."
                        }
                        className="h-10 rounded-xl bg-card text-xs"
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              {formError ? (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-2 text-xs font-bold text-destructive"
                >
                  <AppIcon icon={Alert02Icon} size={15} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <AppIcon icon={Clock01Icon} size={13} className="shrink-0 text-primary" />
                  <span>
                    {isAr ? (
                      <>
                        مهلة الحجز <bdi dir="ltr">{GRACE_PERIOD_MINUTES}</bdi>{" "}
                        دقيقة بعد الميعاد، وبعدها يُلغى الحجز تلقائياً.
                      </>
                    ) : (
                      `Tables are held for a ${GRACE_PERIOD_MINUTES}-minute grace period past your seating time.`
                    )}
                  </span>
                </span>
                <Button
                  type="submit"
                  size="lg"
                  disabled={submitting || availableTimeSlots.length === 0 || turnstile.isVerifying}
                  className="h-11 min-w-[11.5rem] shrink-0 justify-center rounded-full border-transparent px-7 font-bold active:scale-[0.98]"
                >
                  <span>
                    {turnstile.isVerifying
                      ? (isAr ? "جاري التحقق..." : "Verifying...")
                      : submitting
                        ? (isAr ? "جاري التأكيد..." : "Confirming...")
                        : (isAr ? "تأكيد الحجز" : "Confirm Table")}
                  </span>
                  <AppIcon icon={ArrowRight02Icon} data-icon="inline-end" mirrorInRtl />
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {isAr
                  ? "مش هتقدر تيجي؟ من فضلك الغي. لو فوّت حجزين خلال 90 يوم، الحجز أونلاين بيتوقف 30 يوم."
                  : "Can't make it? Please cancel. Missing two bookings within 90 days pauses online booking for 30 days."}
              </p>
              {turnstile.widget}
            </form>
        </div>
      </div>
    </section>
  );
}
