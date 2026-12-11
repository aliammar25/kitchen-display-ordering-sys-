/** Dishes of a guest who has left the table stay in the bag. Whoever pays is asked once, per dish, with no countdown: keep it (they pay for it, it still shows who chose it) or remove it now. */
import { useState } from "react";
import type { SharedCartItem } from "@/app/store/store-context";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useBackendMode } from "@/data/api";
import { useSplitActions } from "./use-split-actions";

export function useLeftGuestDishes(params: {
  readonly lines: ReadonlyArray<SharedCartItem>;
  readonly seatedDinerIds: ReadonlySet<string>;
  readonly unavailableLineIds?: ReadonlySet<string>;
  readonly isAr: boolean;
  readonly canAnswer?: boolean;
}) {
  const { isRemoteActive } = useBackendMode();
  const left = params.lines.filter((line) => !params.seatedDinerIds.has(line.ownerDinerId));
  const kept = new Set(left.filter((line) => line.removalRequest?.keptAtMs !== undefined).map((line) => line.lineId));
  return {
    unanswered: isRemoteActive && left.some((line) => !kept.has(line.lineId)),
    node: !isRemoteActive || left.length === 0 ? null : <LeftGuestDishes lines={left} kept={kept} unavailableLineIds={params.unavailableLineIds} isAr={params.isAr} canAnswer={params.canAnswer ?? true} />,
  };
}

function LeftGuestDishes(props: {
  readonly lines: ReadonlyArray<SharedCartItem>;
  readonly kept: ReadonlySet<string>;
  readonly unavailableLineIds?: ReadonlySet<string>;
  readonly isAr: boolean;
  readonly canAnswer: boolean;
}) {
  const { isAr } = props;
  const actions = useSplitActions();
  const [busyLine, setBusyLine] = useState<string | null>(null);

  const answer = async (line: SharedCartItem, keep: boolean) => {
    setBusyLine(line.lineId);
    const res = keep ? await actions.keepBagLine(line.lineId) : await actions.askToRemoveBagLine(line.lineId);
    setBusyLine(null);
    if (!res.ok) {
      const reason = "reason" in res ? res.reason : undefined;
      toast.add({
        type: "error",
        title: reason === "just_kept"
          ? isAr ? "حد على الترابيزة اختار يخليه بالفعل" : "Someone at the table already chose to keep it"
          : reason === "payment_in_progress"
            ? isAr ? "في حد بيدفع الحساب دلوقتي" : "A tablemate is paying right now"
            : isAr ? "مقدرناش نحفظ ده. جرب تاني." : "Couldn't save that. Try again.",
      });
    }
  };

  return (
    <section aria-label={isAr ? "أطباق ضيوف مشيوا" : "Dishes from guests who left"} className="flex flex-col gap-2 rounded-2xl bg-primary/[0.08] p-3.5 text-xs">
      {props.lines.map((line) => {
        const name = isAr ? line.nameAr : line.nameEn;
        const isKept = props.kept.has(line.lineId);
        const isUnavailable = props.unavailableLineIds?.has(line.lineId) ?? false;
        return (
          <div key={line.lineId} className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 text-foreground">
              <span className="font-bold tabular-price">{line.quantity}× <bdi>{name}</bdi></span>
              {isAr
                ? props.canAnswer && !isKept
                  ? <> · <bdi>{line.ownerName}</bdi> مشي. تخليه وتدفعه؟</>
                  : <> · <bdi>{line.ownerName}</bdi> مشي.</>
                : props.canAnswer && !isKept
                  ? <> · <bdi>{line.ownerName}</bdi> left. Keep it and pay for it?</>
                  : <> · <bdi>{line.ownerName}</bdi> left.</>}
            </p>
            {isKept && isUnavailable && props.canAnswer ? (
              <Button type="button" size="xs" variant="ghost" disabled={busyLine === line.lineId} onClick={() => void answer(line, false)} className="min-h-11 rounded-full bg-destructive/10 px-4 font-bold text-destructive hover:bg-destructive/15">
                {isAr ? "شيله (غير متاح)" : "Remove (sold out)"}
              </Button>
            ) : isKept && isUnavailable ? (
              <span className="font-bold text-destructive">{isAr ? "غير متاح — اللي هيدفع هيشيله" : "Sold out — payer can remove"}</span>
            ) : isKept ? (
              <span className="font-bold text-status-ready">{isAr ? "هتفضل في الطلب" : "Keeping it"}</span>
            ) : !props.canAnswer ? (
              <span className="text-muted-foreground">{isAr ? "اللي هيدفع هو اللي هيقرر" : "Whoever pays will decide"}</span>
            ) : (
              <div className="flex gap-1.5">
                <Button type="button" size="xs" variant="ghost" disabled={busyLine === line.lineId} onClick={() => void answer(line, false)} className="min-h-11 rounded-full bg-destructive/10 px-4 font-bold text-destructive hover:bg-destructive/15">
                  {isAr ? "شيله" : "Remove"}
                </Button>
                <Button type="button" size="xs" disabled={busyLine === line.lineId} onClick={() => void answer(line, true)} className="min-h-11 rounded-full px-4 font-bold">
                  {isAr ? "خليه" : "Keep"}
                </Button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
