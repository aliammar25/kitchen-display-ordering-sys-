/** Form controls for modifying date, time slot, party size, zone, or notes on a booking. */
import { useState } from "react";
import { arEG, enUS } from "react-day-picker/locale";
import {
  AppIcon,
  ArrowDown01Icon,
  Calendar03Icon,
  Clock01Icon,
  UserGroupIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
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
import type { ReservationOccasion, SeatingPreference } from "@/domain/contracts";
import { formatGuestCount } from "@/domain/formatters";
import {
  cairoLocalDateTimeToUtcMs,
  formatOccasionLabel,
  formatZoneLabel,
  OPERATING_TIME_SLOTS,
  SELF_SERVICE_EDIT_CUTOFF_MS,
} from "@/domain/reservation-engine";
import {
  getCairoDateOffset,
  toLocalIsoDate,
} from "@/features/reservations/reservation-date";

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

function parseIsoDateToLocal(iso: string): Date {
  const parts = iso.split("-").map((part) => Number.parseInt(part, 10));
  const d = new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatReadableDate(iso: string, isAr: boolean): string {
  try {
    return new Intl.DateTimeFormat(isAr ? "ar-EG-u-nu-latn" : "en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(parseIsoDateToLocal(iso));
  } catch {
    return iso;
  }
}

function formatSlotTime(slot: string, isAr: boolean): string {
  return isAr
    ? (OPERATING_TIME_SLOTS.find((e) => e.value === slot)?.labelAr ?? slot)
    : slot;
}

export function ReservationEditFields({
  editDate,
  editTime,
  editGuests,
  editZone,
  editOccasion,
  editNote,
  calendarOpen,
  isAr,
  dir,
  onCalendarOpenChange,
  onDateChange,
  onTimeChange,
  onGuestsChange,
  onZoneChange,
  onOccasionChange,
  onNoteChange,
}: {
  readonly editDate: string;
  readonly editTime: string;
  readonly editGuests: number;
  readonly editZone: SeatingPreference;
  readonly editOccasion: ReservationOccasion;
  readonly editNote: string;
  readonly calendarOpen: boolean;
  readonly isAr: boolean;
  readonly dir: "ltr" | "rtl";
  readonly onCalendarOpenChange: (open: boolean) => void;
  readonly onDateChange: (iso: string) => void;
  readonly onTimeChange: (time: string) => void;
  readonly onGuestsChange: (guests: number) => void;
  readonly onZoneChange: (zone: SeatingPreference) => void;
  readonly onOccasionChange: (occasion: ReservationOccasion) => void;
  readonly onNoteChange: (note: string) => void;
}) {
  const [timeSelectOpen, setTimeSelectOpen] = useState(false);
  const [timeOptionsAsOf, setTimeOptionsAsOf] = useState(() => Date.now());
  const todayDate = getCairoDateOffset(0);
  const maxDate = getCairoDateOffset(30);
  const selectedDateObj = parseIsoDateToLocal(editDate);

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-normal text-muted-foreground">
            {isAr ? "التاريخ" : "Date"}
          </span>
          <Popover open={calendarOpen} onOpenChange={onCalendarOpenChange}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-full justify-between rounded-2xl bg-surface-tint px-3 text-xs font-bold"
                />
              }
            >
              <span className="inline-flex items-center gap-2">
                <AppIcon icon={Calendar03Icon} size={14} className="text-primary" />
                <span>{formatReadableDate(editDate, isAr)}</span>
              </span>
              <AppIcon
                icon={ArrowDown01Icon}
                size={13}
                className="text-muted-foreground"
              />
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-1">
              <Calendar
                mode="single"
                dir={dir}
                locale={isAr ? arEG : enUS}
                selected={selectedDateObj}
                defaultMonth={selectedDateObj}
                disabled={(date) => date < todayDate || date > maxDate}
                onSelect={(picked) => {
                  if (!picked) {
                    return;
                  }
                  onDateChange(toLocalIsoDate(picked));
                  onCalendarOpenChange(false);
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
            open={timeSelectOpen}
            onOpenChange={(open) => {
              setTimeSelectOpen(open);
              if (open) {
                setTimeOptionsAsOf(Date.now());
              }
            }}
            value={editTime}
            onValueChange={(value) => {
              if (value) {
                onTimeChange(value);
              }
            }}
          >
            <SelectTrigger className="h-10 w-full rounded-2xl bg-surface-tint px-3 text-xs font-bold">
              <span className="inline-flex items-center gap-2">
                <AppIcon icon={Clock01Icon} size={14} className="text-primary" />
                <SelectValue>
                  <bdi dir="ltr" className="tabular-price">
                    {formatSlotTime(editTime, isAr)}
                  </bdi>
                </SelectValue>
              </span>
            </SelectTrigger>
            <SelectContent align="start" className="max-h-64">
              {OPERATING_TIME_SLOTS.filter((slot) => {
                if (editDate !== toLocalIsoDate(todayDate)) {
                  return true;
                }
                const slotMs = cairoLocalDateTimeToUtcMs(editDate, slot.minutes);
                return (
                  slotMs !== null &&
                  slotMs >= timeOptionsAsOf + SELF_SERVICE_EDIT_CUTOFF_MS
                );
              }).map((slot) => (
                <SelectItem key={slot.value} value={slot.value}>
                  <bdi dir="ltr" className="tabular-price">
                    {isAr ? slot.labelAr : slot.value}
                  </bdi>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-normal text-muted-foreground">
            {isAr ? "عدد الأفراد (1 - 20)" : "Party size (1 - 20)"}
          </span>
          <Select
            value={String(editGuests)}
            onValueChange={(value) => {
              const parsed = Number(value);
              if (parsed >= 1 && parsed <= 20) {
                onGuestsChange(parsed);
              }
            }}
          >
            <SelectTrigger className="h-10 w-full rounded-2xl bg-surface-tint px-3 text-xs font-bold">
              <span className="inline-flex items-center gap-2">
                <AppIcon icon={UserGroupIcon} size={14} className="text-primary" />
                <SelectValue>{formatGuestCount(editGuests, isAr)}</SelectValue>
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

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-normal text-muted-foreground">
            {isAr ? "المنطقة المفضلة" : "Seating area"}
          </span>
          <Select
            value={editZone}
            onValueChange={(value) => {
              if (value) {
                onZoneChange(value as SeatingPreference);
              }
            }}
          >
            <SelectTrigger className="h-10 w-full rounded-2xl bg-surface-tint px-3 text-xs font-bold">
              <SelectValue>{formatZoneLabel(editZone, isAr)}</SelectValue>
            </SelectTrigger>
            <SelectContent align="start">
              {SEATING_ZONE_OPTIONS.map((z) => (
                <SelectItem key={z} value={z}>
                  {formatZoneLabel(z, isAr)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-normal text-muted-foreground">
            {isAr ? "المناسبة" : "Occasion"}
          </span>
          <Select
            value={editOccasion}
            onValueChange={(value) => {
              if (value) {
                onOccasionChange(value as ReservationOccasion);
              }
            }}
          >
            <SelectTrigger className="h-10 w-full rounded-2xl bg-surface-tint px-3 text-xs font-bold">
              <SelectValue>{formatOccasionLabel(editOccasion, isAr)}</SelectValue>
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
            htmlFor="manage-special-request"
            className="text-xs font-normal text-muted-foreground"
          >
            {isAr ? "ملاحظة أو حساسية" : "Special request"}
          </label>
          <Input
            id="manage-special-request"
            maxLength={200}
            value={editNote}
            onChange={(event) => onNoteChange(event.target.value)}
            placeholder={
              isAr ? "كرسي أطفال، حساسية..." : "High chair, allergy note..."
            }
            className="h-10 rounded-2xl bg-surface-tint text-xs"
          />
        </div>
      </div>
    </>
  );
}
