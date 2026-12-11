/** Reusable alert banner surfacing sold-out / unavailable items inside cart and table views. */
import { Alert02Icon, AppIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CartUnavailableBannerProps {
  readonly unavailableCount: number;
  readonly ownedUnavailableLineIds: ReadonlyArray<string>;
  readonly onRemoveOwned: (lineIds: ReadonlyArray<string>) => void;
  readonly isAr: boolean;
  readonly className?: string;
}

export function CartUnavailableBanner({
  unavailableCount,
  ownedUnavailableLineIds,
  onRemoveOwned,
  isAr,
  className,
}: CartUnavailableBannerProps) {
  if (unavailableCount <= 0) {
    return null;
  }

  const ownedCount = ownedUnavailableLineIds.length;
  const hasTablemateUnavailable = unavailableCount > ownedCount;

  const title =
    ownedCount === 0
      ? isAr
        ? "صنف لدى أحد الجالسين غير متاح"
        : "A tablemate has an unavailable item"
      : unavailableCount === 1
        ? isAr
          ? "صنف واحد في السلة نفدت كميته"
          : "1 item in your bag is sold out"
        : isAr
          ? `${unavailableCount} أصناف في السلة نفدت كميتها`
          : `${unavailableCount} items in your bag are sold out`;

  const description =
    ownedCount === 0
      ? isAr
        ? "اطلب منه حذفه قبل دفع الفاتورة كاملة، أو ادفع أطباقك فقط."
        : "Ask them to remove it before paying the full check, or pay your items only."
      : hasTablemateUnavailable
        ? isAr
          ? "احذف أصنافك غير المتاحة، واطلب من صاحبك حذف صنفه للمتابعة."
          : "Remove your unavailable items and ask your tablemate to remove theirs."
        : isAr
          ? "احذف الأصناف غير المتاحة للمتابعة إلى الدفع."
          : "Remove unavailable items to continue to checkout.";

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-2.5 rounded-2xl bg-destructive/10 px-3.5 py-3 text-xs text-destructive ring-1 ring-destructive/20",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AppIcon icon={Alert02Icon} size={15} className="mt-0.5 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-bold leading-snug">{title}</span>
          <span className="leading-snug text-destructive/85">{description}</span>
        </div>
      </div>

      {ownedCount > 0 ? (
        <Button
          type="button"
          variant="destructive"
          size="xs"
          onClick={() => onRemoveOwned(ownedUnavailableLineIds)}
          className="h-8 w-fit rounded-full px-3 text-xs font-bold"
        >
          {hasTablemateUnavailable
            ? isAr
              ? "حذف أصنافي غير المتاحة"
              : "Remove my unavailable"
            : isAr
              ? "حذف غير المتاح"
              : "Remove unavailable"}
        </Button>
      ) : null}
    </div>
  );
}
