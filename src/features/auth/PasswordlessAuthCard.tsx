/** Reusable email OTP + Google One-Tap passwordless sign-in form. */
import { useEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import type { AuthPortal } from "@/domain/contracts";
import {
  isValidEmailAddress,
  normalizeDigitsOnly,
} from "@/domain/input-validation";
import {
  AppIcon,
  ArrowLeft02Icon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { toast } from "@/components/ui/toast";
import {
  AuthErrorAlert,
  ResendLabelStack,
  type AuthBusyMode,
  type AuthError,
} from "@/features/auth/auth-flow-state";
import { GoogleSignInSlot } from "@/features/auth/GoogleSignInSlot";
import { clearCodeStep, loadCodeStep, saveCodeStep } from "@/features/auth/code-step-storage";

function expiredCodeMessage(isAr: boolean): string {
  return isAr
    ? "الكود ده خلصت مدته. اطلب كود جديد على نفس الإيميل."
    : "This code has expired. Send a new one to the same email.";
}

interface PasswordlessAuthCardProps {
  readonly onAuthenticated: (name: string) => void;
  readonly returnPath?: "/account" | "/staff";
  readonly onFlowStateChange?: (state: {
    readonly step: "choose" | "code";
    readonly busy: boolean;
  }) => void;
}

export function PasswordlessAuthCard({
  onAuthenticated,
  returnPath,
  onFlowStateChange,
}: PasswordlessAuthCardProps) {
  const { locale, theme } = useAppAppearance();
  const { requestEmailCode, verifyEmailCode, verifyMagicLink, signInWithGoogle } =
    useKraveStore();
  const isAr = locale === "ar";
  const portal: AuthPortal = returnPath === "/staff" ? "staff" : "customer";

  const [savedStep] = useState(() => loadCodeStep(Date.now(), portal));
  const [step, setStep] = useState<"choose" | "code">(() => (savedStep ? "code" : "choose"));
  const [email, setEmail] = useState(() => savedStep?.entry.email ?? "");
  const [code, setCode] = useState("");
  const [authError, setAuthError] = useState<AuthError | null>(() =>
    savedStep && !savedStep.fresh
      ? { code: "expired", message: expiredCodeMessage(isAr) }
      : null,
  );
  const [busyMode, setBusyMode] = useState<AuthBusyMode>("idle");
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  const submitting = busyMode !== "idle" && busyMode !== "resending";
  const resending = busyMode === "resending";
  const isAnyBusy = busyMode !== "idle";

  const magicHandledRef = useRef(false);

  useEffect(() => {
    onFlowStateChange?.({ step, busy: isAnyBusy });
  }, [isAnyBusy, onFlowStateChange, step]);

  useEffect(() => {
    if (resendCooldownSec <= 0) {
      return;
    }
    const timer = window.setTimeout(
      () => setResendCooldownSec((prev) => Math.max(0, prev - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendCooldownSec]);

  useEffect(() => {
    if (magicHandledRef.current || typeof window === "undefined") {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const magicToken = params.get("magic")?.trim();
    if (!magicToken) {
      return;
    }
    magicHandledRef.current = true;
    params.delete("magic");
    const qs = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);

    void (async () => {
      setBusyMode("verifying_magic");
      setAuthError(null);
      try {
        const res = await verifyMagicLink(magicToken, portal);
        if (!res.ok) {
          setAuthError({
            message: isAr ? res.errorAr : res.errorEn,
            code: res.errorCode,
          });
          return;
        }
        clearCodeStep();
        onAuthenticated(res.account.name);
      } finally {
        setBusyMode("idle");
      }
    })();
  }, [isAr, onAuthenticated, portal, verifyMagicLink]);

  const handleVerifyGoogle = (token: string, activePortal: AuthPortal) => {
    setBusyMode("verifying_google");
    setAuthError(null);
    void signInWithGoogle(token, activePortal)
      .then((res) => {
        if (!res.ok) {
          setAuthError({
            message: isAr ? res.errorAr : res.errorEn,
            code: res.errorCode,
          });
          return;
        }
        clearCodeStep();
        onAuthenticated(res.account.name);
      })
      .finally(() => {
        setBusyMode("idle");
      });
  };

  const handleRequestCode = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (isAnyBusy) {
      return;
    }
    setAuthError(null);
    const cleanedEmail = email.trim().toLowerCase();
    if (!isValidEmailAddress(cleanedEmail)) {
      setAuthError({
        message: isAr
          ? "اكتب بريد إلكتروني صحيح."
          : "Enter a valid email address.",
      });
      return;
    }

    setBusyMode("sending_code");
    try {
      const res = await requestEmailCode(cleanedEmail, undefined, returnPath);
      if (!res.ok) {
        setAuthError({ message: isAr ? res.errorAr : res.errorEn });
        return;
      }
      setCode("");
      saveCodeStep({ email: cleanedEmail, sentAtMs: Date.now(), portal });
      setResendCooldownSec(30);
      setStep("code");
      toast.add({
        type: "success",
        title: isAr ? "بعتنالك كود الدخول على الإيميل" : "Sign-in code emailed",
        description: cleanedEmail,
      });
    } finally {
      setBusyMode("idle");
    }
  };

  const handleResendCode = async () => {
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail || isAnyBusy || resendCooldownSec > 0) {
      return;
    }
    setBusyMode("resending");
    setAuthError(null);
    try {
      const res = await requestEmailCode(cleanedEmail, undefined, returnPath);
      if (!res.ok) {
        setAuthError({ message: isAr ? res.errorAr : res.errorEn });
        return;
      }
      setCode("");
      saveCodeStep({ email: cleanedEmail, sentAtMs: Date.now(), portal });
      setResendCooldownSec(30);
      toast.add({
        type: "success",
        title: isAr ? "بعتنالك كود دخول جديد" : "Fresh sign-in code sent",
        description: cleanedEmail,
      });
    } finally {
      setBusyMode("idle");
    }
  };

  const submitCodeVerification = async (rawCode: string) => {
    const cleaned = rawCode.replaceAll(/\D/g, "").slice(0, 6);
    if (cleaned.length !== 6 || isAnyBusy) {
      return;
    }
    setAuthError(null);
    setBusyMode("verifying_otp");
    try {
      const res = await verifyEmailCode(email.trim().toLowerCase(), cleaned, portal);
      if (!res.ok) {
        if (res.errorCode === "expired" || res.errorCode === "already_used" || res.errorCode === "too_many_attempts") { setCode(""); }
        const serverMessage = isAr ? res.errorAr : res.errorEn;
        setAuthError({
          code: res.errorCode,
          message: res.errorCode === "expired" ? expiredCodeMessage(isAr) : serverMessage,
        });
        return;
      }
      clearCodeStep();
      onAuthenticated(res.account.name);
    } finally {
      setBusyMode("idle");
    }
  };

  return (
    <div className="w-full">
      {authError ? (
        <AuthErrorAlert
          authError={authError}
          step={step}
          isAr={isAr}
          resending={resending}
          resendCooldownSec={resendCooldownSec}
          onResendCode={() => {
            void handleResendCode();
          }}
        />
      ) : null}

      
        {step === "choose" ? (
          <div
            key="auth-step-choose"
            
            
            
            
            className="flex flex-col gap-5"
          >
            {/* Option 1: Continue with Google, Fixed 46px slot prevents layout jiggle when GIS personalizes */}
            <GoogleSignInSlot
              locale={locale}
              theme={theme}
              portal={portal}
              isAnyBusy={isAnyBusy}
              onVerifyGoogle={handleVerifyGoogle}
              onFallbackError={setAuthError}
            />

            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-px flex-1 bg-border" />
              <span className="text-xs font-normal text-muted-foreground">
                {isAr ? "أو" : "or"}
              </span>
              <span aria-hidden="true" className="h-px flex-1 bg-border" />
            </div>

            {/* Option 2: Email One-Time Code */}
            <form
              onSubmit={(event) => {
                void handleRequestCode(event);
              }}
              className="flex flex-col gap-4"
            >
              <FieldGroup className="gap-3">
                <Field>
                  <FieldLabel htmlFor="acct-email" className="sr-only">
                    {isAr ? "البريد الإلكتروني" : "Email"}
                  </FieldLabel>
                  <Input
                    id="acct-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    maxLength={120}
                    required
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setAuthError(null);
                    }}
                    placeholder={isAr ? "البريد الإلكتروني" : "Email address"}
                    className="h-11 rounded-full border-transparent bg-secondary/65 px-4 shadow-none transition-colors placeholder:text-muted-foreground/70 hover:bg-secondary/85 focus-visible:border-primary/40 focus-visible:bg-raised"
                  />
                </Field>
              </FieldGroup>

              <Button
                type="submit"
                size="lg"
                disabled={submitting}
                className="h-11 w-full rounded-full font-bold active:scale-[0.98]"
              >
                <span>
                  {submitting
                    ? isAr
                      ? "جاري الإرسال..."
                      : "Sending..."
                    : isAr
                      ? "متابعة"
                      : "Continue"}
                </span>
                {!submitting ? (
                  <AppIcon
                    icon={ArrowRight02Icon}
                    data-icon="inline-end"
                    mirrorInRtl
                  />
                ) : null}
              </Button>
            </form>
          </div>
        ) : (
          <form
            key="auth-step-code"
            
            
            
            
            onSubmit={(event) => {
              event.preventDefault();
              void submitCodeVerification(code);
            }}
            className="flex flex-col gap-5"
          >
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  clearCodeStep();
                  setStep("choose");
                  setAuthError(null);
                  setCode("");
                }}
                className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
              >
                <AppIcon icon={ArrowLeft02Icon} size={13} mirrorInRtl />
                <span>{isAr ? "تغيير الإيميل" : "Change email"}</span>
              </button>
              <h2 className="mt-1 text-lg font-bold tracking-tight text-foreground">
                {isAr ? "اكتب كود الدخول" : "Check your inbox"}
              </h2>
              <p className="min-w-0 [overflow-wrap:anywhere] text-xs leading-relaxed text-muted-foreground">
                {isAr
                  ? `بعتنالك رابط دخول مباشر وكود من 6 أرقام على ${email}.`
                  : `We emailed a 1-click sign-in link and 6-digit code to ${email}.`}
              </p>
            </div>

            <div dir="ltr" className="flex justify-center">
              <InputOTP
                maxLength={6}
                inputMode="numeric"
                pattern="^[0-9\u0660-\u0669\u06F0-\u06F9]*$"
                value={code}
                onChange={(val) => {
                  const digits = normalizeDigitsOnly(val, 6);
                  setCode(digits);
                  setAuthError(null);
                  if (digits.length === 6) {
                    void submitCodeVerification(digits);
                  }
                }}
                aria-label={isAr ? "كود الدخول من 6 أرقام" : "6-digit sign-in code"}
              >
                <InputOTPGroup>
                  <InputOTPSlot index={0} className="h-11 w-10 text-base font-bold sm:size-11" />
                  <InputOTPSlot index={1} className="h-11 w-10 text-base font-bold sm:size-11" />
                  <InputOTPSlot index={2} className="h-11 w-10 text-base font-bold sm:size-11" />
                  <InputOTPSlot index={3} className="h-11 w-10 text-base font-bold sm:size-11" />
                  <InputOTPSlot index={4} className="h-11 w-10 text-base font-bold sm:size-11" />
                  <InputOTPSlot index={5} className="h-11 w-10 text-base font-bold sm:size-11" />
                </InputOTPGroup>
              </InputOTP>
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={submitting || code.length !== 6}
              className="h-11 w-full rounded-full font-bold active:scale-[0.98]"
            >
              <AppIcon icon={CheckmarkCircle02Icon} data-icon="inline-start" />
              <span>
                {submitting
                  ? isAr
                    ? "جاري التأكيد..."
                    : "Verifying..."
                  : isAr
                    ? "تأكيد والدخول"
                    : "Verify & Sign In"}
              </span>
            </Button>

            <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
              <span>{isAr ? "الكود ما وصلش؟" : "Didn’t get the code?"}</span>
              <button
                type="button"
                disabled={resending || resendCooldownSec > 0}
                onClick={() => {
                  void handleResendCode();
                }}
                className="inline-grid place-items-end font-bold text-primary-ink transition-colors hover:text-primary disabled:opacity-50"
              >
                <ResendLabelStack
                  isAr={isAr}
                  resending={resending}
                  cooldownSec={resendCooldownSec}
                  variant="inline"
                />
              </button>
            </div>
          </form>
        )}
      
    </div>
  );
}
