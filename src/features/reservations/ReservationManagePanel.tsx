/** Self-service reservation viewer and editor accessed via tokenized email links. */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Alert02Icon,
  AppIcon,
  CheckmarkCircle02Icon,
  Delete02Icon,
} from "@/components/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type {
  ManageReservationDoc,
  UpdateReservationByTokenResult,
} from "@/data/api";
import type {
  ReservationOccasion,
  SeatingPreference,
  SlotSuggestionItem,
} from "@/domain/contracts";
import { formatAssignedTablesLabel } from "@/domain/reservation-engine";
import { ReservationCancelDialog } from "@/features/reservations/ReservationCancelDialog";
import { ReservationEditFields } from "@/features/reservations/ReservationEditFields";
import { cn } from "@/lib/utils";

export function ReservationManagePanel({
  reservation,
  isAr,
  dir,
  onUpdate,
  onCancel,
}: {
  readonly reservation: ManageReservationDoc;
  readonly isAr: boolean;
  readonly dir: "ltr" | "rtl";
  readonly onUpdate: (patch: {
    readonly date: string;
    readonly time: string;
    readonly guests: number;
    readonly seatingZone: SeatingPreference;
    readonly occasion: ReservationOccasion;
    readonly specialRequest: string;
  }) => Promise<UpdateReservationByTokenResult>;
  readonly onCancel: () => Promise<
    | { readonly ok: true; readonly code: string }
    | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
  >;
}) {
  const [editDateDraft, setEditDateDraft] = useState<string | null>(null);
  const [editTimeDraft, setEditTimeDraft] = useState<string | null>(null);
  const [editGuestsDraft, setEditGuestsDraft] = useState<number | null>(null);
  const [editZoneDraft, setEditZoneDraft] = useState<SeatingPreference | null>(
    null,
  );
  const [editOccasionDraft, setEditOccasionDraft] =
    useState<ReservationOccasion | null>(null);
  const [editNoteDraft, setEditNoteDraft] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<
    ReadonlyArray<SlotSuggestionItem>
  >([]);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const editDate = editDateDraft ?? reservation.date;
  const editTime = editTimeDraft ?? reservation.time;
  const editGuests = editGuestsDraft ?? reservation.guests;
  const editZone = editZoneDraft ?? reservation.seatingZone;
  const editOccasion = editOccasionDraft ?? reservation.occasion;
  const editNote = editNoteDraft ?? reservation.specialRequest;

  const hasChanges =
    editDate !== reservation.date ||
    editTime !== reservation.time ||
    editGuests !== reservation.guests ||
    editZone !== reservation.seatingZone ||
    editOccasion !== reservation.occasion ||
    editNote.trim() !== reservation.specialRequest.trim();

  const clearSlotErrors = () => {
    setEditError(null);
    setSavedNotice(null);
    setSuggestions([]);
  };

  const handleSaveEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reservation.canEdit || saving || !hasChanges) {
      return;
    }
    clearSlotErrors();
    setSaving(true);
    try {
      const res = await onUpdate({
        date: editDate,
        time: editTime,
        guests: editGuests,
        seatingZone: editZone,
        occasion: editOccasion,
        specialRequest: editNote.trim(),
      });
      if (!res.ok) {
        setEditError(isAr ? res.errorAr : res.errorEn);
        if (res.suggestions && res.suggestions.length > 0) {
          setSuggestions(res.suggestions);
        }
        return;
      }
      setEditDateDraft(null);
      setEditTimeDraft(null);
      setEditGuestsDraft(null);
      setEditZoneDraft(null);
      setEditOccasionDraft(null);
      setEditNoteDraft(null);
      const tableSummary = formatAssignedTablesLabel(
        res.assignedTableNumbers,
        isAr,
      );
      setSavedNotice(
        isAr
          ? `تم حفظ التعديل وتحديث الترابيزة: ${tableSummary} · ${res.date} · ${res.time}`
          : `Saved & table updated: ${tableSummary} · ${res.date} at ${res.time}`,
      );
      toast.add({
        type: "success",
        title: isAr
          ? `تم تحديث الحجز \u2066#${reservation.code}\u2069`
          : `Updated booking #${reservation.code}`,
        description: tableSummary,
      });
    } catch {
      setEditError(
        isAr
          ? "تعذر حفظ التعديل حاليا. تأكد من الاتصال وحاول مرة تانية."
          : "Could not save your changes right now. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (cancelling) {
      return;
    }
    setCancelling(true);
    try {
      const res = await onCancel();
      setCancelDialogOpen(false);
      if (res.ok) {
        toast.add({
          type: "info",
          title: isAr
            ? `تم إلغاء الحجز \u2066#${reservation.code}\u2069`
            : `Cancelled booking #${reservation.code}`,
          description: isAr
            ? "تم تحرير الترابيزات المحجوزة فورا."
            : "Your assigned table(s) have been released.",
        });
      } else {
        toast.add({
          type: "error",
          title: isAr ? res.errorAr : res.errorEn,
        });
      }
    } catch {
      setCancelDialogOpen(false);
      toast.add({
        type: "error",
        title: isAr
          ? "تعذر إلغاء الحجز حاليا. حاول مرة تانية."
          : "Could not cancel right now. Please try again.",
      });
    } finally {
      setCancelling(false);
    }
  };

  return (
    <>
      <section
        data-no-print="true"
        className="flex flex-col gap-5 rounded-[24px] bg-card p-6 shadow-card lg:col-span-6 print:hidden"
      >
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {isAr ? "إدارة وتعديل الحجز" : "Manage Your Booking"}
          </h1>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {isAr
              ? "تقدر تغير الميعاد أو عدد الأفراد أو المنطقة حتى ساعتين قبل وقت الجلوس مع إعادة تخصيص فوري للترابيزات."
              : "Reschedule date, time, party size, or seating zone up to 2 hours before seating with instant table reallocation."}
          </p>
        </div>

        {reservation.status !== "confirmed" ||
        (!reservation.canEdit && !reservation.canCancel) ? (
          <div className="rounded-2xl bg-surface-tint p-5 text-xs leading-relaxed text-muted-foreground">
            <div className="mb-1.5 flex items-center gap-2 font-bold text-foreground">
              <AppIcon
                icon={CheckmarkCircle02Icon}
                size={15}
                className="text-primary"
              />
              <span>
                {reservation.status === "seated"
                  ? isAr
                    ? "تم تسجيل وصولك وتسكين الترابيزة."
                    : "Your party has been checked in and seated."
                  : reservation.status === "completed"
                    ? isAr
                      ? "تمت الزيارة بنجاح. نورت كريف المعادي!"
                      : "This visit has been completed. Thank you for dining at Krave Maadi."
                    : reservation.status === "cancelled"
                      ? isAr
                        ? "تم إلغاء هذا الحجز وتحرير الترابيزات."
                        : "This reservation was cancelled and its tables were released."
                      : isAr
                        ? "انتهت مهلة الـ 20 دقيقة وتم تحرير الترابيزة تلقائيا."
                        : "The 20-minute hold window expired and the table was released."}
              </span>
            </div>
            <Link
              to="/"
              hash="reserve"
              className={cn(
                buttonVariants({ variant: "secondary", size: "sm" }),
                "mt-3 rounded-full",
              )}
            >
              {isAr ? "اعمل حجز جديد" : "Book a New Table"}
            </Link>
          </div>
        ) : (
          <>
            {!reservation.canEdit ? (
              <div className="rounded-2xl bg-primary/10 p-4 text-xs leading-relaxed text-primary-ink dark:text-primary">
                {reservation.canCancel
                  ? isAr
                    ? "التعديل أونلاين بيقفل قبل ميعاد الجلوس بساعتين لضمان تجهيز الترابيزة. لو خططك اتغيرت تقدر تلغي الحجز من تحت أو تكلم فرع المعادي."
                    : "Online edits close 2 hours before seating so our team can prepare your table. If your plans changed, you can cancel below or contact Maadi desk."
                  : isAr
                    ? "انتهت فترة التعديل والإلغاء الأونلاين لهذا الحجز. تواصل مع فرع المعادي لأي مساعدة."
                    : "Online edits and cancellation have closed for this booking. Please contact the Maadi desk if you need help."}
              </div>
            ) : (
              <form
                onSubmit={(event) => {
                  void handleSaveEdit(event);
                }}
                className="flex flex-col gap-4"
              >
                <ReservationEditFields
                  editDate={editDate}
                  editTime={editTime}
                  editGuests={editGuests}
                  editZone={editZone}
                  editOccasion={editOccasion}
                  editNote={editNote}
                  calendarOpen={calendarOpen}
                  isAr={isAr}
                  dir={dir}
                  onCalendarOpenChange={setCalendarOpen}
                  onDateChange={(iso) => {
                    setEditDateDraft(iso);
                    clearSlotErrors();
                  }}
                  onTimeChange={(time) => {
                    setEditTimeDraft(time);
                    clearSlotErrors();
                  }}
                  onGuestsChange={(guests) => {
                    setEditGuestsDraft(guests);
                    clearSlotErrors();
                  }}
                  onZoneChange={(zone) => {
                    setEditZoneDraft(zone);
                    clearSlotErrors();
                  }}
                  onOccasionChange={(occ) => {
                    setEditOccasionDraft(occ);
                    setSavedNotice(null);
                  }}
                  onNoteChange={(note) => {
                    setEditNoteDraft(note);
                    setSavedNotice(null);
                  }}
                />

                {suggestions.length > 0 ? (
                  <div className="flex flex-col gap-2 rounded-2xl bg-primary/10 p-3.5 text-xs">
                    <span className="font-bold text-primary-ink dark:text-primary">
                      {isAr ? "أقرب مواعيد متاحة:" : "Nearest open times:"}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestions.map((slot) => (
                        <button
                          key={slot.time}
                          type="button"
                          onClick={() => {
                            setEditTimeDraft(slot.time);
                            clearSlotErrors();
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-card px-3 py-1 text-xs font-bold text-primary-ink shadow-2xs transition-colors hover:bg-primary hover:text-primary-foreground"
                        >
                          <bdi dir="ltr" className="tabular-price">
                            {isAr ? slot.timeAr : slot.time}
                          </bdi>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {savedNotice ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-2xl bg-status-ready-bg px-3.5 py-2.5 text-xs font-bold text-status-ready dark:text-status-ready"
                  >
                    <AppIcon
                      icon={CheckmarkCircle02Icon}
                      size={15}
                      className="shrink-0 text-status-ready dark:text-status-ready"
                    />
                    <span>{savedNotice}</span>
                  </div>
                ) : null}

                {editError ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-2xl bg-destructive/10 px-3.5 py-2 text-xs font-bold text-destructive"
                  >
                    <AppIcon
                      icon={Alert02Icon}
                      size={15}
                      className="shrink-0"
                    />
                    <span>{editError}</span>
                  </div>
                ) : null}

                <Button
                  type="submit"
                  size="lg"
                  disabled={saving || !hasChanges}
                  className="h-11 w-full rounded-full font-bold"
                >
                  {saving
                    ? isAr
                      ? "جاري حفظ التعديل..."
                      : "Saving Changes..."
                    : !hasChanges
                      ? isAr
                        ? "عدّل أي خانة فوق للحفظ"
                        : "Adjust any field above to save"
                      : isAr
                        ? "حفظ التعديلات وإعادة تخصيص الترابيزة"
                        : "Save Changes & Update Table"}
                </Button>
              </form>
            )}

            {reservation.canCancel ? (
              <div className="pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setCancelDialogOpen(true)}
                  className="h-10 w-full rounded-full bg-destructive/10 text-xs font-bold text-destructive hover:bg-destructive/15 hover:text-destructive"
                >
                  <AppIcon
                    icon={Delete02Icon}
                    size={14}
                    data-icon="inline-start"
                  />
                  <span>
                    {isAr
                      ? "إلغاء الحجز وتحرير الترابيزة"
                      : "Cancel Reservation"}
                  </span>
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>

      <ReservationCancelDialog
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
        code={reservation.code}
        cancelling={cancelling}
        isAr={isAr}
        onConfirm={() => {
          void handleConfirmCancel();
        }}
      />
    </>
  );
}
