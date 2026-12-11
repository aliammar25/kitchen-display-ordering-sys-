/** Graceful error boundary screen for uncaught route rendering failures. */
import { Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { Alert02Icon, AppIcon, ArrowLeft02Icon } from "@/components/icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { reportClientError } from "@/lib/error-monitor";

export function RouteErrorFallback({ error, reset }: ErrorComponentProps) {
  useEffect(() => {
    void reportClientError(error, { kind: "boundary" });
  }, [error]);

  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const fallbackDesc = isAr
    ? "مقدرناش نفتح الصفحة دي دلوقتي. جرب تاني أو ارجع للرئيسية."
    : "We couldn't load this view right now. Give it another try or head back home.";
  const message =
    import.meta.env.DEV &&
    error instanceof Error &&
    error.message.trim().length > 0
      ? error.message
      : fallbackDesc;

  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-xl flex-col items-center justify-center px-6 py-16">
      <Alert variant="destructive" className="w-full">
        <AppIcon icon={Alert02Icon} size={18} />
        <AlertTitle>
          {isAr
            ? "حصلت مشكلة غير متوقعة في تحميل الصفحة"
            : "Something went wrong on our end"}
        </AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={reset}>
          {isAr ? "جرب تاني" : "Try Again"}
        </Button>
        <Link to="/" className={buttonVariants({ variant: "outline" })}>
          <AppIcon
            icon={ArrowLeft02Icon}
            data-icon="inline-start"
            mirrorInRtl
          />
          {isAr ? "الرئيسية" : "Back Home"}
        </Link>
      </div>
    </div>
  );
}
