/** Bilingual payment-intent failure card with a retry action. */
import { useAppAppearance } from "@/app/locale-context";
import { Alert02Icon, AppIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";

export function StripeIntentError({
  errorText,
  onRetry,
}: {
  readonly errorText: string;
  readonly onRetry: () => void;
}) {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";

  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-2xl bg-destructive/10 p-3.5 text-xs font-normal text-destructive"
    >
      <div className="flex items-start gap-2">
        <AppIcon icon={Alert02Icon} size={15} className="mt-0.5 shrink-0" />
        <span className="min-w-0 break-words leading-relaxed">{errorText}</span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry}
        className="h-9 self-start rounded-full border-destructive/40 text-xs font-bold text-destructive active:scale-[0.98]"
      >
        {isAr ? "حاول تاني" : "Try again"}
      </Button>
    </div>
  );
}
