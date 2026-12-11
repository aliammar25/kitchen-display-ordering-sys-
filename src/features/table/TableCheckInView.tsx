/** Unseated floor-plan check-in view managing table selection, PIN lockouts, and mobile drawer. */
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  useKraveStore,
  type FloorTableInfo,
} from "@/app/store/store-context";
import {
  AppIcon,
  ArrowRight02Icon,
  Calendar03Icon,
  Cancel01Icon,
  Clock01Icon,
  QrCode01Icon,
  ShoppingBag01Icon,
} from "@/components/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { toast } from "@/components/ui/toast";
import { formatTablemateCount, sanitizeDisplayName } from "@/domain/display-name";
import { formatSeatCount } from "@/domain/formatters";
import { findMyHoldingReservation } from "@/domain/table-hold";
import {
  hasMeaningfulName,
  normalizeDigitsOnly,
} from "@/domain/input-validation";
import {
  formatTimeUntilOpen,
  getCairoServiceStatus,
} from "@/domain/service-hours";
import { FloorPlanPicker } from "@/features/table/FloorPlanPicker";
import { TableCheckInForm } from "@/features/table/TableCheckInForm";
import { TableInviteQrSheet } from "@/features/table/TableQrSheets";
import {
  getCheckInNetworkCopy,
  getJoinFailureCopy,
  getOpenFailureCopy,
  getPinThrottledCopy,
  moveOfferFor,
  getTableJoinedCopy,
  getTableOpenedCopy,
  getWrongPinCopy,
} from "@/features/table/join-failure-copy";
import { cn } from "@/lib/utils";

interface TableCheckInViewProps {
  readonly initialTable?: string;
  readonly initialPin?: string;
  readonly latestOrderId?: string;
}

export function TableCheckInView({
  initialTable,
  initialPin,
  latestOrderId,
}: TableCheckInViewProps) {
  const { locale } = useAppAppearance();
  const {
    isHydratingTables,
    floorTables,
    session,
    account,
    cart,
    reservations,
    openEmptyTable,
    joinOccupiedTable,
    updateAccountPreferences,
  } = useKraveStore();
  const isAr = locale === "ar";

  const [serviceClockMs, setServiceClockMs] = useState<number>(() => Date.now());
  const serviceStatus = getCairoServiceStatus(serviceClockMs);
  const isVenueClosedForNewTables = !serviceStatus.isOpenForNewTables;
  const opensInLabel = formatTimeUntilOpen(serviceClockMs, isAr);

  useEffect(() => {
    const timer = window.setInterval(
      () => setServiceClockMs(Date.now()),
      60_000,
    );
    return () => window.clearInterval(timer);
  }, []);

  const [pickedTableNumber, setPickedTableNumber] = useState<string>(
    initialTable || "",
  );
  const [mobileCheckInOpen, setMobileCheckInOpen] = useState<boolean>(
    () =>
      Boolean(initialTable) &&
      getCairoServiceStatus().isOpenForNewTables &&
      typeof window !== "undefined" &&
      window.innerWidth < 1024,
  );
  const [pin, setPin] = useState(
    initialPin ? normalizeDigitsOnly(initialPin, 4) : "",
  );
  const [pinError, setPinError] = useState(false);
  const [pinAttemptsLeft, setPinAttemptsLeft] = useState<number | null>(null);
  const [pinLockoutSec, setPinLockoutSec] = useState<number>(0);
  const [pinTableThrottled, setPinTableThrottled] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [seatingPending, setSeatingPending] = useState(false);
  const [guestNameDraft, setGuestNameDraft] = useState<string | null>(null);
  const [selectedAvatarDraft, setSelectedAvatarDraft] = useState<number | null>(
    null,
  );
  const [reservationCodeDraft, setReservationCodeDraft] = useState("");
  const [moveBookingOffer, setMoveBookingOffer] = useState<ReadonlyArray<string> | null>(null);
  const [qrSheetOpen, setQrSheetOpen] = useState(false);

  const guestName = guestNameDraft ?? account?.name ?? session.guestName ?? "";
  const selectedAvatarId =
    selectedAvatarDraft ?? account?.avatarId ?? session.guestAvatarId ?? 0;

  useEffect(() => {
    if (pinLockoutSec <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setPinLockoutSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pinLockoutSec]);

  const pickedTable: FloorTableInfo | undefined = floorTables.find(
    (t) => t.number === pickedTableNumber,
  );
  const isMeSeatedOnPickedTable = Boolean(
    pickedTable?.activeDiners.some((d) => d.isYou),
  );
  const myReservationForPickedTable = useMemo(
    () =>
      pickedTable?.reserved
        ? findMyHoldingReservation(reservations, pickedTable.number, serviceClockMs)
        : undefined,
    [pickedTable, reservations, serviceClockMs],
  );

  const isStaff = account?.role === "cashier" || account?.role === "admin";
  const effectiveClaimCode = reservationCodeDraft.trim() || myReservationForPickedTable?.id || "";
  const canClaimReservedTable = Boolean(isStaff || myReservationForPickedTable || effectiveClaimCode.length >= 4);
  const isPickedTableReservedForWalkIn = Boolean(
    !pickedTable?.occupied &&
      !canClaimReservedTable &&
      (pickedTable?.reserved || pickedTable?.walkInBlocked),
  );

  const firstOpenTable = floorTables.find((t) => !t.occupied && !t.reserved && !t.walkInBlocked);
  const preBagItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handlePickFloorTable = (tableNumber: string) => {
    setPickedTableNumber(tableNumber);
    setMoveBookingOffer(null);
    setPin("");
    setPinError(false);
    setPinAttemptsLeft(null);
    setPinLockoutSec(0);
    setPinTableThrottled(false);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileCheckInOpen(true);
    }
  };

  const handleSeatSubmit = async (event: { readonly preventDefault: () => void }, moveBookingHere = false) => {
    event.preventDefault();
    if (
      !pickedTable ||
      seatingPending ||
      pinLockoutSec > 0 ||
      isPickedTableReservedForWalkIn
    ) {
      return;
    }

    const finalName = sanitizeDisplayName(
      guestName.trim() || account?.name?.trim() || "",
    );
    if (!hasMeaningfulName(finalName)) {
      setNameError(true);
      return;
    }
    setNameError(false);

    setSeatingPending(true);
    try {
      if (account && selectedAvatarId !== account.avatarId) {
        void updateAccountPreferences({ avatarId: selectedAvatarId });
      }

      if (!pickedTable.occupied) {
        const openResult = await openEmptyTable(
          pickedTable.number,
          finalName,
          selectedAvatarId,
          effectiveClaimCode || undefined,
          moveBookingHere,
        );
        if (!openResult.ok) {
          setMoveBookingOffer(moveBookingHere ? null : moveOfferFor(openResult));
          toast.add({ type: "info", ...getOpenFailureCopy(openResult, isAr, { moveRefused: moveBookingHere }) });
          return;
        }
        setReservationCodeDraft("");
        setGuestNameDraft(finalName);
        setMobileCheckInOpen(false);
        window.scrollTo({
          top: 0,
          behavior: "auto",
        });
        toast.add({
          type: "success",
          ...getTableOpenedCopy(pickedTable.number, finalName, openResult.pin, isAr),
        });
        return;
      }

      let pinOverride: string | null = null;
      if (effectiveClaimCode && !isMeSeatedOnPickedTable) {
        const openResult = await openEmptyTable(
          pickedTable.number,
          finalName,
          selectedAvatarId,
          effectiveClaimCode,
        );
        if (!openResult.ok && openResult.blockedReason !== "already_open") {
          toast.add({ type: "info", ...getOpenFailureCopy(openResult, isAr) });
          return;
        }
        if (openResult.ok) {
          pinOverride = openResult.pin;
        }
      }
      if (!isMeSeatedOnPickedTable && !pinOverride && !/^\d{4}$/.test(pin)) {
        setPinError(true);
        return;
      }
      const result = await joinOccupiedTable(
        pickedTable.number,
        isMeSeatedOnPickedTable ? "" : (pinOverride ?? pin),
        finalName,
        selectedAvatarId,
      );
      if (!result.ok) {
        setPinError(getJoinFailureCopy(result.reason, isAr) === null);
        if (result.reason === "rate_limited") {
          const waitSec = result.retryAfterSec ?? 30;
          setPinLockoutSec(waitSec);
          setPinTableThrottled(Boolean(result.tableThrottled));
          setPinAttemptsLeft(0);
          toast.add({
            type: "error",
            ...getPinThrottledCopy(waitSec, Boolean(result.tableThrottled), isAr),
          });
          return;
        }
        const failureCopy = getJoinFailureCopy(result.reason, isAr, result.reservedUntilLabel);
        if (failureCopy) {
          toast.add({ type: "error", ...failureCopy });
          return;
        }
        setPinTableThrottled(false);
        setPinAttemptsLeft(result.attemptsRemaining ?? null);
        toast.add({ type: "error", ...getWrongPinCopy(result.attemptsRemaining, isAr) });
        return;
      }

      setPinError(false);
      setPinAttemptsLeft(null);
      setPinLockoutSec(0);
      setPinTableThrottled(false);
      setGuestNameDraft(finalName);
      setMobileCheckInOpen(false);
      window.scrollTo({
        top: 0,
        behavior: "auto",
      });
      const tablemateNames = formatTablemateCount(pickedTable.activeDiners.length, isAr);
      toast.add({
        type: "success",
        ...getTableJoinedCopy(pickedTable.number, finalName, tablemateNames, isAr),
      });
    } catch {
      toast.add({ type: "error", ...getCheckInNetworkCopy(isAr) });
    } finally {
      setSeatingPending(false);
    }
  };

  const isQrScanArrival = Boolean(
    initialTable && pickedTable && pickedTable.number === initialTable,
  );
  const statusTextClass = isVenueClosedForNewTables
    ? "text-muted-foreground"
    : pickedTable?.occupied
      ? "text-primary-ink"
      : pickedTable
        ? "text-status-ready"
        : "text-muted-foreground";
  const statusDotClass = pickedTable?.occupied ? "bg-primary" : "bg-status-ready";
  const panelStatusText = isVenueClosedForNewTables
    ? isAr
      ? `مغلق الآن · نفتح ${serviceStatus.opensAtLabelAr}`
      : `Closed now · Opens ${serviceStatus.opensAtLabelEn}`
    : pickedTable
      ? pickedTable.occupied
        ? isMeSeatedOnPickedTable
          ? isAr
            ? "ترابيزتك المفتوحة"
            : "Your active table"
          : isAr
            ? "مشغولة · مطلوب كود الـ 4 أرقام"
            : "Occupied · 4-digit PIN required"
        : isAr
          ? `متاحة · ${formatSeatCount(pickedTable.seats, true)}`
          : `Open · ${formatSeatCount(pickedTable.seats, false)}`
      : isAr
        ? "اضغط على أي ترابيزة للبدء"
        : "Tap any table to check in";

  const checkInFormElement = (
    <>
    <TableCheckInForm
      isAr={isAr}
      isStaff={isStaff}
      isVenueClosedForNewTables={isVenueClosedForNewTables}
      serviceStatus={serviceStatus}
      pickedTable={pickedTable}
      firstOpenTable={firstOpenTable}
      isMeSeatedOnPickedTable={isMeSeatedOnPickedTable}
      myReservationForPickedTable={myReservationForPickedTable}
      isPickedTableReservedForWalkIn={isPickedTableReservedForWalkIn}
      preBagItemCount={preBagItemCount}
      reservationCodeDraft={reservationCodeDraft}
      onReservationCodeChange={(val) => {
        setReservationCodeDraft(val);
        setMoveBookingOffer(null);
        setPinError(false);
      }}
      pin={pin}
      onPinChange={(digits) => {
        setPin(digits);
        setPinError(false);
      }}
      pinError={pinError}
      pinAttemptsLeft={pinAttemptsLeft}
      pinLockoutSec={pinLockoutSec}
      pinTableThrottled={pinTableThrottled}
      guestName={guestName}
      onGuestNameChange={(val) => {
        setGuestNameDraft(val);
        setNameError(false);
      }}
      nameError={nameError}
      selectedAvatarId={selectedAvatarId}
      onSelectAvatar={(avatarId) => {
        setSelectedAvatarDraft(avatarId);
        if (account) {
          void updateAccountPreferences({ avatarId });
        }
      }}
      seatingPending={seatingPending}
      onQuickPickTable={handlePickFloorTable}
      onSubmit={(event) => {
        void handleSeatSubmit(event);
      }}
    />
    {moveBookingOffer ? (
      <Button
        type="button"
        variant="outline"
        disabled={seatingPending}
        onClick={(event) => {
          void handleSeatSubmit(event, true);
        }}
        className="w-full rounded-full font-bold"
      >
        {isAr ? "اقعد هنا بدل كده" : "Sit here instead"}
      </Button>
    ) : null}
    </>
  );

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-7 px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold tracking-[-0.03em] sm:text-5xl">
            {isVenueClosedForNewTables
              ? isAr
                ? "المطعم مغلق دلوقتي"
                : "We're Closed Right Now"
              : isQrScanArrival && pickedTable
                ? isAr
                  ? `أهلاً بك على ترابيزة ${pickedTable.number}`
                  : `Table ${pickedTable.number} Ready`
                : isAr
                  ? "اختر ترابيزتك"
                  : "Choose Your Table"}
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground sm:text-base">
            {isVenueClosedForNewTables
              ? isAr
                ? `النار بتستريح والعجينة بتتخمر, بنفتح الساعة ${serviceStatus.opensAtLabelAr}${opensInLabel ? ` (${opensInLabel})` : ""}. تقدر تتصفح الصالة، تحجز لميعاد النهاردة، أو تجهّز سلتك بدري.`
                : `The grills are off duty while the dough rests, doors open at ${serviceStatus.opensAtLabelEn} Cairo${opensInLabel ? ` (${opensInLabel})` : ""}. Preview the room, reserve for today, or pre-build your bag early.`
              : isQrScanArrival && pickedTable
                ? !pickedTable.occupied
                  ? isAr
                    ? `ترابيزة ${pickedTable.number} متاحة الآن, اكتب اسمك لفتحها والبدء في الطلب فورا.`
                    : `Table ${pickedTable.number} is open, enter your name to start ordering right away.`
                  : pin.length === 4
                    ? isAr
                      ? "تم إدخال كود الترابيزة تلقائيا من رابط الدعوة, اكتب اسمك للانضمام للسلة المشتركة."
                      : "Table PIN pre-filled from your invite QR, enter your name to join the shared bag."
                    : isAr
                      ? `ترابيزة ${pickedTable.number} مشغولة حاليا, أدخل كود الـ 4 أرقام الظاهر على شاشة أي حد قاعد معاك.`
                      : `Table ${pickedTable.number} is active, enter the 4-digit PIN shown at the top of any tablemate's screen.`
                : isAr
                  ? "اضغط على أي ترابيزة متاحة للبدء فورا، أو اضغط على ترابيزة صحابك وأدخل الكود."
                  : "Tap any open green table to start right away, or tap your friends' table to enter their 4-digit PIN."}
          </p>

          {isVenueClosedForNewTables ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-primary/10 px-4 py-3.5 text-xs sm:text-sm">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary-ink dark:text-primary">
                  <AppIcon icon={Clock01Icon} size={15} />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-foreground">
                    {isAr
                      ? `نفتح اليوم الساعة ${serviceStatus.opensAtLabelAr}${opensInLabel ? ` · ${opensInLabel}` : ""}`
                      : `Opens today at ${serviceStatus.opensAtLabelEn} Cairo${opensInLabel ? ` · ${opensInLabel}` : ""}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {isAr
                      ? "الحجوزات متاحة 24 ساعة، وتقدر تجهّز سلتك من المنيو من دلوقتي."
                      : "Reservations stay open 24/7, and you can pre-build your menu bag early."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:hidden">
                <Link
                  to="/"
                  hash="reserve"
                  className={cn(
                    buttonVariants({ variant: "default", size: "sm" }),
                    "rounded-full font-bold",
                  )}
                >
                  <AppIcon
                    icon={Calendar03Icon}
                    size={14}
                    data-icon="inline-start"
                  />
                  <span>{isAr ? "احجز ترابيزة" : "Reserve"}</span>
                </Link>
                <Link
                  to="/menu"
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "sm" }),
                    "rounded-full bg-card font-bold hover:bg-card/80",
                  )}
                >
                  <AppIcon
                    icon={ShoppingBag01Icon}
                    size={14}
                    data-icon="inline-start"
                  />
                  <span>{isAr ? "تصفح المنيو" : "Browse Menu"}</span>
                </Link>
              </div>
            </div>
          ) : null}
        </div>

        {latestOrderId ? (
          <Link
            to="/track/$orderId"
            params={{ orderId: latestOrderId }}
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              "rounded-full font-bold",
            )}
          >
            <span>
              {isAr
                ? `متابعة أوردر #${latestOrderId}`
                : `Track active #${latestOrderId}`}
            </span>
            <AppIcon
              icon={ArrowRight02Icon}
              data-icon="inline-end"
              mirrorInRtl
            />
          </Link>
        ) : null}
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <FloorPlanPicker
          floorTables={floorTables}
          isHydratingTables={isHydratingTables}
          pickedTableNumber={pickedTableNumber}
          account={account}
          isAr={isAr}
          isVenueClosed={isVenueClosedForNewTables}
          onPickTable={handlePickFloorTable}
        />

        <div
          
          
          
          
          className="hidden overflow-hidden rounded-[28px] bg-card shadow-card lg:sticky lg:top-24 lg:col-span-5 lg:block"
        >
          <div className="relative overflow-hidden bg-surface-tint p-5">
            
            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <h2 className="text-xl font-bold tracking-tight text-foreground">
                  {isVenueClosedForNewTables
                    ? isAr
                      ? "خطط لزيارتك"
                      : "Plan Your Visit"
                    : pickedTable
                      ? isAr
                        ? `ترابيزة ${pickedTable.number}`
                        : `Table ${pickedTable.number}`
                      : isAr
                        ? "اختر ترابيزة من الخريطة"
                        : "Select a table on the map"}
                </h2>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs font-normal tabular-price",
                    statusTextClass,
                  )}
                >
                  {pickedTable && !isVenueClosedForNewTables ? (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "krave-status-breathe size-1.5 shrink-0 rounded-full",
                        statusDotClass,
                      )}
                    />
                  ) : null}
                  <span>{panelStatusText}</span>
                </span>
              </div>
              {pickedTable && !isVenueClosedForNewTables ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setQrSheetOpen(true)}
                  className="shrink-0 rounded-full bg-card text-xs font-bold shadow-2xs hover:bg-card/85 active:scale-[0.97]"
                >
                  <AppIcon icon={QrCode01Icon} size={13} />
                  <span>{isAr ? "كود QR" : "Show QR"}</span>
                </Button>
              ) : null}
            </div>
          </div>

          <div className="p-6">{checkInFormElement}</div>
        </div>
      </div>

      <Drawer
        open={mobileCheckInOpen && Boolean(pickedTable)}
        onOpenChange={setMobileCheckInOpen}
        showSwipeHandle={false}
        swipeDirection="down"
      >
        <DrawerContent className="rounded-[28px] sm:rounded-[28px] lg:hidden">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] bg-card sm:rounded-[28px]">
            <DrawerHeader className="bg-surface-tint px-5 pt-5 pb-4 text-start">
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <DrawerTitle className="text-xl font-bold">
                    {pickedTable
                      ? isAr
                        ? `ترابيزة ${pickedTable.number}`
                        : `Table ${pickedTable.number}`
                      : ""}
                  </DrawerTitle>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-xs font-normal tabular-price",
                      statusTextClass,
                    )}
                  >
                    {!isVenueClosedForNewTables && pickedTable ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                        "krave-status-breathe size-1.5 shrink-0 rounded-full",
                        statusDotClass,
                      )}
                      />
                    ) : null}
                    <span>{panelStatusText}</span>
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {pickedTable && !isVenueClosedForNewTables ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => setQrSheetOpen(true)}
                      className="rounded-full bg-card font-bold hover:bg-card/85"
                    >
                      <AppIcon icon={QrCode01Icon} size={13} />
                      <span>{isAr ? "كود QR" : "QR"}</span>
                    </Button>
                  ) : null}
                  <DrawerClose
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={isAr ? "إغلاق" : "Close"}
                        className="rounded-full"
                      />
                    }
                  >
                    <AppIcon icon={Cancel01Icon} size={16} />
                  </DrawerClose>
                </div>
              </div>
            </DrawerHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
              {checkInFormElement}
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      {pickedTable ? (
        <TableInviteQrSheet
          open={qrSheetOpen}
          onOpenChange={setQrSheetOpen}
          tableNumber={pickedTable.number}
          isAr={isAr}
        />
      ) : null}
    </div>
  );
}
