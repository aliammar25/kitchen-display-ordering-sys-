/** Post-order prompt inviting anonymous diners to sign in and save their receipt history. */
import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowRight02Icon,
  Cancel01Icon,
  UserCircleIcon,
} from "@/components/icons";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "krave_guest_signin_prompt_dismissed_v1";

function readDismissed(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function GuestSignInPrompt({ className }: { readonly className?: string }) {
  const { locale } = useAppAppearance();
  const { account } = useKraveStore();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const isAr = locale === "ar";
  const [dismissed, setDismissed] = useState(readDismissed);

  if (account || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
    }
  };

  return (
    <aside
      data-no-print="true"
      aria-label={isAr ? "حفظ فواتيرك ومفضلاتك" : "Save receipts and favorites"}
      className={cn(
        "relative flex flex-col gap-3 rounded-[24px] bg-card px-4 py-3.5 text-xs shadow-card sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3 pe-8 sm:items-center sm:pe-0">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <AppIcon icon={UserCircleIcon} size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold leading-snug text-foreground">
            {isAr
              ? "عايز تحفظ فواتيرك وأطباقك المفضلة؟"
              : "Want to keep your receipts & favorites?"}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {isAr
              ? "احفظ فواتيرك ومفضلاتك بدخول سريع بدون كلمة مرور."
              : "Save receipts and favorites with passwordless sign-in."}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:shrink-0">
        <Link
          to="/account"
          search={
            pathname && pathname !== "/account"
              ? { redirect: pathname }
              : undefined
          }
          className={cn(
            buttonVariants({ variant: "secondary", size: "xs" }),
            "h-9 w-full justify-center rounded-full bg-secondary/80 px-4 text-xs font-bold shadow-none hover:bg-secondary sm:h-8 sm:w-auto",
          )}
        >
          <span>{isAr ? "دخول / حساب جديد" : "Sign in / Sign up"}</span>
          <AppIcon icon={ArrowRight02Icon} size={12} mirrorInRtl />
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={isAr ? "إخفاء التذكير" : "Dismiss reminder"}
          className="absolute end-2.5 top-2.5 flex size-7 items-center justify-center rounded-full bg-secondary/70 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:static sm:size-8"
        >
          <AppIcon icon={Cancel01Icon} size={13} />
        </button>
      </div>
    </aside>
  );
}
