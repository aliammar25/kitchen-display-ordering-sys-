/** "Add 1 for me" on a tablemate's dish: the first tap asks, the second tap adds, so a stray tap never copies a dish. */
import { useEffect, useState } from "react";
import { Add01Icon, AppIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

const CONFIRM_WINDOW_MS = 4000;

export function AddForMeButton({
  isAr,
  dishName,
  onConfirm,
  compact = false,
}: {
  readonly isAr: boolean;
  readonly dishName: string;
  readonly onConfirm: () => void;
  readonly compact?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) {
      return;
    }
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  const idleLabel = compact ? (isAr ? "+1 ليا" : "+1 For Me") : isAr ? "أضف واحد ليا" : "Add 1 for me";
  const confirmLabel = isAr ? "اضغط تاني للإضافة" : "Tap again to add";

  return (
    <button
      type="button"
      aria-label={
        confirming
          ? isAr
            ? `اضغط تاني عشان تضيف ${dishName} لأطباقك`
            : `Tap again to add ${dishName} to your dishes`
          : isAr
            ? `أضف ${dishName} لأطباقك`
            : `Add ${dishName} to your dishes`
      }
      onClick={() => {
        if (!confirming) {
          setConfirming(true);
          return;
        }
        setConfirming(false);
        onConfirm();
      }}
      className={cn(
        "inline-flex items-center gap-1 rounded-full py-1 text-xs font-bold transition-colors duration-150",
        compact ? "min-h-6 px-2.5 active:scale-[0.97]" : "min-h-7 px-3 active:scale-[0.96]",
        confirming
          ? "bg-primary text-primary-foreground"
          : "bg-primary/10 text-primary-ink hover:bg-primary hover:text-primary-foreground",
      )}
    >
      {confirming ? null : <AppIcon icon={Add01Icon} size={11} />}
      <span>{confirming ? confirmLabel : idleLabel}</span>
    </button>
  );
}
