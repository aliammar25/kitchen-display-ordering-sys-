/** A "split equally" order waiting for its last shares. Everyone at the table sees who has paid, and for a share still open (a dead phone, or someone who stepped away) can pay it for them or take that guest's dishes out. Taking someone else's dishes out is asked first: they have 3 minutes to keep them. Also shows card refunds after a change. */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { KitchenOrder, TableSessionState } from "@/app/store/store-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { OrderSplitShare } from "@/domain/contracts";
import { formatEgp } from "@/domain/money";
import { formatUtcMsToCairoTimeLabel } from "@/domain/reservation-time";
import { cn } from "@/lib/utils";
import { formatCountdown, useSecondsLeft, useSplitActions } from "./use-split-actions";

/** The 20-minute pay-by gets a reminder with 10 minutes left (server: UNPAID_HOLD_TIMEOUT_MS). */
const REMINDER_SECONDS = 10 * 60;
/** Card payments start at EGP 30 (server: MIN_STRIPE_EGP_PIASTERS); a smaller share is paid with the rest. */
const CARD_MIN_PIASTERS = 3000;

function isWaiting(order: KitchenOrder): boolean {
  return order.status === "new" && order.paymentStatus !== "paid" && (order.splitShares?.length ?? 0) > 0;
}

export function WaitingSplitOrders(props: {
  readonly orders: ReadonlyArray<KitchenOrder>;
  readonly session: TableSessionState;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
}) {
  const me = props.session.diners.find((d) => d.isYou)?.id;
  const waiting = props.orders.filter(isWaiting);
  const myRefunds = props.orders.flatMap((order) =>
    order.status === "cancelled" || order.status === "served"
      ? []
      : (order.splitShares ?? [])
          .filter(
            (s) =>
              s.dinerId === me &&
              (s.refundPiasters ?? 0) > 0 &&
              s.holdStatus !== "held" &&
              s.holdStatus !== "capturing",
          )
          .map((share) => ({ orderId: order.id, share })),
  );
  if (waiting.length === 0 && myRefunds.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-3">
      {waiting.map((order) => (
        <WaitingSplitCard key={order.id} order={order} me={me} isAr={props.isAr} locale={props.locale} />
      ))}
      {myRefunds.map(({ orderId, share }) => (
        <p key={`${orderId}-${share.dinerId}`} className="rounded-2xl bg-status-ready/10 px-4 py-3 text-xs text-foreground">
          <RefundNote share={share} isAr={props.isAr} locale={props.locale} />
        </p>
      ))}
    </div>
  );
}

function RefundNote(props: { readonly share: OrderSplitShare; readonly isAr: boolean; readonly locale: "en" | "ar" }) {
  const amount = <bdi dir="ltr" className="font-bold tabular-price">{formatEgp(props.share.refundPiasters ?? 0, props.locale)}</bdi>;
  return props.isAr
    ? <>{amount} راجعين على كارتك، ممكن ياخدوا كام يوم لحد ما يظهروا.</>
    : <>{amount} is going back to your card. It can take a few days to show.</>;
}

function WaitingSplitCard(props: {
  readonly order: KitchenOrder;
  readonly me: string | undefined;
  readonly isAr: boolean;
  readonly locale: "en" | "ar";
}) {
  const { order, me, isAr, locale } = props;
  const actions = useSplitActions();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const payLeft = useSecondsLeft(order.payByMs);
  const removal = order.dishRemoval;
  const removalLeft = useSecondsLeft(removal?.keptAtMs === undefined ? removal?.deadlineMs : undefined);
  const shares = order.splitShares ?? [];
  const label = (s: OrderSplitShare) =>
    s.restOfBill ? (isAr ? "باقي الحساب" : "Rest of the bill") : s.dinerId === me ? (isAr ? "انت" : "You") : s.dinerName;

  const takeOut = async (share: OrderSplitShare) => {
    setBusy(true);
    setConfirmId(null);
    const res = await actions.takeOutDishes(order.id, share.dinerId);
    setBusy(false);
    const own = share.dinerId === me;
    if (res.ok) {
      toast.add({
        type: "info",
        title: own
          ? isAr ? "أطباقك اتشالت من الطلب" : "Your dishes were taken out"
          : res.deadlineMs === null
            ? isAr ? `أطباق ${share.dinerName} اتشالت` : `${share.dinerName}'s dishes were taken out`
            : isAr ? `سألنا ${share.dinerName}` : `We asked ${share.dinerName}`,
        description: own || res.deadlineMs === null
          ? isAr ? "الحساب اتقسم تاني على الباقيين." : "The bill was split again among everyone else."
          : isAr
            ? "لو ماردش في 3 دقايق، أطباقه هتتشال والحساب يتقسم تاني."
            : "If they don't answer in 3 minutes, their dishes come out and the bill is split again.",
      });
      return;
    }
    toast.add({
      type: "error",
      title:
        res.reason === "share_paid"
          ? isAr ? `${share.dinerName} دفع خلاص، فأطباقه هتفضل` : `${share.dinerName} already paid, so their dishes stay`
          : res.reason === "already_asked"
            ? isAr ? "في سؤال مستني الرد بالفعل" : "Someone already asked; waiting for an answer"
            : res.reason === "just_kept"
              ? isAr ? `${share.dinerName} قال إنه عايز أطباقه. اتكلموا على الترابيزة.` : `${share.dinerName} chose to keep their dishes. Talk it over at the table.`
              : isAr ? "مقدرناش نشيل الأطباق. جرب تاني." : "Couldn't take the dishes out. Try again.",
    });
  };

  const keep = async () => {
    setBusy(true);
    const res = await actions.keepMyDishes(order.id);
    setBusy(false);
    if (!res.ok) {
      toast.add({ type: "error", title: isAr ? "مقدرناش نحفظ أطباقك. جرب تاني." : "Couldn't keep your dishes. Try again." });
    }
  };

  const payLink = (dinerId: string, text: string) => {
    const small = (shares.find((s) => s.dinerId === dinerId)?.amountPiasters ?? 0) < CARD_MIN_PIASTERS;
    return (
      <Link
        to="/track/$orderId"
        params={{ orderId: order.id }}
        search={small ? {} : { pay: dinerId }}
        className={cn(buttonVariants({ size: "xs" }), "h-7 rounded-full px-3 text-xs font-bold")}
      >
        {small ? (isAr ? "ادفعها مع الباقي" : "Pay it with the rest") : text}
      </Link>
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-[24px] bg-card p-5 shadow-card">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-bold text-foreground">
          {isAr ? "الطلب مستني الدفع" : "This order is waiting for payment"}
        </h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isAr ? "المطبخ هيبدأ أول ما كل الحصص تتدفع." : "The kitchen starts once every share is paid."}
          {order.payByMs ? (
            <>
              {" "}
              {isAr ? "لو ماتدفعش لحد " : "If it isn't paid by "}
              <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(order.payByMs, isAr)}</bdi>
              {isAr
                ? "، هيتلغي وأي حجز على الكارت هيتفك بدون أي خصم."
                : ", it's cancelled and any card holds are released — no charge."}
            </>
          ) : null}
        </p>
        {order.payByMs && payLeft > 0 && payLeft <= REMINDER_SECONDS ? (
          <p role="alert" className="text-xs font-bold text-primary-ink">
            {isAr ? "فاضل " : "Only "}
            <bdi dir="ltr" className="tabular-price">{formatCountdown(payLeft)}</bdi>
            {isAr ? " عشان تدفعوا الباقي." : " left to pay the rest."}
          </p>
        ) : null}
      </div>

      {removal && removal.targetDinerId === me && removalLeft > 0 ? (
        <div role="alert" className="flex flex-col gap-2 rounded-2xl bg-primary/[0.08] p-3 text-xs">
          <p className="text-foreground">
            {isAr
              ? `${removal.requestedByName} عايز يشيل أطباقك من الطلب. لو عايزها خليها، وإلا هتتشال بعد `
              : `${removal.requestedByName} asked to take your dishes out of this order. Keep them, or they come out in `}
            <bdi dir="ltr" className="font-bold tabular-price">{formatCountdown(removalLeft)}</bdi>
            {isAr ? "." : "."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="xs" disabled={busy} onClick={() => void keep()} className="h-7 rounded-full px-3 text-xs font-bold">
              {isAr ? "خلّي أطباقي" : "Keep my dishes"}
            </Button>
            {me ? payLink(me, isAr ? "ادفع حصتي" : "Pay my share") : null}
          </div>
        </div>
      ) : null}

      <ul className="flex flex-col gap-2">
        {shares.map((share, index) => {
          const asked = removal?.targetDinerId === share.dinerId && removalLeft > 0;
          const confirming = confirmId === share.dinerId;
          const own = share.dinerId === me;
          return (
            <li key={`${share.dinerId}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-tint px-3 py-2.5 text-xs">
              <span className="font-bold text-foreground">
                {label(share)} ·{" "}
                <bdi dir="ltr" className="tabular-price">
                  {formatEgp(share.paid ? share.amountPiasters - (share.refundPiasters ?? 0) : share.amountPiasters, locale)}
                </bdi>
              </span>
              {share.paid ? (
                <span className="font-bold text-status-ready">
                  {share.holdStatus === "held" || share.holdStatus === "capturing"
                    ? isAr
                      ? "تم حجز المبلغ"
                      : "Card held"
                    : isAr
                      ? "اتدفع"
                      : "Paid"}
                </span>
              ) : asked ? (
                <span className="text-muted-foreground">
                  {isAr ? `مستنيين رد ${share.dinerName} · ` : `Waiting for ${share.dinerName} · `}
                  <bdi dir="ltr" className="tabular-price">{formatCountdown(removalLeft)}</bdi>
                </span>
              ) : (
                <span className="flex flex-wrap items-center gap-1.5">
                  {payLink(
                    share.dinerId,
                    own ? (isAr ? "ادفع حصتي" : "Pay my share")
                      : share.restOfBill ? (isAr ? "ادفعه" : "Pay it")
                        : isAr ? `ادفع عن ${share.dinerName}` : `Pay for ${share.dinerName}`,
                  )}
                  {share.restOfBill ? null : (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => (confirming ? void takeOut(share) : setConfirmId(share.dinerId))}
                      className={cn(
                        "h-7 rounded-full px-3 text-xs font-bold",
                        confirming ? "bg-destructive/10 text-destructive" : "bg-card text-muted-foreground",
                      )}
                    >
                      {confirming
                        ? isAr ? "متأكد؟ شيلها" : "Sure? Take them out"
                        : own
                          ? isAr ? "شيل أطباقي" : "Cancel my dishes"
                          : isAr ? `شيل أطباق ${share.dinerName}` : `Cancel ${share.dinerName}'s dishes`}
                    </Button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {isAr
          ? "المبلغ بيتحجز على الكارت بس ويتخصم أول ما كل الحصص تكتمل. شيل أطباق حد بيشيل أطباقه هو بس، والحساب يتقسم تاني بالتساوي على الباقيين. الدفع بالكارت من 30 جنيه، فالحصة الأصغر تتدفع مع الباقي أو عند الكاشير."
          : "Cards are only held until every share is in — nothing is charged if the split is cancelled. Cancelling someone's dishes removes only theirs and splits the rest equally. Card payments start at EGP 30, so a smaller share is paid with the rest or at the cashier."}
      </p>
    </div>
  );
}
