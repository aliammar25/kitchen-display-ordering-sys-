/** Main dine-in table screen orchestrating check-in, shared bag, bill splitting, and checkout. */
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import {
  computeCartItemLinePiasters,
  computeCheckBreakdownPiasters,
  isCartItemOwnedByCurrentDiner,
  useKraveStore,
  type PaymentChannel,
  type SharedCartItem,
} from "@/app/store/store-context";
import {
  Add01Icon,
  Alert02Icon,
  AppIcon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  GiftIcon,
  Invoice02Icon,
  QrCode01Icon,
  Share08Icon,
  UserGroupIcon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { EmptySpotIcon } from "@/components/shared/EmptySpotIcon";
import {
  CairoCheckSummaryRows,
  PaperReceiptCard,
} from "@/components/shared/PaperReceiptCard";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { RESTAURANT_BRAND } from "@/config/brand";
import { dietaryNotesForLines, extractOrderAllergyAlert } from "@/domain/allergies";
import { leaveTableWithFeedback, leftOrExplainShare } from "@/features/table/leave-table-feedback";
import { LeaveTableControl } from "@/features/table/LeaveTableControl";
import { StillAtTableBanner } from "@/features/table/StillAtTableBanner";
import { selectMyOrders } from "@/domain/contracts";
import { formatDishCount } from "@/domain/formatters";
import { splitEquallyPiasters } from "@/domain/money";
import { getTablePerkStatus } from "@/domain/table-perk";
import { EmptySeatsNotice } from "@/features/table/EmptySeatsNotice";
import {
  buildStripeCartOrderItems,
  partitionCartByAvailability,
} from "@/features/menu/cart-availability";
import { CartUnavailableBanner } from "@/features/menu/CartUnavailableBanner";
import { isStripeConfigured } from "@/features/payments/stripe-checkout-state";
import { SeatedTableVisual } from "@/features/table/SeatedTableVisual";
import { TableCheckInView } from "@/features/table/TableCheckInView";
import { TableDishRow } from "@/features/table/TableDishRow";
import {
  SPLIT_MODE_OPTIONS,
  TablePaymentDrawer,
  type CheckoutDrawerPhase,
  type SplitMode,
} from "@/features/table/TablePaymentDrawer";
import { TableInviteQrSheet } from "@/features/table/TableQrSheets";
import { TableSentOrdersCard } from "@/features/table/TableSentOrdersCard";
import { PayForChips } from "@/features/table/split/PayForChips";
import { WaitingSplitOrders } from "@/features/table/split/WaitingSplitOrders";
import { BagLineRemoval } from "@/features/table/split/BagLineRemoval";
import { useLeftGuestDishes } from "@/features/table/split/LeftGuestDishes";
import { defaultSplitDinerIds } from "@/features/table/split/splitPeople";
import { cn } from "@/lib/utils";

export function TableShellView({
  initialTable,
  initialPin,
}: {
  readonly initialTable?: string;
  readonly initialPin?: string;
}) {
  const navigate = useNavigate();
  const { locale } = useAppAppearance();
  const {
    backendMode, dinerId, activeDinerToken, activeSessionId, authSessionToken, floorTables,
    menuDishes, soldOutIds, session, account, cart,
    cartTotalPiasters, orders, leaveTable, updateCartQty, removeCartLine, duplicateCartLineForMe,
    fireOrderToKitchen, rememberTicketCode,
    tablePerk, tableSessionOrders, confirmStillAtTable, tableLeavingRequest,
    tableUpcomingBookingLabel, announceTableLeaving, tableReleaseAtMs, tableReleaseMode, tableExtensionAvailable,
    tableFinishByMs, tableBookingStartMs, tableClearingUntilMs, extendTableVisit } = useKraveStore();
  const isAr = locale === "ar";

  const [splitMode, setSplitMode] = useState<SplitMode>("full");
  const [payForDinerId, setPayForDinerId] = useState<string | null>(null);
  const [coverDinerIds, setCoverDinerIds] = useState<ReadonlyArray<string>>([]);
  const [splitDinerIdsChoice, setSplitDinerIdsChoice] = useState<ReadonlyArray<string> | null>(null);
  const [tipPiasters, setTipPiasters] = useState<number>(0);
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>(() =>
    backendMode !== "local" && !isStripeConfigured() ? "cashier" : "card",
  );
  const [checkoutDrawer, setCheckoutDrawer] =
    useState<CheckoutDrawerPhase>("closed");
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [qrSheetOpen, setQrSheetOpen] = useState(false);
  const [pinCopied, setPinCopied] = useState(false);
  const pinCopiedTimerRef = useRef<number | null>(null);
  const checkoutInFlightRef = useRef(false);
  const [confirmDeleteLineId, setConfirmDeleteLineId] = useState<string | null>(
    null,
  );

  const handleLeaveTable = (opts?: { readonly takeOutMyDishes?: boolean }) =>
    leaveTableWithFeedback(leaveTable, isAr, () => {
      setTipPiasters(0);
      toast.add({ type: "info", title: isAr ? "خرجت من الترابيزة" : "You left the table" });
    }, opts);

  useEffect(
    () => () => {
      if (pinCopiedTimerRef.current !== null) {
        window.clearTimeout(pinCopiedTimerRef.current);
      }
    },
    [],
  );

  const activeFloorTable = floorTables.find(
    (t) => t.number === session.tableNumber,
  );
  const maxTableSeats = activeFloorTable?.seats ?? 6;

  const activeName =
    session.guestName || account?.name || (isAr ? "ضيف" : "Guest");

  const seatedCount = Math.max(1, session.diners.length || 1);
  const isMultiDiner = session.diners.length > 1;
  const effectiveSplitMode: SplitMode = isMultiDiner ? splitMode : "full";

  const myDishes = cart.filter((item) =>
    isCartItemOwnedByCurrentDiner(item, session, account),
  );
  const tablemateDishes = cart.filter(
    (item) => !isCartItemOwnedByCurrentDiner(item, session, account),
  );

  const targetPayerDiner =
    effectiveSplitMode === "mine" && payForDinerId
      ? session.diners.find((d) => d.id === payForDinerId)
      : session.diners.find((d) => d.isYou);
  const scopedMineCart =
    effectiveSplitMode === "mine"
      ? payForDinerId
        ? cart.filter((item) => item.ownerDinerId === payForDinerId)
        : [...myDishes, ...cart.filter((item) => coverDinerIds.includes(item.ownerDinerId))]
      : cart;

  const myMenuSharePiasters = scopedMineCart.reduce(
    (sum, item) => sum + computeCartItemLinePiasters(item),
    0,
  );
  const perkThisOrder = getTablePerkStatus({
    perk: tablePerk,
    sessionOrders: tableSessionOrders,
    bagTotalPiasters: myMenuSharePiasters,
  });
  const perkEarnedByThisOrder = perkThisOrder.kind === "earned";
  const perkCountLabel =
    perkThisOrder.kind === "earned" && perkThisOrder.quantity > 1 ? `${perkThisOrder.quantity}× ` : "";

  const baseCheckBreakdown = computeCheckBreakdownPiasters(
    cartTotalPiasters,
    0,
  );
  const baseMyBreakdown = computeCheckBreakdownPiasters(
    myMenuSharePiasters,
    0,
  );

  const chosenSplitIds = [...(splitDinerIdsChoice ?? defaultSplitDinerIds(session.diners, dinerId))].filter((id) => session.diners.some((d) => d.id === id));
  if (session.diners.some((d) => d.id === dinerId) && !chosenSplitIds.includes(dinerId)) { chosenSplitIds.push(dinerId); }
  const effectiveDiners = Math.max(1, chosenSplitIds.length);

  const baseSplitShares =
    baseCheckBreakdown.totalPiasters > 0
      ? splitEquallyPiasters(baseCheckBreakdown.totalPiasters, effectiveDiners)
      : [0];

  const baseSharePiasters =
    effectiveSplitMode === "full"
      ? baseCheckBreakdown.totalPiasters
      : effectiveSplitMode === "mine"
        ? baseMyBreakdown.totalPiasters
        : (baseSplitShares[0] ?? 0);

  const splitWithTipShares =
    baseCheckBreakdown.totalPiasters > 0
      ? splitEquallyPiasters(
          baseCheckBreakdown.totalPiasters + tipPiasters,
          effectiveDiners,
        )
      : [0];

  const paymentSharePiasters =
    baseSharePiasters <= 0
      ? 0
      : effectiveSplitMode === "split"
        ? (splitWithTipShares[0] ?? 0)
        : baseSharePiasters + tipPiasters;

  const myOrders = selectMyOrders(orders, {
    memberId: account?.id,
    isJoined: session.isJoined,
    activeSessionId,
    tableNumber: session.tableNumber,
    includeCancelled: false,
  });
  const latestOrder = myOrders[0];
  const activeTableOrders = orders.filter((o) => {
    if (!session.isJoined || o.status === "served" || o.status === "cancelled") {
      return false;
    }
    if (activeSessionId) {
      return o.sessionId === activeSessionId;
    }
    return o.tableNumber === session.tableNumber;
  });
  const savedDietaryNote = account?.dietaryNote?.trim() ?? "";

  const checkoutSourceCart = effectiveSplitMode === "mine" ? scopedMineCart : cart;
  const cartAvailability = partitionCartByAvailability(cart, menuDishes, soldOutIds);
  const ownedUnavailableLineIds = cartAvailability.unavailableItems
    .filter((item) => isCartItemOwnedByCurrentDiner(item, session, account))
    .map((item) => item.lineId);
  const checkoutHasUnavailable = checkoutSourceCart.some((item) =>
    cartAvailability.unavailableLineIds.has(item.lineId),
  );
  const checkoutAwaitsKeep = checkoutSourceCart.some(
    (item) => item.removalRequest !== undefined && item.removalRequest.keptAtMs === undefined,
  );
  const leftGuestDishes = useLeftGuestDishes({ lines: checkoutSourceCart, seatedDinerIds: new Set(session.diners.map((d) => d.id)), unavailableLineIds: cartAvailability.unavailableLineIds, isAr });
  const stripeEnabled = backendMode !== "local" && isStripeConfigured();
  const stripeDishIds: ReadonlyArray<string> = Array.from(new Set(checkoutSourceCart.map((item) => item.dishId)));
  const stripeItems = buildStripeCartOrderItems(checkoutSourceCart);
  const combinedAllergyAlert = extractOrderAllergyAlert(
    checkoutSourceCart.map((item) => item.note),
    undefined,
    dietaryNotesForLines(checkoutSourceCart, session.diners, dinerId, savedDietaryNote || undefined),
  );

  const handleStripeCheckoutSuccess = (result: {
    readonly ticketCode: string;
    readonly trackingToken?: string;
    readonly receiptUrl?: string;
  }) => {
    rememberTicketCode(result.ticketCode, result.trackingToken);
    setCheckoutDrawer("closed");
    const isSplitPending = effectiveSplitMode === "split" && isMultiDiner;
    toast.add({
      type: "success",
      title: isSplitPending
        ? isAr
          ? `تم دفع نصيبك على أوردر #${result.ticketCode}`
          : `Paid your share on Order #${result.ticketCode}`
        : isAr
          ? `تم الدفع عبر Stripe وإرسال أوردر #${result.ticketCode} للمطبخ`
          : `Paid via Stripe & sent Order #${result.ticketCode} to kitchen`,
      description: isSplitPending
        ? isAr
          ? "المطبخ يبدأ التحضير فور استكمال باقي الحصص على صفحة المتابعة."
          : "Kitchen fires automatically once your tablemates pay their shares."
        : isAr
          ? `ترابيزة ${session.tableNumber}`
          : `Table ${session.tableNumber}`,
    });
    void navigate({
      to: "/track/$orderId",
      params: { orderId: result.ticketCode },
    });
  };

  const splitSummaryLabel = !isMultiDiner
    ? isAr
      ? "فاتورتك (الأسعار شاملة 14% ضريبة)"
      : "Your check (prices include 14% VAT)"
    : effectiveSplitMode === "mine"
      ? isAr
        ? `أطباق ${targetPayerDiner?.name ?? activeName} فقط`
        : `${targetPayerDiner?.name ?? activeName}'s items only`
      : effectiveSplitMode === "full"
        ? isAr
          ? "الفاتورة كاملة للترابيزة"
          : "Full table check"
        : isAr
          ? `تقسيم بالتساوي على ${effectiveDiners} جالسين`
          : `Equal split across ${effectiveDiners} seated diners`;

  const handleConfirmCheckout = () => {
    if (checkoutSubmitting || checkoutInFlightRef.current || checkoutHasUnavailable || checkoutAwaitsKeep || leftGuestDishes.unanswered) {
      return;
    }
    const effectiveChannel: PaymentChannel =
      backendMode !== "local" && !stripeEnabled ? "cashier" : paymentChannel;
    const isCashierHold = effectiveChannel === "cashier";
    checkoutInFlightRef.current = true;
    setCheckoutSubmitting(true);
    void (async () => {
      try {
        const result = await fireOrderToKitchen(
          effectiveSplitMode,
          isCashierHold
            ? undefined
            : {
                channel: effectiveChannel,
                sharePiasters: paymentSharePiasters,
                tipPercent: 0,
                tipPiasters,
              },
          {
            tipPercent: 0,
            tipPiasters,
            targetDinerId:
              effectiveSplitMode === "mine"
                ? (payForDinerId ?? dinerId)
                : undefined,
            targetDinerName:
              effectiveSplitMode === "mine"
                ? (targetPayerDiner?.name ?? activeName)
                : undefined,
            coverDinerIds: effectiveSplitMode === "mine" && !payForDinerId ? coverDinerIds : undefined,
            splitDinerIds: effectiveSplitMode === "split" ? chosenSplitIds : undefined,
          },
        );
        if (!result.ok) {
          if (result.reason === "sold_out") {
            toast.add({
              type: "error",
              title: isAr
                ? "في طبق في السلة خلص حالاً"
                : "A dish in your bag just sold out",
              description: isAr
                ? "احذف الصنف الغير متاح من السلة عشان تكمل الطلب."
                : "Remove the sold-out dish from your bag to continue.",
            });
          } else if (result.reason === "dish_changed") {
            toast.add({
              type: "error",
              title: isAr ? "في طبق في السلة اتغير في المنيو" : "A dish in your bag changed on the menu",
              description: isAr ? "شيله من السلة وضيفه تاني عشان تكمل الطلب." : "Remove it from your bag and add it again to continue.",
            });
          } else if (result.reason === "already_ordered") {
            toast.add({
              type: "error",
              title: isAr ? "الأطباق دي اتبعتت خلاص" : "These dishes were already sent",
              description: isAr
                ? "حد من الترابيزة بعتها قبلك. شوف الطلبات عشان تلاقي كود الطلب."
                : "A tablemate sent them just before you. Check the orders for its code.",
            });
          } else if (result.reason === "too_many_unpaid") {
            toast.add({
              type: "error",
              title: isAr ? "عندكم 3 طلبات مستنية الدفع" : "Your table has 3 orders waiting to be paid",
              description: isAr
                ? "ادفعوا واحد منهم عند الكاشير (وروهم الكود) أو ادفعوا أونلاين، وبعدين ابعتوا الجديد."
                : "Pay one of them at the cashier (show its code) or online, then send this one.",
            });
          } else if (result.reason === "empty") {
            toast.add({
              type: "error",
              title: isAr ? "السلة فاضية" : "Nothing to check out",
              description: isAr
                ? "أضف طبق واحد على الأقل قبل تأكيد الطلب."
                : "Add at least one dish before checking out.",
            });
          } else {
            toast.add({
              type: "error",
              title: result.reason === "split_people_changed" ? (isAr ? "حد دخل أو مشي" : "Someone joined or left") : isAr ? "تعذر إرسال الطلب" : "Could not place order",
              description: result.reason === "split_people_changed" ? (isAr ? "حد دخل أو مشي. راجع مين داخل في التقسيم وابعت تاني." : "Someone joined or left. Check who's in the split and send again.") : isAr ? "حاول تاني بعد لحظة." : "Please try again in a moment.",
            });
          }
          return;
        }

        const created = result.order;
        setCheckoutDrawer("closed");
        if (isCashierHold) {
          toast.add({
            type: "info",
            title: isAr
              ? `كود الكاشير #${created.id} جاهز`
              : `Cashier code #${created.id} ready`,
            description: isAr
              ? `اعرض الكود عند الكاشير ليبدأ المطبخ التحضير فورا`
              : `Show #${created.id} at the cashier to fire your order`,
          });
        } else if (effectiveSplitMode === "split" && isMultiDiner) {
          toast.add({
            type: "success",
            title: isAr
              ? `تم دفع نصيبك على أوردر #${created.id}`
              : `Paid your share on Order #${created.id}`,
            description: isAr
              ? "المطبخ يبدأ التحضير فور دفع باقي صحابك على الترابيزة."
              : "Kitchen fires automatically once your tablemates complete their shares.",
          });
        } else {
          toast.add({
            type: "success",
            title: isAr
              ? `تم الدفع وإرسال أوردر #${created.id} للمطبخ`
              : `Paid and sent Order #${created.id} to kitchen`,
            description: isAr
              ? `ترابيزة ${created.tableNumber}`
              : `Table ${created.tableNumber}`,
          });
        }

        void navigate({
          to: "/track/$orderId",
          params: { orderId: created.id },
        });
      } finally {
        checkoutInFlightRef.current = false;
        setCheckoutSubmitting(false);
      }
    })();
  };

  const handleDuplicateForMe = (item: SharedCartItem) => {
    const dup = duplicateCartLineForMe(item.lineId);
    if (dup) {
      toast.add({
        type: "success",
        title: isAr
          ? `أضفنا "${item.nameAr}" لأطباقك`
          : `Added "${item.nameEn}" to your dishes`,
      });
    }
  };

  const handleCopyPin = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard_unavailable");
      }
      await navigator.clipboard.writeText(session.pin);
      setPinCopied(true);
      if (pinCopiedTimerRef.current !== null) {
        window.clearTimeout(pinCopiedTimerRef.current);
      }
      pinCopiedTimerRef.current = window.setTimeout(() => {
        setPinCopied(false);
        pinCopiedTimerRef.current = null;
      }, 1800);
      toast.add({
        type: "success",
        title: isAr
          ? `تم نسخ كود الترابيزة (${session.pin})`
          : `Table PIN ${session.pin} copied`,
        description: isAr
          ? "ابعته لصحابك عشان ينضموا لنفس السلة."
          : "Share with friends at your table to sync bags.",
      });
    } catch {
      toast.add({
        type: "info",
        title: isAr
          ? `كود الترابيزة: ${session.pin}`
          : `Table PIN: ${session.pin}`,
        description: isAr
          ? "انسخ الرقم يدويا أو قوله لصحابك على الترابيزة."
          : "Read this 4-digit PIN out to friends at your table.",
      });
    }
  };

  const handleShareLink = async () => {
    const shareUrl = `${window.location.origin}/table/${session.tableNumber}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: isAr
            ? `انضم لترابيزة ${session.tableNumber} في ${RESTAURANT_BRAND.nameAr}`
            : `Join Table ${session.tableNumber} at ${RESTAURANT_BRAND.nameEn}`,
          text: isAr
            ? `كود الترابيزة: ${session.pin}`
            : `Join our table check (PIN: ${session.pin})`,
          url: shareUrl,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard_unavailable");
      }
      await navigator.clipboard.writeText(shareUrl);
      toast.add({
        type: "success",
        title: isAr ? "تم نسخ رابط الترابيزة" : "Invite link copied",
        description: isAr
          ? `ابعته لصحابك مع كود ${session.pin} للانضمام لترابيزة ${session.tableNumber}.`
          : `Send to friends with PIN ${session.pin} to join Table ${session.tableNumber}.`,
      });
    } catch {
      toast.add({
        type: "info",
        title: isAr
          ? `ترابيزة ${session.tableNumber} · كود ${session.pin}`
          : `Table ${session.tableNumber} · PIN ${session.pin}`,
        description: shareUrl,
      });
    }
  };

  if (!session.isJoined) {
    return (
      <TableCheckInView
        initialTable={initialTable}
        initialPin={initialPin}
        latestOrderId={latestOrder?.id}
      />
    );
  }

  const isZeroMineShare = effectiveSplitMode === "mine" && baseSharePiasters === 0;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-7 px-4 pt-10 pb-14 sm:px-6 sm:pt-12">
      {confirmStillAtTable || extendTableVisit ? <StillAtTableBanner tableNumber={session.tableNumber} releaseAtMs={tableReleaseAtMs} releaseMode={tableReleaseMode} extensionAvailable={tableExtensionAvailable} finishByMs={tableFinishByMs} bookingStartMs={tableBookingStartMs} clearingUntilMs={tableClearingUntilMs} isAr={isAr} onStillHere={confirmStillAtTable ?? (async () => false)} leavingRequest={tableLeavingRequest} upcomingBookingLabel={tableUpcomingBookingLabel} onLeft={() => handleLeaveTable().then((r) => leftOrExplainShare(r, isAr))} onExtend={extendTableVisit} /> : null}
      {backendMode !== "local" ? <WaitingSplitOrders orders={activeTableOrders} session={session} isAr={isAr} locale={locale} /> : null}
      {/* Crisp Table Header Bar, Prominent PIN Copy Control, Uniform Action Heights */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-3xl font-bold tracking-[-0.03em] sm:text-4xl">
            {isAr ? `ترابيزة ${session.tableNumber}` : `Table ${session.tableNumber}`}
          </h1>

          {/* Prominent Table PIN Copy Control with Crisp Checkmark-Swap Feedback */}
          <button
            type="button"
            onClick={() => {
              void handleCopyPin();
            }}
            aria-label={
              isAr
                ? `نسخ كود الترابيزة ${session.pin}`
                : `Copy Table PIN ${session.pin}`
            }
            className="group inline-flex h-8.5 shrink-0 items-center gap-2 rounded-full bg-primary/10 px-3.5 text-xs font-bold text-primary-ink transition-[background-color,scale] duration-150 hover:bg-primary/16 active:scale-[0.97] motion-reduce:active:scale-100"
          >
            <span className="text-xs font-bold tracking-wider text-primary-ink/75 uppercase">
              {isAr ? "الكود" : "PIN"}
            </span>
            <bdi dir="ltr" className="text-sm font-bold tracking-wider tabular-price">
              {session.pin}
            </bdi>
            <span className="relative flex size-3.5 items-center justify-center">
              
                {pinCopied ? (
                  <span
                    key="pin-copied"
                    
                    
                    
                    
                    className="inline-flex text-status-ready"
                  >
                    <AppIcon icon={CheckmarkCircle02Icon} size={14} />
                  </span>
                ) : (
                  <span
                    key="pin-copy"
                    
                    
                    
                    
                    className="inline-flex"
                  >
                    <AppIcon icon={Copy01Icon} size={13} />
                  </span>
                )}
              
            </span>
          </button>

          <div className="flex -space-x-2 rtl:space-x-reverse">
            {session.diners.map((d) => (
              <AvatarDot
                key={d.id}
                avatarId={d.avatarId}
                name={d.name}
                mode={d.avatarStyle ?? "face"}
                imageUrl={d.avatarImageUrl}
                size="xs"
                className="ring-2 ring-background"
              />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="rounded-full text-xs font-bold active:scale-[0.97]"
            onClick={() => setQrSheetOpen(true)}
          >
            <AppIcon icon={QrCode01Icon} size={13} />
            <span>{isAr ? "كود QR" : "Table QR"}</span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="rounded-full text-xs font-bold active:scale-[0.97]"
            onClick={() => {
              void handleShareLink();
            }}
          >
            <AppIcon icon={Share08Icon} size={13} />
            <span>{isAr ? "مشاركة" : "Share"}</span>
          </Button>

          <Link
            to="/menu"
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              "rounded-full bg-primary/10 text-xs font-bold text-primary-ink hover:bg-primary/16 active:scale-[0.97]",
            )}
          >
            <AppIcon icon={Add01Icon} data-icon="inline-start" />
            <span>{isAr ? "أضف أطباق" : "Add Dishes"}</span>
          </Link>

          <LeaveTableControl
            tableNumber={session.tableNumber} isAr={isAr}
            hasTablemates={isMultiDiner} hasDishesInBag={myDishes.length > 0}
            onLeave={handleLeaveTable}
            onAnnounceAllLeft={announceTableLeaving}
            onCancelAllLeft={confirmStillAtTable}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          {/* 1. Current Shared Bag (Front and Center) */}
          <div className="rounded-[28px] bg-card p-5 shadow-card sm:p-6">
            <div className="mb-4 flex flex-wrap items-baseline gap-2.5">
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                {tablemateDishes.length > 0
                  ? isAr
                    ? "سلة الترابيزة الحالية"
                    : "Current Table Bag"
                  : isAr
                    ? "سلة الطلبات الحالية"
                    : "Current Order Bag"}
              </h2>
              {cart.length > 0 ? (
                <span className="text-sm font-normal text-muted-foreground tabular-price">
                  {formatDishCount(
                    cart.reduce((s, item) => s + item.quantity, 0),
                    isAr,
                  )}
                </span>
              ) : null}
            </div>

            {cart.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface-tint px-5 py-5">
                <div className="flex items-center gap-3.5">
                  <EmptySpotIcon variant="bag" className="size-10 shrink-0" />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-bold text-foreground">
                      {activeTableOrders.length > 0
                        ? isAr
                          ? "عايز تضيف جولة جديدة؟"
                          : "Ready for another round?"
                        : isAr
                          ? "السلة فاضية حاليا"
                          : "Your bag is empty"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {isAr
                        ? "اختار أطباقك من المنيو وهتتجمع هنا للترابيزة كلها."
                        : "Pick dishes from the menu to start building your table's check."}
                    </span>
                  </div>
                </div>
                <Link
                  to="/menu"
                  className={cn(
                    buttonVariants({ variant: "default", size: "sm" }),
                    "rounded-full font-bold",
                  )}
                >
                  <AppIcon icon={Add01Icon} data-icon="inline-start" />
                  <span>{isAr ? "تصفح المنيو" : "Browse Menu"}</span>
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                <CartUnavailableBanner
                  unavailableCount={cartAvailability.unavailableItems.length}
                  ownedUnavailableLineIds={ownedUnavailableLineIds}
                  onRemoveOwned={(ids) => {
                    for (const id of ids) {
                      removeCartLine(id);
                    }
                    toast.add({
                      type: "info",
                      title: isAr
                        ? "تم حذف الأصناف غير المتاحة"
                        : "Removed unavailable items",
                    });
                  }}
                  isAr={isAr}
                />
                {/* Section 1: Your Dishes */}
                <div className="flex flex-col gap-2.5">
                  {tablemateDishes.length > 0 ? (
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-bold tracking-tight text-foreground">
                        {isAr ? "أطباقك" : "Your Dishes"}
                      </span>
                      <span className="text-xs font-normal text-muted-foreground tabular-price">
                        {myDishes.reduce((s, item) => s + item.quantity, 0)}
                      </span>
                    </div>
                  ) : null}

                  {myDishes.length === 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-tint px-4 py-3 text-xs text-muted-foreground">
                      <span>
                        {isAr
                          ? "لسه ما ضفتش أطباق باسمك على الترابيزة."
                          : "You have not added any dishes under your name yet."}
                      </span>
                      <Link
                        to="/menu"
                        className="font-bold text-primary-ink hover:underline"
                      >
                        {isAr ? "أضف من المنيو" : "Add from Menu"}
                      </Link>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      
                        {myDishes.map((item) => {
                          const ownerDiner = session.diners.find(
                            (d) => d.id === item.ownerDinerId,
                          );
                          return (
                            <div
                              key={item.lineId}
                              
                              
                              
                              
                            >
                              <TableDishRow
                                footer={backendMode !== "local" && item.removalRequest ? <BagLineRemoval item={item} isMine isAr={isAr} /> : undefined}
                                item={item}
                                ownerAvatarStyle={
                                  ownerDiner?.avatarStyle ??
                                  account?.avatarStyle
                                }
                                ownerAvatarImageUrl={
                                  ownerDiner?.avatarImageUrl ??
                                  account?.avatarImageUrl
                                }
                                isMine
                                isUnavailable={cartAvailability.unavailableLineIds.has(item.lineId)}
                                isAr={isAr}
                                locale={locale}
                                seatedCount={seatedCount}
                                isConfirmingDelete={
                                  confirmDeleteLineId === item.lineId
                                }
                                onUpdateQty={updateCartQty}
                                onRequestDelete={setConfirmDeleteLineId}
                                onCancelDelete={() =>
                                  setConfirmDeleteLineId(null)
                                }
                                onConfirmDelete={(lineId) => {
                                  removeCartLine(lineId);
                                  setConfirmDeleteLineId(null);
                                  toast.add({
                                    type: "info",
                                    title: isAr
                                      ? `تم حذف "${item.nameAr}"`
                                      : `Removed "${item.nameEn}"`,
                                  });
                                }}
                                onDuplicateForMe={handleDuplicateForMe}
                              />
                            </div>
                          );
                        })}
                      
                    </div>
                  )}
                </div>

                {/* Section 2: Tablemates' Dishes */}
                {tablemateDishes.length > 0 ? (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-bold tracking-tight text-muted-foreground">
                        {isAr ? "أطباق صحابك على الترابيزة" : "Tablemates' Dishes"}
                      </span>
                      <span className="text-xs font-normal text-muted-foreground tabular-price">
                        {tablemateDishes.reduce(
                          (s, item) => s + item.quantity,
                          0,
                        )}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      
                        {tablemateDishes.map((item) => {
                          const ownerDiner = session.diners.find(
                            (d) => d.id === item.ownerDinerId,
                          );
                          return (
                            <div
                              key={item.lineId}
                              
                              
                              
                              
                            >
                              <TableDishRow
                                footer={backendMode !== "local" ? <BagLineRemoval item={item} isMine={false} isAr={isAr} /> : undefined}
                                item={item}
                                ownerAvatarStyle={ownerDiner?.avatarStyle}
                                ownerAvatarImageUrl={ownerDiner?.avatarImageUrl}
                                isMine={false}
                                isUnavailable={cartAvailability.unavailableLineIds.has(item.lineId)}
                                isAr={isAr}
                                locale={locale}
                                seatedCount={seatedCount}
                                isConfirmingDelete={false}
                                onUpdateQty={updateCartQty}
                                onRequestDelete={setConfirmDeleteLineId}
                                onCancelDelete={() =>
                                  setConfirmDeleteLineId(null)
                                }
                                onConfirmDelete={removeCartLine}
                                onDuplicateForMe={handleDuplicateForMe}
                              />
                            </div>
                          );
                        })}
                      
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* 2. Seated Table Visual (Cleanly Below the Active Bag) */}
          <SeatedTableVisual
            tableNumber={session.tableNumber}
            seats={maxTableSeats}
            shape={activeFloorTable?.shape ?? "round"}
            zone={activeFloorTable?.zone}
            session={session}
            cart={cart}
            cartTotalPiasters={cartTotalPiasters}
            locale={locale}
          />
          <EmptySeatsNotice session={session} cart={cart} isAr={isAr} />
        </div>

        {/* Right Sticky Column (5 cols): Single Unified Check & Sent Orders Hub */}
        <div className="flex flex-col gap-5 lg:sticky lg:top-24 lg:col-span-5 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain">
          {cart.length > 0 || activeTableOrders.length === 0 ? (
            <PaperReceiptCard>
              <div className="flex items-center justify-between gap-2 pb-4">
                <h2 className="text-lg font-bold tracking-tight text-foreground">
                  {isAr
                    ? `فاتورة ترابيزة ${session.tableNumber}`
                    : `Table ${session.tableNumber} Check`}
                </h2>
                <AppIcon
                  icon={Invoice02Icon}
                  size={20}
                  className="shrink-0 text-muted-foreground"
                />
              </div>

              {cart.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface-tint px-4 py-6 text-center">
                  <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                    {isMultiDiner
                      ? isAr
                        ? "أول ما تضيف أطباقك، الفاتورة وتقسيم الحساب هيظهروا هنا."
                        : "Your live check and split options will appear here once dishes are added."
                      : isAr
                        ? "أول ما تضيف أطباقك، الفاتورة والدفع هيظهروا هنا."
                        : "Your check and checkout options will appear here once dishes are added."}
                  </p>
                </div>
              ) : (
              <>
                {/* Itemized Subtotal / 12% Service / 14% VAT (hideTotalRow when paying full check to avoid duplicate totals) */}
                <CairoCheckSummaryRows
                  breakdown={baseCheckBreakdown}
                  locale={locale}
                  hideTotalRow={effectiveSplitMode === "full"}
                />

                {perkEarnedByThisOrder ? (
                  <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-status-ready-bg px-3 py-2 text-xs">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-normal text-foreground">
                      <AppIcon
                        icon={GiftIcon}
                        size={14}
                        className="shrink-0 text-status-ready"
                      />
                      <span className="truncate">
                        {isAr
                          ? `${perkCountLabel}${tablePerk?.dishNameAr ?? ""} هدية للترابيزة`
                          : `${perkCountLabel ? `${perkCountLabel}free` : "Free"} ${tablePerk?.dishNameEn ?? ""} for the table`}
                      </span>
                    </span>
                    <span className="shrink-0 font-bold text-status-ready">
                      {isAr ? "هدية" : "Free"}
                    </span>
                  </div>
                ) : null}

                {/* Optional Saved Allergy Alert (Never Truncated) */}
                {savedDietaryNote ? (
                  <div className="mb-3 flex items-start gap-2 rounded-2xl bg-primary/10 px-3 py-2 text-xs text-primary-ink dark:text-primary">
                    <AppIcon
                      icon={Alert02Icon}
                      size={14}
                      className="mt-0.5 shrink-0 text-primary-ink dark:text-primary"
                    />
                    <span className="min-w-0 break-words font-normal">
                      {isAr ? "تنبيه للمطبخ: " : "Kitchen alert: "}
                      {savedDietaryNote}
                    </span>
                  </div>
                ) : null}

                {/* Multi-Diner Split Selector (ONLY shown when 2+ diners are seated) */}
                {isMultiDiner ? (
                  <div className="flex flex-col gap-3 pt-4 pb-1">
                    <span className="text-xs font-bold text-foreground">
                      {isAr ? "تقسيم الحساب" : "Split Check"}
                    </span>
                    <div
                      role="group"
                      aria-label={isAr ? "طريقة تقسيم الحساب" : "Split check mode"}
                      className="grid w-full grid-cols-3 gap-1 rounded-full bg-surface-tint p-1"
                    >
                      {SPLIT_MODE_OPTIONS.map((option) => {
                        const active = effectiveSplitMode === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setSplitMode(option.id);
                              setTipPiasters(0);
                            }}
                            className={cn(
                              "relative flex min-h-8 items-center justify-center rounded-full px-2 py-1.5 text-center text-xs font-bold leading-tight transition-colors duration-150",
                              active
                                ? "text-foreground"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {active ? (
                              <span
                                
                                
                                className="absolute inset-0 rounded-full bg-raised shadow-xs dark:ring-1 dark:ring-white/12"
                              />
                            ) : null}
                            <span className="relative z-10">
                              {isAr ? option.labelAr : option.labelEn}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {effectiveSplitMode === "split" ? (
                      <div className="flex flex-col gap-1.5 rounded-2xl bg-surface-tint px-3.5 py-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                            <AppIcon icon={UserGroupIcon} size={14} />
                            <span>
                              {isAr
                                ? `مقسومة بالتساوي على ${effectiveDiners} جالسين`
                                : `Locked to ${effectiveDiners} seated diners`}
                            </span>
                          </span>
                          <span className="text-xs font-bold text-primary-ink tabular-price">
                            1/{effectiveDiners}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {isAr
                            ? "المطبخ يبدأ التحضير فور دفع كل الحصص (وأي حد يقدر يغطي نصيب صاحبه لو الكارت وقف)."
                            : "Kitchen fires automatically once all shares clear (anyone can cover a friend's share if a card fails)."}
                        </p>
                      </div>
                    ) : null}

                    {effectiveSplitMode === "mine" && tablemateDishes.length > 0 ? (
                      <PayForChips
                        session={session}
                        cart={cart}
                        account={account}
                        isAr={isAr}
                        locale={locale}
                        payForDinerId={payForDinerId}
                        onPickStaffTarget={setPayForDinerId}
                        coverDinerIds={coverDinerIds}
                        onToggleCover={(id) =>
                          setCoverDinerIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
                        }
                      />
                    ) : null}

                    {/* Your Share Callout (Multi-diner) */}
                    <div className="flex items-baseline justify-between gap-3 rounded-2xl bg-surface-tint px-4 py-3.5">
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-xs font-bold text-foreground">
                          {effectiveSplitMode === "mine"
                            ? isAr
                              ? `أطباق ${targetPayerDiner?.name ?? activeName}`
                              : `${targetPayerDiner?.name ?? activeName}'s Dishes`
                            : effectiveSplitMode === "full"
                              ? isAr
                                ? "المطلوب دفعه (الفاتورة كاملة)"
                                : "Your Share (Full Check)"
                              : isAr
                                ? `نصيب الفرد (÷ ${effectiveDiners})`
                                : `Your Share (÷ ${effectiveDiners})`}
                        </span>
                        {effectiveSplitMode === "mine" ? (
                          <span className="text-xs text-muted-foreground">
                            {isAr
                              ? "يدخل المطبخ فورا ولا يمسح أطباق صحابك"
                              : "Fires your dishes only, leaves friends' bag intact"}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-baseline gap-1 text-2xl font-bold text-primary-ink">
                        <bdi dir="ltr" className="tabular-price">
                          {(baseSharePiasters / 100).toLocaleString("en-EG")}
                        </bdi>
                        <span className="text-xs font-bold text-muted-foreground">
                          {isAr ? "ج.م" : "EGP"}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Solo Diner Clean Total Callout (Zero Split / Share UI) */
                  <div className="pt-3 pb-1">
                    <div className="flex items-baseline justify-between gap-3 rounded-2xl bg-surface-tint px-4 py-3.5">
                      <span className="text-xs font-bold text-foreground">
                        {isAr ? "الإجمالي المطلوب" : "Total Due"}
                      </span>

                      <div className="flex shrink-0 items-baseline gap-1 text-2xl font-bold text-primary-ink">
                        <bdi dir="ltr" className="tabular-price">
                          {(baseSharePiasters / 100).toLocaleString("en-EG")}
                        </bdi>
                        <span className="text-xs font-bold text-muted-foreground">
                          {isAr ? "ج.م" : "EGP"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Single Pay-First Checkout Action (with 0-EGP Guard) */}
                <div className="flex flex-col gap-2.5 pt-4">
                  {isZeroMineShare ? (
                    <p
                      role="status"
                      className="rounded-2xl bg-primary/10 px-3 py-2 text-xs font-normal text-primary-ink dark:text-primary"
                    >
                      {isAr
                        ? "أضف طبق باسمك أو اختار دفع فاتورة الترابيزة أو أطباق صاحبك."
                        : "Add a dish for yourself, or choose Full Check / a friend's dishes above."}
                    </p>
                  ) : null}

                  {checkoutHasUnavailable ? (
                    <p role="alert" className="rounded-2xl bg-destructive/10 px-3 py-2 text-xs font-normal text-destructive">
                      {isAr
                        ? "احذف الأصناف غير المتاحة من السلة أولاً للمتابعة للدفع."
                        : "Remove sold-out items from the bag above before checking out."}
                    </p>
                  ) : checkoutAwaitsKeep ? (
                    <p role="status" className="rounded-2xl bg-primary/[0.08] px-3 py-2 text-xs font-normal text-foreground">
                      {isAr
                        ? "في طبق في السلة مستني صاحبه يقرر يخليه ولا يشيله (3 دقايق بالكتير)."
                        : "A dish in the bag is waiting on its owner to keep it or let it go (3 minutes at most)."}
                    </p>
                  ) : null}

                  <Button
                    type="button"
                    size="lg"
                    disabled={isZeroMineShare || checkoutHasUnavailable || checkoutAwaitsKeep}
                    onClick={() => setCheckoutDrawer("review")}
                    className="h-12 w-full rounded-full font-bold active:scale-[0.98]"
                  >
                    <span>
                      {checkoutHasUnavailable
                        ? isAr ? "أزل الأصناف غير المتاحة أولاً" : "Remove unavailable items"
                        : isAr ? "متابعة للدفع" : "Checkout"}
                    </span>
                    {!checkoutHasUnavailable ? <AppIcon icon={ArrowRight02Icon} data-icon="inline-end" mirrorInRtl /> : null}
                  </Button>
                </div>
              </>
              )}
            </PaperReceiptCard>
          ) : null}

          {/* Sent Kitchen Orders (Single Unified Location, Zero Duplication!) */}
          <TableSentOrdersCard
            orders={activeTableOrders}
            locale={locale}
            isAr={isAr}
          />
        </div>
      </div>

      {/* Focused 2-Step Smart Checkout Sheet */}
      <TablePaymentDrawer
        phase={checkoutDrawer}
        onPhaseChange={(phase) => { setCheckoutDrawer(phase); if (phase === "closed") { setSplitDinerIdsChoice(null); } }}
        tableNumber={session.tableNumber}
        locale={locale}
        splitSummaryLabel={splitSummaryLabel}
        splitMode={effectiveSplitMode}
        splitDiners={session.diners}
        splitDinerIds={chosenSplitIds}
        onSplitDinerIdsChange={setSplitDinerIdsChoice}
        splitBillTotalPiasters={baseCheckBreakdown.totalPiasters + tipPiasters}
        baseSharePiasters={baseSharePiasters}
        tipBasePiasters={
          effectiveSplitMode === "split"
            ? baseCheckBreakdown.totalPiasters
            : baseSharePiasters
        }
        paymentTotalPiasters={paymentSharePiasters}
        tipPiasters={tipPiasters}
        onTipPiastersChange={setTipPiasters}
        paymentChannel={paymentChannel}
        onChannelChange={setPaymentChannel}
        onConfirmPayAndSend={handleConfirmCheckout}
        submitting={checkoutSubmitting}
        hasUnavailableItems={checkoutHasUnavailable}
        awaitsKeep={checkoutAwaitsKeep || leftGuestDishes.unanswered}
        notice={leftGuestDishes.node}
        backendMode={backendMode}
        stripeEnabled={stripeEnabled}
        guestName={activeName}
        guestEmail={account?.email}
        sessionId={activeSessionId ?? undefined}
        sessionToken={authSessionToken ?? undefined}
        dinerId={dinerId}
        dinerToken={activeDinerToken ?? undefined}
        targetDinerId={
          effectiveSplitMode === "mine"
            ? (payForDinerId ?? dinerId)
            : undefined
        }
        allergyAlert={combinedAllergyAlert}
        stripeDishIds={stripeDishIds}
        stripeItems={stripeItems}
        onStripeSuccess={handleStripeCheckoutSuccess}
      />

      {/* Live Scannable Table Invite QR Drawer (Pre-fills PIN for Friends Across the Table) */}
      <TableInviteQrSheet
        open={qrSheetOpen}
        onOpenChange={setQrSheetOpen}
        tableNumber={session.tableNumber}
        pin={session.pin}
        isAr={isAr}
      />
    </div>
  );
}
