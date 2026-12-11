/** Asking to take a tablemate's dish out of the shared bag (their phone died, or they left it there). The owner sees "Keep it" with a 3-minute countdown; with no answer it goes. */
import { useState } from "react";
import type { SharedCartItem } from "@/app/store/store-context";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { formatCountdown, useSecondsLeft, useSplitActions } from "./use-split-actions";

export function BagLineRemoval(props: {
  readonly item: SharedCartItem;
  readonly isMine: boolean;
  readonly isAr: boolean;
}) {
  const { item, isMine, isAr } = props;
  const actions = useSplitActions();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = item.removalRequest;
  const left = useSecondsLeft(request?.keptAtMs === undefined ? request?.deadlineMs : undefined);
  const countdown = <bdi dir="ltr" className="font-bold tabular-price">{formatCountdown(left)}</bdi>;

  if (request && left > 0) {
    if (!isMine) {
      return (
        <p className="text-xs text-muted-foreground">
          {isAr ? `هيتشال بعد ` : "Removed in "}
          {countdown}
          {isAr ? ` لو ${item.ownerName} ماخلّاهوش.` : ` unless ${item.ownerName} keeps it.`}
        </p>
      );
    }
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-primary/[0.08] px-3 py-2 text-xs">
        <span className="text-foreground">
          {isAr ? `${request.requestedByName} عايز يشيل الطبق ده. هيتشال بعد ` : `${request.requestedByName} asked to remove this. It goes in `}
          {countdown}
          {isAr ? " لو ماخلّيتوش." : " unless you keep it."}
        </span>
        <Button
          type="button"
          size="xs"
          disabled={busy}
          className="h-7 rounded-full px-3 text-xs font-bold"
          onClick={async () => {
            setBusy(true);
            const res = await actions.keepBagLine(item.lineId);
            setBusy(false);
            if (!res.ok) {
              toast.add({
                type: "error",
                title: res.reason === "payment_in_progress"
                  ? isAr ? "في حد بيدفع الحساب دلوقتي" : "A tablemate is paying right now"
                  : isAr ? "مقدرناش نحفظه. جرب تاني." : "Couldn't keep it. Try again.",
              });
            }
          }}
        >
          {isAr ? "خلّيه" : "Keep it"}
        </Button>
      </div>
    );
  }
  if (isMine) {
    return null;
  }

  const ask = async () => {
    setBusy(true);
    setConfirming(false);
    const res = await actions.askToRemoveBagLine(item.lineId);
    setBusy(false);
    toast.add(
      res.ok
        ? {
            type: "info",
            title: res.deadlineMs === null
              ? isAr ? "الطبق اتشال" : "Removed from the bag"
              : isAr ? `سألنا ${item.ownerName}` : `We asked ${item.ownerName}`,
            description: res.deadlineMs === null
              ? isAr ? `${item.ownerName} مش قاعد على الترابيزة.` : `${item.ownerName} is no longer at the table.`
              : isAr ? "لو ماردش في 3 دقايق، الطبق هيتشال." : "If they don't answer in 3 minutes, it's removed.",
          }
        : {
            type: "error",
            title: res.reason === "already_asked"
              ? isAr ? "في سؤال مستني الرد بالفعل" : "Someone already asked about this dish"
              : res.reason === "just_kept"
                ? isAr ? `${item.ownerName} قال إنه عايزه. اتكلموا على الترابيزة.` : `${item.ownerName} chose to keep it. Talk it over at the table.`
                : res.reason === "payment_in_progress"
                  ? isAr ? "في حد بيدفع الحساب دلوقتي" : "A tablemate is paying right now"
                  : isAr ? "مقدرناش نسأل. جرب تاني." : "Couldn't ask. Try again.",
          },
    );
  };

  return (
    <Button
      type="button"
      size="xs"
      variant="ghost"
      disabled={busy}
      onClick={() => (confirming ? void ask() : setConfirming(true))}
      className={confirming ? "h-7 self-start rounded-full bg-destructive/10 px-3 text-xs font-bold text-destructive" : "h-7 self-start rounded-full px-3 text-xs text-muted-foreground"}
    >
      {confirming
        ? isAr ? `متأكد؟ اسأل ${item.ownerName}` : `Sure? Ask ${item.ownerName}`
        : isAr ? "اطلب شيله" : "Ask to remove"}
    </Button>
  );
}
