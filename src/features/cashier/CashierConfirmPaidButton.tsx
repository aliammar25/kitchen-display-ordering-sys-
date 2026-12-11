/** The cashier's "Confirm Paid & Fire" button, with the left-guest ask above it. */
import { useRef, useState } from "react";
import { AppIcon, CheckmarkCircle02Icon } from "@/components/icons";
import { ConfirmActionDialog } from "@/components/shared/ConfirmActionDialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { formatEgp } from "@/domain/money";
import type {
  CashierPendingHold,
  LeftGuestItem,
  RemoveLeftGuestItemArgs,
  RemoveLeftGuestItemResult,
} from "./CashierFeedBridge";

function leftItemKey(item: LeftGuestItem): string {
  return `${item.index}:${item.dishId}:${item.ownerDinerId}:${item.quantity}:${item.lineTotalPiasters}`;
}

export function CashierConfirmPaidButton(props: {
  readonly hold: CashierPendingHold;
  readonly isAr: boolean;
  readonly disabled: boolean;
  readonly onConfirmPayment: () => void;
  readonly onRemoveLeftGuestItem: (
    args: RemoveLeftGuestItemArgs,
  ) => Promise<RemoveLeftGuestItemResult>;
}) {
  const { hold, isAr } = props;
  const [kept, setKept] = useState<{ readonly total: number; readonly keys: ReadonlySet<string> }>(
    () => ({ total: hold.totalPiasters, keys: new Set() }),
  );
  const keptKeys = kept.total === hold.totalPiasters ? kept.keys : new Set<string>();
  const setKeptKeys = (next: (prev: ReadonlySet<string>) => ReadonlySet<string>) =>
    setKept({ total: hold.totalPiasters, keys: next(keptKeys) });
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const removingRef = useRef(false);
  const [askChargeOpen, setAskChargeOpen] = useState(false);

  const unanswered = (hold.leftGuestItems ?? []).filter(
    (item) => !keptKeys.has(leftItemKey(item)),
  );

  const keep = (item: LeftGuestItem) => {
    setKeptKeys((prev) => new Set(prev).add(leftItemKey(item)));
  };

  const remove = async (item: LeftGuestItem) => {
    if (removingRef.current) {
      return;
    }
    removingRef.current = true;
    const key = leftItemKey(item);
    setBusyKey(key);
    try {
      const res = await props.onRemoveLeftGuestItem({
        ticketCode: hold.id,
        itemIndex: item.index,
        expectedDishId: item.dishId,
        expectedOwnerDinerId: item.ownerDinerId,
        expectedQuantity: item.quantity,
        expectedLineTotalPiasters: item.lineTotalPiasters,
        expectedItemCount: hold.items.length,
      });
      if (!res.ok) {
        toast.add({
          type: "error",
          title: isAr ? res.errorAr : res.errorEn,
        });
      }
    } finally {
      removingRef.current = false;
      setBusyKey(null);
    }
  };

  const soldOutText = (item: LeftGuestItem): string =>
    isAr
      ? `خلص: ${item.quantity}× ${item.nameAr} (${formatEgp(item.lineTotalPiasters, "ar")}). قول للضيف وشيله.`
      : `Ran out: ${item.quantity}× ${item.nameEn} (${formatEgp(item.lineTotalPiasters, "en")}). Tell the guest and remove it.`;

  const handleConfirmClick = () => {
    const soldOut = unanswered.find((item) => item.reason === "sold_out");
    if (soldOut) {
      toast.add({ type: "error", title: soldOutText(soldOut) });
      return;
    }
    if (unanswered.length > 0) {
      setAskChargeOpen(true);
      return;
    }
    props.onConfirmPayment();
  };

  const chargeAnyway = () => {
    setAskChargeOpen(false);
    setKeptKeys(
      (prev) =>
        new Set([
          ...prev,
          ...(hold.leftGuestItems ?? [])
            .filter((item) => item.reason !== "sold_out")
            .map(leftItemKey),
        ]),
    );
    props.onConfirmPayment();
  };

  const ownerNames = [
    ...new Set(
      unanswered
        .filter((item) => item.reason !== "sold_out" && item.ownerName)
        .map((item) => item.ownerName),
    ),
  ];
  const namesText = ownerNames.join(isAr ? " و" : " and ");
  const hasSoldOut = unanswered.some((item) => item.reason === "sold_out");

  return (
    <>
      {unanswered.length > 0 ? (
        <section
          aria-label={
            isAr
              ? hasSoldOut
                ? "أطباق خلصت أو ضيوف مشيوا قبل الدفع"
                : "أطباق ضيوف مشيوا قبل الدفع"
              : hasSoldOut
                ? "Dishes that ran out or whose guest left"
                : "Dishes from guests who left"
          }
          className="flex flex-col gap-2 rounded-2xl bg-primary/[0.08] p-3.5 text-xs"
        >
          {unanswered.map((item) => (
            <div
              key={leftItemKey(item)}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <p className="min-w-0 text-foreground">
                {item.reason === "sold_out" ? (
                  isAr ? (
                    <>
                      خلص:{" "}
                      <span className="font-bold tabular-price">
                        {item.quantity}× <bdi>{item.nameAr}</bdi>
                      </span>{" "}
                      (<bdi dir="ltr" className="tabular-price">{formatEgp(item.lineTotalPiasters, "ar")}</bdi>).
                      قول للضيف وشيله.
                    </>
                  ) : (
                    <>
                      Ran out:{" "}
                      <span className="font-bold tabular-price">
                        {item.quantity}× <bdi>{item.nameEn}</bdi>
                      </span>{" "}
                      (<bdi dir="ltr" className="tabular-price">{formatEgp(item.lineTotalPiasters, "en")}</bdi>).
                      Tell the guest and remove it.
                    </>
                  )
                ) : isAr ? (
                  <>
                    <bdi>{item.ownerName}</bdi> مشي قبل ما يدفع:{" "}
                    <span className="font-bold tabular-price">
                      {item.quantity}× <bdi>{item.nameAr}</bdi>
                    </span>{" "}
                    (<bdi dir="ltr" className="tabular-price">{formatEgp(item.lineTotalPiasters, "ar")}</bdi>).
                    اسأل الضيف: نخليه ولا نشيله؟
                  </>
                ) : (
                  <>
                    <bdi>{item.ownerName}</bdi> left before paying:{" "}
                    <span className="font-bold tabular-price">
                      {item.quantity}× <bdi>{item.nameEn}</bdi>
                    </span>{" "}
                    (<bdi dir="ltr" className="tabular-price">{formatEgp(item.lineTotalPiasters, "en")}</bdi>).
                    Ask the guest: keep it or remove it?
                  </>
                )}
              </p>
              <div className="flex shrink-0 gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={busyKey !== null}
                  onClick={() => void remove(item)}
                  className="h-7 rounded-full bg-destructive/10 px-3 font-bold text-destructive hover:bg-destructive/15"
                >
                  {isAr ? "شيله" : "Remove"}
                </Button>
                {item.reason === "sold_out" ? null : (
                  <Button
                    type="button"
                    size="xs"
                    disabled={busyKey !== null}
                    onClick={() => keep(item)}
                    className="h-7 rounded-full px-3 font-bold"
                  >
                    {isAr ? "خليه" : "Keep"}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <Button
        type="button"
        size="lg"
        disabled={props.disabled}
        onClick={handleConfirmClick}
        className="h-10 w-full rounded-full bg-status-ready text-xs font-bold text-white hover:bg-status-ready/90"
      >
        <AppIcon icon={CheckmarkCircle02Icon} size={15} data-icon="inline-start" />
        <span>{isAr ? "تأكيد الدفع وإرسال للمطبخ" : "Confirm Paid & Fire"}</span>
      </Button>

      <ConfirmActionDialog
        open={askChargeOpen}
        onOpenChange={setAskChargeOpen}
        tone="warning"
        title={isAr ? "أطباق لسه على الحساب" : "Dishes still on the bill"}
        description={
          isAr
            ? `أطباق ${namesText} لسه على الحساب. نحاسبهم؟`
            : `${namesText}'s dishes are still on the bill. Charge them?`
        }
        confirmLabel={isAr ? "حاسبهم" : "Charge them"}
        cancelLabel={isAr ? "ارجع" : "Go back"}
        onConfirm={chargeAnyway}
      />
    </>
  );
}
