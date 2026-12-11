/** Signed-out split login screen with passwordless OTP/Google sign-in and staff link. */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { KraveMark } from "@/components/brand/KraveMark";
import { AppIcon, ArrowRight02Icon } from "@/components/icons";
import { toast } from "@/components/ui/toast";
import { PasswordlessAuthCard } from "@/features/auth/PasswordlessAuthCard";

interface AuthFlowState {
  readonly step: "choose" | "code";
  readonly busy: boolean;
}

interface AccountAuthGateProps {
  readonly isAr: boolean;
  readonly safeRedirect: string | null;
  readonly onAuthenticated: () => void;
  readonly onNavigate: (to: string) => void;
}

export function AccountAuthGate({
  isAr,
  safeRedirect,
  onAuthenticated,
  onNavigate,
}: AccountAuthGateProps) {
  const [authPhotoFailed, setAuthPhotoFailed] = useState(false);
  const [showSignInHelp, setShowSignInHelp] = useState(false);
  const [authFlowState, setAuthFlowState] = useState<AuthFlowState>({
    step: "choose",
    busy: false,
  });

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-7rem)] w-full max-w-5xl items-start justify-center px-5 pt-6 pb-10 sm:px-8 sm:pt-10 lg:items-center lg:py-12">
      <div className="w-full lg:grid lg:grid-cols-12 lg:overflow-hidden lg:rounded-[28px] lg:bg-card lg:shadow-card-hover">
        <div className="relative hidden min-h-[600px] flex-col justify-end overflow-hidden bg-pass p-10 text-pass-foreground lg:col-span-6 lg:flex">
          {!authPhotoFailed ? (
            <img
              src="/images/krave-signin-hospitality.jpg"
              alt=""
              aria-hidden="true"
              decoding="async"
              fetchPriority="high"
              onError={() => setAuthPhotoFailed(true)}
              className="pointer-events-none absolute inset-0 size-full object-cover"
            />
          ) : null}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/82 via-black/42 to-transparent"
          />
          <div className="relative z-10 flex flex-col gap-2">
            <h2 className="text-3xl font-bold tracking-tight text-white rtl:leading-[1.3]">
              {isAr ? (
                <>
                  أكل مظبوط.
                  <br />
                  ولمّة حلوة.
                </>
              ) : (
                <>
                  Good food.
                  <br />
                  Great company.
                </>
              )}
            </h2>
            <p className="max-w-xs text-xs leading-relaxed text-white/85">
              {isAr
                ? "احفظ أطباقك المفضلة وحجوزاتك واطلب من ترابيزتك في ثواني."
                : "Keep your favorites, bookings, and table preferences ready every visit."}
            </p>
          </div>
        </div>

        <div className="relative flex flex-col items-center justify-start lg:col-span-6 lg:min-h-[600px] lg:px-12 lg:pt-16 lg:pb-10">
          <div className="mb-7 flex w-full max-w-[368px] items-center justify-end text-xs text-muted-foreground lg:absolute lg:top-6 lg:end-7 lg:mb-0 lg:w-auto lg:max-w-none">
            <span>{isAr ? "من فريق كريف؟" : "Krave team member?"}</span>
            <Link
              to="/staff"
              className="ms-1.5 font-bold text-primary-ink underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary hover:decoration-primary"
            >
              {isAr ? "دخول الطاقم" : "Staff sign in"}
            </Link>
          </div>

          <div className="flex w-full max-w-[368px] flex-col gap-5">
            <div className="flex flex-col items-center gap-3 text-center">
              <KraveMark variant="ember" className="size-10" />
              <h1 className="text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-[1.7rem] rtl:leading-[1.32]">
                {isAr
                  ? "سجّل دخول أو أنشئ حسابك"
                  : "Sign in or create an account"}
              </h1>
            </div>

            <PasswordlessAuthCard
              onFlowStateChange={setAuthFlowState}
              onAuthenticated={(memberName) => {
                onAuthenticated();
                toast.add({
                  type: "success",
                  title: isAr
                    ? `أهلا بك يا ${memberName}`
                    : `Welcome, ${memberName}`,
                });
                if (safeRedirect) {
                  onNavigate(safeRedirect);
                }
              }}
            />

            {authFlowState.step === "choose" ? (
              <div
                aria-hidden={authFlowState.busy || undefined}
                inert={authFlowState.busy}
                className={`flex flex-col items-center gap-4 pt-1 text-center transition-opacity duration-150 ${authFlowState.busy ? "pointer-events-none opacity-45" : "opacity-100"}`}
              >
                <Link
                  to={safeRedirect ?? "/menu"}
                  className="inline-flex items-center justify-center gap-1.5 py-1 text-xs font-bold text-foreground/85 transition-colors hover:text-primary-ink"
                >
                  <span>
                    {isAr
                      ? "تصفح المنيو بدون حساب"
                      : "Continue as guest · Browse menu"}
                  </span>
                  <AppIcon icon={ArrowRight02Icon} size={14} mirrorInRtl />
                </Link>

                <div className="flex w-full flex-col items-center gap-2 pt-1">
                  <button
                    type="button"
                    aria-expanded={showSignInHelp}
                    aria-controls="account-signin-help"
                    onClick={() => setShowSignInHelp((open) => !open)}
                    className="cursor-pointer text-xs font-normal text-muted-foreground/85 transition-colors hover:text-foreground"
                  >
                    {isAr ? "مشكلة في الدخول؟" : "Trouble signing in?"}
                  </button>
                  {showSignInHelp ? (
                    <p
                      id="account-signin-help"
                      className="w-full rounded-2xl bg-surface-tint px-3.5 py-2.5 text-start text-xs leading-relaxed text-muted-foreground"
                    >
                      {isAr
                        ? "راجع مجلد Spam أو Promotions لو الكود اتأخر، أو استخدم الدخول بـ Google."
                        : "Check Spam or Promotions if your 6-digit code hasn't arrived, or use Google sign-in."}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
