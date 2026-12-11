/** Self-Service Reservation Management page (`/reserve/manage/$token`). */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  useKraveStore,
  type ReservationOccasion,
  type ReservationStatus,
  type SeatingPreference,
} from "@/app/store/store-context";
import { AppIcon, ArrowLeft02Icon, Invoice02Icon } from "@/components/icons";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useBackendMode,
  useReservationManageBackend,
  type ManageReservationDoc,
  type UpdateReservationByTokenResult,
} from "@/data/api";
import { SELF_SERVICE_EDIT_CUTOFF_MS } from "@/domain/reservation-engine";
import { ReservationManagePanel } from "@/features/reservations/ReservationManagePanel";
import { ReservationTicketCard } from "@/features/reservations/ReservationTicketCard";
import { cn } from "@/lib/utils";

function ReserveManagePage() {
  const { token } = Route.useParams();
  const { isRemoteActive } = useBackendMode();
  return isRemoteActive ? (
    <RemoteReserveManageBridge token={token} />
  ) : (
    <LocalReserveManageBridge token={token} />
  );
}

function RemoteReserveManageBridge({ token }: { readonly token: string }) {
  const { locale } = useAppAppearance();
  const { reservation, updateReservation, cancelReservation } =
    useReservationManageBackend(token);
  const originUrl =
    typeof window !== "undefined" ? window.location.origin : undefined;

  return (
    <ReserveManageWorkspace
      isLoading={reservation === undefined}
      reservation={reservation ?? null}
      onUpdate={async (patch) =>
        updateReservation({
          token,
          date: patch.date,
          time: patch.time,
          guests: patch.guests,
          seatingZone: patch.seatingZone,
          occasion: patch.occasion,
          specialRequest: patch.specialRequest,
          originUrl,
          locale,
        })
      }
      onCancel={async () => cancelReservation({ token, originUrl })}
    />
  );
}

function LocalReserveManageBridge({ token }: { readonly token: string }) {
  const { reservations, localReservationManage } = useKraveStore();
  const [mountNowMs] = useState<number>(() => Date.now());

  const reservation = useMemo<ManageReservationDoc | null>(() => {
    const match = reservations.find((r) => r.manageToken === token);
    if (!match) {
      return null;
    }
    const startMs = match.startMs ?? mountNowMs;
    const endMs = match.endMs ?? startMs + 90 * 60 * 1000;
    const graceExpiresAtMs = match.graceExpiresAtMs ?? startMs + 20 * 60 * 1000;
    const status: ReservationStatus = match.status ?? "confirmed";
    return {
      code: match.id,
      name: match.name,
      phone: match.phone,
      email: match.email,
      date: match.date,
      time: match.time,
      guests: match.guests,
      status,
      assignedTableNumbers: match.assignedTableNumbers ?? [],
      assignedZone: match.assignedZone ?? "indoor",
      seatingZone: match.seatingZone ?? "any",
      occasion: match.occasion ?? "none",
      specialRequest: match.specialRequest ?? "",
      startMs,
      endMs,
      graceExpiresAtMs,
      seatingDurationMinutes: match.seatingDurationMinutes ?? 90,
      canEdit:
        status === "confirmed" &&
        startMs - mountNowMs >= SELF_SERVICE_EDIT_CUTOFF_MS,
      canCancel: status === "confirmed" && mountNowMs <= graceExpiresAtMs,
      createdAtMs: match.createdAtMs,
    };
  }, [mountNowMs, reservations, token]);

  return (
    <ReserveManageWorkspace
      isLoading={false}
      reservation={reservation}
      onUpdate={async (patch) => {
        if (!localReservationManage) {
          return {
            ok: false,
            errorEn: "Editing is unavailable right now.",
            errorAr: "التعديل غير متاح حاليا.",
          };
        }
        const res = await localReservationManage.updateByToken({
          token,
          ...patch,
        });
        return res;
      }}
      onCancel={async () => {
        const ok = (await localReservationManage?.cancelByToken(token)) ?? false;
        return ok
          ? { ok: true, code: reservation?.code ?? "" }
          : {
              ok: false,
              errorEn: "Could not cancel reservation.",
              errorAr: "تعذر إلغاء الحجز.",
            };
      }}
    />
  );
}

function ReserveManageWorkspace({
  isLoading,
  reservation,
  onUpdate,
  onCancel,
}: {
  readonly isLoading: boolean;
  readonly reservation: ManageReservationDoc | null;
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
  const { locale, dir } = useAppAppearance();
  const isAr = locale === "ar";

  if (isLoading) {
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-6 w-40 rounded-md" />
          <Skeleton className="h-8 w-36 rounded-full" />
        </div>
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <Skeleton className="h-[460px] rounded-2xl lg:col-span-6" />
          <Skeleton className="h-[460px] rounded-[24px] lg:col-span-6" />
        </div>
      </div>
    );
  }

  if (!reservation) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <Empty className="rounded-[24px] bg-card py-14 shadow-card">
          <EmptyHeader>
            <EmptyMedia>
              <EmptySpotIcon variant="kitchen" />
            </EmptyMedia>
            <EmptyTitle>
              {isAr ? "رابط الحجز غير موجود" : "Reservation link not found"}
            </EmptyTitle>
            <EmptyDescription>
              {isAr
                ? "تأكد من رابط إدارة الحجز الموجود في إيميل التأكيد، أو اعمل حجز جديد من الصفحة الرئيسية."
                : "Check the manage link in your confirmation email, or book a new table on the home page."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              to="/"
              hash="reserve"
              className={cn(
                buttonVariants({ variant: "default" }),
                "rounded-full",
              )}
            >
              {isAr ? "احجز ترابيزة جديدة" : "Book a Table"}
            </Link>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  return (
    <div
      data-print-container="true"
      className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12"
    >
      <div
        data-no-print="true"
        className="mb-6 flex flex-wrap items-center justify-between gap-3"
      >
        <Link
          to="/"
          hash="reserve"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
        >
          <AppIcon icon={ArrowLeft02Icon} size={15} mirrorInRtl />
          <span>{isAr ? "العودة لصفحة الحجز" : "Back to Reservations"}</span>
        </Link>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => window.print()}
          className="rounded-full font-bold"
        >
          <AppIcon icon={Invoice02Icon} size={14} data-icon="inline-start" />
          <span>{isAr ? "طباعة / حفظ التذكرة" : "Print / Save Ticket"}</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <ReservationTicketCard reservation={reservation} isAr={isAr} />
        <ReservationManagePanel
          reservation={reservation}
          isAr={isAr}
          dir={dir}
          onUpdate={onUpdate}
          onCancel={onCancel}
        />
      </div>
    </div>
  );
}

export const Route = createFileRoute("/reserve/manage/$token")({
  component: ReserveManagePage,
});
