/** "Different contact details" badge opening the bookings behind the flag. */
import { useQuery } from "convex/react";
import { useState } from "react";
import { useKraveStore } from "@/app/store/store-context";
import { AppIcon, Alert02Icon } from "@/components/icons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { convexReservationMismatchRefs } from "@/data/api/convex/reservation-refs";
import type {
  IdentityMismatchBookingDoc,
  IdentityMismatchOtherDoc,
} from "@/data/api/types";
import { useBackendMode } from "@/data/api";
import { normalizeEgyptianMobile } from "@/domain/phone";
import type { ReservationStatus } from "@/domain/reservation-time";
import { cn } from "@/lib/utils";

const MISMATCH_TOOLTIP_EN =
  "This phone or email was used on another booking with different details. Please check who is arriving.";
const MISMATCH_TOOLTIP_AR =
  "رقم الموبايل أو الإيميل ده اتستخدم في حجز تاني ببيانات مختلفة. من فضلك اتأكد مين اللي جاي.";

const STATUS_LABELS: Readonly<Record<ReservationStatus, readonly [string, string]>> = {
  confirmed: ["Confirmed", "مؤكد"],
  seated: ["Seated", "تم التسكين"],
  completed: ["Completed", "مكتمل"],
  cancelled: ["Cancelled", "ملغي"],
  no_show: ["No-Show", "لم يحضر"],
};

function phoneKey(phone: string): string {
  return normalizeEgyptianMobile(phone) ?? phone.trim();
}

function fieldDiffers(
  field: "name" | "phone" | "email",
  other: IdentityMismatchBookingDoc,
  booking: IdentityMismatchBookingDoc,
): boolean {
  if (field === "phone") {
    return phoneKey(other.phone) !== phoneKey(booking.phone);
  }
  if (field === "email") {
    return (other.email ?? "").trim().toLowerCase() !== (booking.email ?? "").trim().toLowerCase();
  }
  return other.name.trim().toLowerCase() !== booking.name.trim().toLowerCase();
}

function bookedOnLabel(createdAtMs: number, isAr: boolean): string {
  return new Date(createdAtMs).toLocaleDateString(isAr ? "ar-EG-u-nu-latn" : "en-GB", {
    timeZone: "Africa/Cairo",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function BookingFields(props: {
  readonly booking: IdentityMismatchBookingDoc;
  readonly compareTo?: IdentityMismatchBookingDoc;
  readonly isAr: boolean;
}) {
  const { booking, compareTo, isAr } = props;
  const rows: ReadonlyArray<{
    readonly label: string;
    readonly value: string;
    readonly differs: boolean;
    readonly ltr?: boolean;
  }> = [
    {
      label: isAr ? "الاسم" : "Name",
      value: booking.name,
      differs: compareTo ? fieldDiffers("name", booking, compareTo) : false,
    },
    {
      label: isAr ? "الموبايل" : "Phone",
      value: booking.phone,
      differs: compareTo ? fieldDiffers("phone", booking, compareTo) : false,
      ltr: true,
    },
    {
      label: isAr ? "الإيميل" : "Email",
      value: booking.email ?? "—",
      differs: compareTo ? fieldDiffers("email", booking, compareTo) : false,
      ltr: true,
    },
  ];
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((row) => (
        <p key={row.label} className="flex items-baseline justify-between gap-3 text-xs">
          <span className="shrink-0 text-muted-foreground">{row.label}</span>
          <span
            className={cn(
              "min-w-0 text-end font-bold text-foreground [overflow-wrap:anywhere]",
              row.differs && "rounded-md bg-destructive/12 px-1.5 py-0.5 text-destructive",
            )}
          >
            {row.ltr ? <bdi dir="ltr">{row.value}</bdi> : <bdi>{row.value}</bdi>}
          </span>
        </p>
      ))}
    </div>
  );
}

function OtherBookingCard(props: {
  readonly other: IdentityMismatchOtherDoc;
  readonly booking: IdentityMismatchBookingDoc;
  readonly isAr: boolean;
}) {
  const { other, isAr } = props;
  const chipLabels: Record<IdentityMismatchOtherDoc["matchedBy"][number], string> = {
    phone: isAr ? "نفس الموبايل" : "Same phone",
    email: isAr ? "نفس الإيميل" : "Same email",
    account: isAr ? "نفس الحساب" : "Same account",
  };
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-secondary/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-foreground tabular-price">
          <bdi dir="ltr">#{other.code}</bdi> · <bdi dir="ltr">{other.date}</bdi>{" "}
          <bdi dir="ltr">{other.time}</bdi>
        </p>
        <span className="rounded-full bg-card px-2 py-0.5 text-xs font-bold text-muted-foreground">
          {STATUS_LABELS[other.status][isAr ? 1 : 0]}
        </span>
      </div>
      <BookingFields booking={other} compareTo={props.booking} isAr={isAr} />
      <p className="text-xs text-muted-foreground">
        {isAr ? (
          <>اتحجز يوم <bdi dir="ltr">{bookedOnLabel(other.createdAtMs, isAr)}</bdi></>
        ) : (
          <>Booked on <bdi dir="ltr">{bookedOnLabel(other.createdAtMs, isAr)}</bdi></>
        )}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {other.matchedBy.map((kind) => (
          <span
            key={kind}
            className="rounded-full bg-primary/12 px-2 py-0.5 text-xs font-bold text-primary-ink dark:text-primary"
          >
            {chipLabels[kind]}
          </span>
        ))}
      </div>
    </div>
  );
}

export function IdentityMismatchBadge(props: {
  readonly reservationId: string;
  readonly isAr: boolean;
  readonly className?: string;
}) {
  const { isRemoteActive } = useBackendMode();
  return isRemoteActive ? (
    <RemoteIdentityMismatchBadge {...props} />
  ) : (
    <button
      type="button"
      disabled
      title={
        props.isAr ? MISMATCH_TOOLTIP_AR : MISMATCH_TOOLTIP_EN
      }
      className={cn(
        "inline-flex items-center gap-1 font-bold text-primary-ink dark:text-primary",
        props.className,
      )}
    >
      <AppIcon icon={Alert02Icon} size={12} />
      <span>{props.isAr ? "بيانات تواصل مختلفة" : "Different contact details"}</span>
    </button>
  );
}

function RemoteIdentityMismatchBadge(props: {
  readonly reservationId: string;
  readonly isAr: boolean;
  readonly className?: string;
}) {
  const { isAr } = props;
  const { authSessionToken } = useKraveStore();
  const [open, setOpen] = useState(false);
  const details = useQuery(
    convexReservationMismatchRefs.getIdentityMismatchDetails,
    open && authSessionToken
      ? { sessionToken: authSessionToken, reservationId: props.reservationId }
      : "skip",
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={isAr ? MISMATCH_TOOLTIP_AR : MISMATCH_TOOLTIP_EN}
        className={cn("inline-flex items-center gap-1 font-bold text-primary-ink dark:text-primary", props.className)}
      >
        <AppIcon icon={Alert02Icon} size={12} />
        <span>{isAr ? "بيانات تواصل مختلفة" : "Different contact details"}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-3xl sm:max-w-lg">
          <DialogHeader className="gap-1.5">
            <DialogTitle className="text-base font-bold">
              {isAr ? "بيانات تواصل مختلفة" : "Different contact details"}
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              {isAr ? MISMATCH_TOOLTIP_AR : MISMATCH_TOOLTIP_EN}
            </DialogDescription>
          </DialogHeader>
          {!authSessionToken ? (
            <p className="rounded-2xl bg-secondary/60 p-4 text-sm text-muted-foreground">
              {isAr ? "سجّل دخول تاني عشان تشوف الحجوزات دي." : "Sign in again to see these bookings."}
            </p>
          ) : details === undefined ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-24 rounded-2xl" />
              <Skeleton className="h-24 rounded-2xl" />
            </div>
          ) : details === null ? (
            <p className="rounded-2xl bg-secondary/60 p-4 text-sm text-muted-foreground">
              {isAr ? "الحجز ده مبقاش موجود." : "This booking no longer exists."}
            </p>
          ) : details.others.length === 0 ? (
            <p className="rounded-2xl bg-secondary/60 p-4 text-sm text-muted-foreground">
              {isAr ? "مفيش حجوزات تانية بالبيانات دي دلوقتي." : "No other bookings with these details anymore."}
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="rounded-2xl border border-primary/25 bg-primary/6 p-3.5">
                <p className="mb-1 text-xs font-bold text-primary-ink dark:text-primary">
                  {isAr ? "الحجز ده" : "This booking"}
                </p>
                <p className="mb-2 text-xs font-bold text-foreground tabular-price">
                  <bdi dir="ltr">#{details.booking.code}</bdi> · <bdi dir="ltr">{details.booking.date}</bdi>{" "}
                  <bdi dir="ltr">{details.booking.time}</bdi>
                </p>
                <BookingFields booking={details.booking} isAr={isAr} />
                <p className="mt-2 text-xs text-muted-foreground">
                  {isAr ? (
                    <>اتحجز يوم <bdi dir="ltr">{bookedOnLabel(details.booking.createdAtMs, isAr)}</bdi></>
                  ) : (
                    <>Booked on <bdi dir="ltr">{bookedOnLabel(details.booking.createdAtMs, isAr)}</bdi></>
                  )}
                </p>
              </div>
              <p className="text-xs font-bold text-muted-foreground">
                {isAr ? "حجوزات تانية بنفس البيانات" : "Other bookings with matching details"}
              </p>
              {details.others.map((other) => (
                <OtherBookingCard
                  key={other.code}
                  other={other}
                  booking={details.booking}
                  isAr={isAr}
                />
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
