/** Seated-table notices driven by the server visit clock: - "We've all left" by a tablemate (unchanged behaviour); - no-order reminders at +20/+25 min and the after-meal reminder 10 min before release, dismissible per device with OK; - a quiet later-booking line for the whole visit, becoming a firm banner from the booking finish-by; - a soft note while the table is still being cleared after a prior visit. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useNowTick } from "@/components/shared/use-now-tick";
import { formatUtcMsToCairoTimeLabel } from "@/domain/reservation-time";
import {
  getVisitReminderKind,
  visitReminderKey,
  type VisitReminderKind,
} from "@/features/table/visit-reminders";
import type { ExtendTableVisitUiResult } from "@/app/store/types";

type ExtendReason = Exclude<ExtendTableVisitUiResult, { readonly ok: true }>["reason"];

function extendRefusalCopy(reason: ExtendReason, isAr: boolean): string {
  switch (reason) {
    case "extension_used":
      return isAr ? "الوقت الإضافي اتستخدم خلاص (مرتين)." : "Both extra 15-minute extensions were already used.";
    case "past_finish_by":
      return isAr
        ? "الترابيزة دي محجوزة بعد شوية، ومش هنقدر نمدد الوقت."
        : "This table is booked soon, so we cannot extend the visit.";
    case "order_open":
      return isAr ? "لسه فيه طلب بيتحضر." : "An order is still being prepared.";
    case "not_after_meal":
      return isAr ? "الإضافة متاحة بعد تقديم الأكل بس." : "Extra time is available after food is served.";
    case "not_seated":
      return isAr ? "الضيوف القاعدين بس يقدروا يمددوا الوقت." : "Only seated guests can extend the visit.";
    case "session_closed":
      return isAr ? "الجلسة دي خلصت." : "This visit has ended.";
  }
}

export function StillAtTableBanner(props: {
  readonly tableNumber: string;
  /** When the table frees itself; null while food is cooking. */
  readonly releaseAtMs: number | null | undefined;
  readonly releaseMode?: "no_order" | "after_meal" | null;
  readonly extensionAvailable?: boolean;
  readonly finishByMs?: number | null;
  readonly bookingStartMs?: number | null;
  readonly clearingUntilMs?: number;
  readonly isAr: boolean;
  /** A tablemate said "We've all left": shown at once, whatever the visit clock says. */
  readonly leavingRequest?: { readonly releaseAtMs: number; readonly byName: string; readonly byYou?: boolean } | null;
  /** Legacy quiet booking label (local mode); superseded by bookingStartMs/finishByMs. */
  readonly upcomingBookingLabel?: string | null;
  readonly onStillHere: () => Promise<boolean>;
  readonly onLeft: () => Promise<boolean>;
  readonly onExtend?: () => Promise<ExtendTableVisitUiResult>;
}) {
  const nowMs = useNowTick(30_000);
  const [busy, setBusy] = useState(false);
  const [dismissedKey, setDismissedKey] = useState<string | null>(() => readDismissedReminder());
  const { isAr } = props;
  const leavingRequest = props.leavingRequest?.byYou ? null : props.leavingRequest;

  const reminderKind: VisitReminderKind = leavingRequest
    ? "none"
    : getVisitReminderKind({
        nowMs,
        releaseAtMs: props.releaseAtMs,
        releaseMode: props.releaseMode,
      });
  const reminderKey =
    reminderKind !== "none" && props.releaseAtMs != null
      ? visitReminderKey(reminderKind, props.releaseAtMs)
      : null;
  const showReminder = reminderKind !== "none" && reminderKey !== null && dismissedKey !== reminderKey;
  const releaseDue = props.releaseAtMs != null && nowMs >= props.releaseAtMs;
  const canExtend =
    reminderKind === "after_meal" && Boolean(props.extensionAvailable && props.onExtend) && !releaseDue;

  const bookingStartMs = props.bookingStartMs ?? null;
  const finishByMs = props.finishByMs ?? null;
  const pastFinishBy = bookingStartMs !== null && finishByMs !== null && nowMs >= finishByMs;
  const showClearing = props.clearingUntilMs !== undefined && props.clearingUntilMs > nowMs;

  const handleExtend = () => {
    if (!props.onExtend) {
      return;
    }
    setBusy(true);
    void props
      .onExtend()
      .then((res) => {
        if (!res.ok) {
          toast.add({
            type: "error",
            title: isAr ? "معذرش نمدد الوقت" : "Couldn't extend the visit",
            description: extendRefusalCopy(res.reason, isAr),
          });
        }
      })
      .finally(() => setBusy(false));
  };
  const extendButton = canExtend ? (
    <Button type="button" size="sm" className="rounded-full font-bold" disabled={busy} onClick={handleExtend}>
      <bdi dir="ltr">{isAr ? "+15 دقيقة" : "+15 min"}</bdi>
    </Button>
  ) : null;

  return (
    <div className="flex flex-col gap-3">
      {showClearing ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isAr ? (
            <>الترابيزة دي بتتنضف — ادوها كام دقيقة. تقدروا تبدأوا الطلب على طول.</>
          ) : (
            <>This table is being cleared — please allow a few minutes. You can start ordering.</>
          )}
        </p>
      ) : null}

      {bookingStartMs !== null && pastFinishBy ? (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/40 bg-destructive/8 p-4 text-sm font-bold text-foreground"
        >
          {isAr ? (
            <>
              الترابيزة دي محجوزة الساعة{" "}
              <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(bookingStartMs, false)}</bdi>. من فضلك خلصوا
              دلوقتي — الفريق يقدر ينقلكم لترابيزة تانية لو حابين تقعدوا.
            </>
          ) : (
            <>
              This table is booked at{" "}
              <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(bookingStartMs, false)}</bdi>. Please finish
              now — our team can move you to another table if you&apos;d like to stay.
            </>
          )}
        </div>
      ) : null}

      {leavingRequest ? (
        <LeavingBanner
          isAr={isAr}
          byName={leavingRequest.byName}
          releaseAtMs={leavingRequest.releaseAtMs}
          nowMs={nowMs}
          busy={busy}
          setBusy={setBusy}
          onStillHere={props.onStillHere}
          onLeft={props.onLeft}
        />
      ) : showReminder && props.releaseAtMs != null ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/8 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm leading-relaxed text-foreground">
            <ReminderCopy
              kind={reminderKind}
              releaseAtMs={props.releaseAtMs}
              releaseDue={releaseDue}
              isAr={isAr}
            />
          </p>
          <div className="flex shrink-0 gap-2">
            {extendButton}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full font-bold"
              onClick={() => {
                setDismissedKey(reminderKey);
                saveDismissedReminder(reminderKey);
              }}
            >
              {isAr ? "تمام" : "OK"}
            </Button>
          </div>
        </div>
      ) : extendButton ? (
        <div className="flex justify-end">{extendButton}</div>
      ) : null}

      {bookingStartMs !== null && !pastFinishBy ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isAr ? (
            <>
              محجوزة من الساعة{" "}
              <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(bookingStartMs, false)}</bdi>
              {finishByMs !== null ? (
                <>
                  {" "}— من فضلك خلصوا على{" "}
                  <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(finishByMs, false)}</bdi>
                </>
              ) : null}
              .
            </>
          ) : (
            <>
              Booked from{" "}
              <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(bookingStartMs, false)}</bdi>
              {finishByMs !== null ? (
                <>
                  {" "}— please finish by{" "}
                  <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(finishByMs, false)}</bdi>
                </>
              ) : null}
              .
            </>
          )}
        </p>
      ) : bookingStartMs === null && props.upcomingBookingLabel ? (
        <UpcomingBookingNote label={props.upcomingBookingLabel} isAr={isAr} />
      ) : null}
    </div>
  );
}

function ReminderCopy(props: {
  readonly kind: Exclude<VisitReminderKind, "none">;
  readonly releaseAtMs: number;
  readonly releaseDue: boolean;
  readonly isAr: boolean;
}) {
  if (props.releaseDue) {
    return props.isAr ? <>الترابيزة دي بتتفتح لضيوف تانيين دلوقتي.</> : <>This table is being freed now.</>;
  }
  const timeLabel = formatUtcMsToCairoTimeLabel(props.releaseAtMs, false);
  if (props.kind === "no_order_first") {
    return props.isAr ? (
      <>
        من فضلك ابعت طلبك وادفعه عشان تحافظ على الترابيزة. الترابيزة هتتفتح لضيوف تانيين الساعة{" "}
        <bdi dir="ltr">{timeLabel}</bdi>.
      </>
    ) : (
      <>
        Please send and pay for your order to keep this table. It will be freed at{" "}
        <bdi dir="ltr">{timeLabel}</bdi>.
      </>
    );
  }
  if (props.kind === "no_order_last") {
    return props.isAr ? (
      <>
        آخر تنبيه — الترابيزة هتتفتح لضيوف تانيين الساعة <bdi dir="ltr">{timeLabel}</bdi>.
      </>
    ) : (
      <>
        Last reminder — this table will be freed at <bdi dir="ltr">{timeLabel}</bdi>.
      </>
    );
  }
  return props.isAr ? (
    <>
      نتمنى إن الوجبة عجبتكم. الترابيزة هتتفتح لضيوف تانيين الساعة <bdi dir="ltr">{timeLabel}</bdi>.
    </>
  ) : (
    <>
      We hope you enjoyed your meal. This table will be freed at <bdi dir="ltr">{timeLabel}</bdi>.
    </>
  );
}

function LeavingBanner(props: {
  readonly isAr: boolean;
  readonly byName: string;
  readonly releaseAtMs: number;
  readonly nowMs: number;
  readonly busy: boolean;
  readonly setBusy: (busy: boolean) => void;
  readonly onStillHere: () => Promise<boolean>;
  readonly onLeft: () => Promise<boolean>;
}) {
  const { isAr } = props;
  const timeLabel = formatUtcMsToCairoTimeLabel(props.releaseAtMs, false);
  const releaseDue = props.nowMs >= props.releaseAtMs;
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/8 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-col gap-1">
        <p className="text-sm font-bold text-foreground">
          {isAr ? "لسه قاعدين على الترابيزة؟" : "Still at the table?"}
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isAr ? (
            <>
              <bdi>{props.byName}</bdi> قال إن الكل مشي. لو حد لسه قاعد، دوس &quot;لسه هنا&quot;، وإلا الترابيزة هتتقفل {releaseDue ? "خلال لحظات" : <>الساعة <bdi dir="ltr">{timeLabel}</bdi></>}.
            </>
          ) : (
            <>
              <bdi>{props.byName}</bdi> said everyone has left. If you&apos;re still here, tap &quot;We&apos;re still here&quot;; otherwise the table closes {releaseDue ? "any moment now" : <>at <bdi dir="ltr">{timeLabel}</bdi></>}.
            </>
          )}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button
          type="button"
          size="sm"
          className="rounded-full font-bold"
          disabled={props.busy}
          onClick={() => {
            props.setBusy(true);
            void props
              .onStillHere()
              .then((ok) => {
                if (!ok) {
                  toast.add({
                    type: "error",
                    title: isAr ? "تعذر تأكيد وجودك" : "Couldn't confirm you're here",
                    description: isAr ? "حاول مرة تانية." : "Please try again.",
                  });
                }
              })
              .finally(() => props.setBusy(false));
          }}
        >
          {isAr ? "لسه هنا" : "We're still here"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-full font-bold"
          disabled={props.busy}
          onClick={() => {
            props.setBusy(true);
            void props.onLeft().finally(() => props.setBusy(false));
          }}
        >
          {isAr ? "مشيت أنا كمان" : "I've left too"}
        </Button>
      </div>
    </div>
  );
}

/** A calm heads-up, not a countdown: another party has this table booked soon. */
function UpcomingBookingNote(props: { readonly label: string; readonly isAr: boolean }) {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {props.isAr ? (
        <>الترابيزة دي محجوزة لضيوف تانيين من الساعة <bdi dir="ltr">{props.label}</bdi>. لو محتاجين وقت أكتر، كلموا الطاقم.</>
      ) : (
        <>This table is booked by another party from <bdi dir="ltr">{props.label}</bdi>. Need more time? Ask our team.</>
      )}
    </p>
  );
}

const DISMISSED_REMINDER_KEY = "krave-visit-reminder-dismissed";

function readDismissedReminder(): string | null {
  try {
    return window.sessionStorage.getItem(DISMISSED_REMINDER_KEY);
  } catch {
    return null;
  }
}

function saveDismissedReminder(key: string | null): void {
  try {
    if (key) {
      window.sessionStorage.setItem(DISMISSED_REMINDER_KEY, key);
    }
  } catch {
  }
}
