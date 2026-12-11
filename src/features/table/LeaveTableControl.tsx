/** "Leave Table" with its confirm step. When others are seated it also offers "We've all left": the table frees in five minutes unless someone still seated answers "We're still here", so a party that walks out does not hold the table. */
import { useState } from "react";
import type { AnnounceLeavingResult } from "@/app/store/types";
import { AppIcon, Logout01Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { UnpaidShareOutcome } from "@/features/table/leave-table-feedback";

export function LeaveTableControl(props: {
  readonly tableNumber: string;
  readonly isAr: boolean;
  /** Others are seated, so "We've all left" means something beyond leaving alone. */
  readonly hasTablemates: boolean;
  /** Leaving takes this guest's unsent dishes out of the shared bag: say so first. */
  readonly hasDishesInBag?: boolean;
  /** True when left; an unpaid split share is asked about here before leaving. */
  readonly onLeave: (opts?: { readonly takeOutMyDishes?: boolean }) => Promise<boolean | UnpaidShareOutcome>;
  readonly onAnnounceAllLeft?: () => Promise<AnnounceLeavingResult>;
  /** Withdraws the announcement ("We're still here") if this guest could not leave. */
  readonly onCancelAllLeft?: () => Promise<boolean>;
}) {
  const { tableNumber, isAr, hasTablemates } = props;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unpaidShare, setUnpaidShare] = useState<UnpaidShareOutcome | null>(null);
  const offerAllLeft = hasTablemates && props.onAnnounceAllLeft !== undefined;

  const run = (action: () => Promise<boolean | UnpaidShareOutcome>) => {
    setBusy(true);
    void action()
      .then((done) => {
        if (done === true) {
          setOpen(false);
          setUnpaidShare(null);
        } else if (done !== false) {
          setUnpaidShare(done);
        }
      })
      .finally(() => setBusy(false));
  };
  const close = () => {
    setOpen(false);
    setUnpaidShare(null);
  };

  const announceAllLeft = async (): Promise<boolean | UnpaidShareOutcome> => {
    const res = await props.onAnnounceAllLeft!();
    if (!res.ok) {
      const blockedByFood = res.reason === "order_open";
      toast.add({
        type: "error",
        title: blockedByFood
          ? isAr ? "فيه طلب لسه مخلصش" : "An order isn't finished yet"
          : isAr ? "مقدرناش نقفل الترابيزة" : "Couldn't close the table",
        description: blockedByFood
          ? isAr
            ? "يا إما أكل لسه جاي، يا إما طلب مستني الدفع. ادفعوه أو شيلوا الأطباق، أو كلموا الكاشير."
            : "Either food is on its way, or an order is waiting for payment. Pay it or take the dishes out, or ask the cashier."
          : isAr ? "حاول تاني بعد لحظة." : "Please try again in a moment.",
      });
      return false;
    }
    const left = await props.onLeave();
    if (left !== true) {
      await props.onCancelAllLeft?.();
    }
    return left;
  };

  return (
    <>
      {open ? (
        <div
          key="leave-confirm"
          
          
          
          
          role="group"
          aria-live="polite"
          aria-label={isAr ? "تأكيد مغادرة الترابيزة" : "Confirm leaving the table"}
          className="flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl bg-destructive/10 px-3 py-1.5 text-xs"
        >
          {unpaidShare?.lastGuest ? (
            <>
              <span className="font-bold text-destructive">
                {isAr
                  ? "انت آخر واحد على الترابيزة والطلب لسه مستني الدفع. لو مشيت، الطلب هيتلغي واللي دفع هترجعله فلوسه على الكارت."
                  : "You're the last one at the table and the order is still waiting for payment. If you leave, it's cancelled and anyone who paid gets their money back on their card."}
              </span>
              <Button
                type="button"
                variant="destructive"
                size="xs"
                className="rounded-full font-bold"
                disabled={busy}
                onClick={() => run(() => props.onLeave({ takeOutMyDishes: true }))}
              >
                {isAr ? "ألغي الطلب وامشي" : "Cancel the order & leave"}
              </Button>
            </>
          ) : unpaidShare !== null ? (
            <>
              <span className="font-bold text-destructive">
                {isAr
                  ? "حصتك في طلب الترابيزة لسه مادفعتهاش. لو مشيت، أطباقك هتتشال من الطلب والحساب يتقسم تاني بالتساوي على الباقيين."
                  : "Your share in the table's order isn't paid. If you leave, your dishes come out of the order and the bill is split again equally among the others."}
              </span>
              <Button
                type="button"
                variant="destructive"
                size="xs"
                className="rounded-full font-bold"
                disabled={busy}
                onClick={() => run(() => props.onLeave({ takeOutMyDishes: true }))}
              >
                {isAr ? "شيل أطباقي وامشي" : "Take my dishes out & leave"}
              </Button>
            </>
          ) : (
          <>
          <span className="font-bold text-destructive">
            {offerAllLeft
              ? isAr
                ? `مغادرة ترابيزة ${tableNumber}؟ لو كلكم مشيتوا، اختار "كلنا مشينا".`
                : `Leave Table ${tableNumber}? If everyone has gone, choose "We've all left".`
              : isAr
                ? `مغادرة ترابيزة ${tableNumber}؟ تقدر تختار غيرها في أي وقت.`
                : `Leave Table ${tableNumber}? Pick another table anytime.`}
            {props.hasDishesInBag
              ? isAr
                ? " أطباقك هتفضل في السلة. لما حد يدفع، هيتسأل يخلي كل طبق ولا يشيله."
                : " Your dishes stay in the bag. When someone pays, they will be asked to keep or remove each dish."
              : null}
          </span>
          {offerAllLeft ? (
            <Button
              type="button"
              variant="destructive"
              size="xs"
              className="rounded-full font-bold"
              disabled={busy}
              onClick={() => run(announceAllLeft)}
            >
              {isAr ? "كلنا مشينا" : "We've all left"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant={offerAllLeft ? "outline" : "destructive"}
            size="xs"
            className="rounded-full font-bold"
            disabled={busy}
            onClick={() => run(props.onLeave)}
          >
            {offerAllLeft ? (isAr ? "أنا بس" : "Just me") : isAr ? "مغادرة" : "Leave"}
          </Button>
          </>
          )}
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="rounded-full"
            disabled={busy}
            onClick={close}
          >
            {isAr ? "خليك" : "Stay"}
          </Button>
        </div>
      ) : (
        <div
          key="leave-trigger"
          
          
          
          
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="rounded-full text-xs font-bold text-muted-foreground hover:text-foreground active:scale-[0.97]"
            onClick={() => setOpen(true)}
          >
            <AppIcon icon={Logout01Icon} data-icon="inline-start" />
            <span>{isAr ? "مغادرة الترابيزة" : "Leave Table"}</span>
          </Button>
        </div>
      )}
    </>
  );
}
