/** Shared auth error alert, Google button branding, and OTP resend timer subcomponents. */
import { Link } from "@tanstack/react-router";
import {
  Alert02Icon,
  AppIcon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { AuthErrorCode } from "@/domain/contracts";

export const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? "";

export interface GoogleCredentialResponse {
  readonly credential?: string;
}

export interface GoogleAccountsIdApi {
  readonly initialize: (config: {
    readonly client_id: string;
    readonly callback: (response: GoogleCredentialResponse) => void;
    readonly auto_select?: boolean;
    readonly use_fedcm_for_button?: boolean;
  }) => void;
  readonly renderButton: (
    parent: HTMLElement,
    options: {
      readonly type?: "standard" | "icon";
      readonly theme?: "outline" | "filled_blue" | "filled_black";
      readonly size?: "large" | "medium" | "small";
      readonly shape?: "pill" | "rectangular";
      readonly width?: number;
      readonly text?: "continue_with" | "signin_with";
      readonly locale?: string;
    },
  ) => void;
}

declare global {
  interface Window {
    google?: {
      readonly accounts?: {
        readonly id?: GoogleAccountsIdApi;
      };
    };
  }
}

export interface AuthError {
  readonly message: string;
  readonly code?: AuthErrorCode;
}

export type AuthBusyMode =
  | "idle"
  | "sending_code"
  | "verifying_google"
  | "verifying_magic"
  | "verifying_otp"
  | "resending";

export type GisWidgetState =
  | "unconfigured"
  | "unconfigured_notice"
  | "loading"
  | "ready"
  | "fallback";

export function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4.5 shrink-0">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3.02c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.12A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.26A7.22 7.22 0 0 1 4.89 12c0-.78.14-1.55.38-2.26V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.78 1.27 5.38l4-3.12Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4 3.12C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </svg>
  );
}

export function ResendLabelStack({
  isAr,
  resending,
  cooldownSec,
  variant = "compact",
}: {
  readonly isAr: boolean;
  readonly resending: boolean;
  readonly cooldownSec: number;
  readonly variant?: "compact" | "inline";
}) {
  const alignCls = variant === "inline" ? "text-end" : "text-center";
  const candidates =
    variant === "inline"
      ? isAr
        ? ["جاري الإرسال...", "إعادة إرسال خلال 60ث", "إرسال كود جديد"]
        : ["Sending...", "Resend in 60s", "Resend code"]
      : isAr
        ? ["جاري الإرسال...", "إعادة إرسال (60ث)", "إرسال كود جديد"]
        : ["Sending...", "Resend (60s)", "Send new code"];
  const activeLabel = resending
    ? isAr
      ? "جاري الإرسال..."
      : "Sending..."
    : cooldownSec > 0
      ? variant === "inline"
        ? isAr
          ? `إعادة إرسال خلال ${cooldownSec}ث`
          : `Resend in ${cooldownSec}s`
        : isAr
          ? `إعادة إرسال (${cooldownSec}ث)`
          : `Resend (${cooldownSec}s)`
      : isAr
        ? "إرسال كود جديد"
        : variant === "inline"
          ? "Resend code"
          : "Send new code";
  return (
    <>
      {candidates.map((candidate) => (
        <span
          key={candidate}
          aria-hidden="true"
          className={`invisible pointer-events-none col-start-1 row-start-1 select-none whitespace-nowrap ${alignCls}`}
        >
          {candidate}
        </span>
      ))}
      <span
        className={`col-start-1 row-start-1 whitespace-nowrap tabular-price ${alignCls}`}
      >
        {activeLabel}
      </span>
    </>
  );
}

export function AuthErrorAlert({
  authError,
  step,
  isAr,
  resending,
  resendCooldownSec,
  onResendCode,
}: {
  readonly authError: AuthError;
  readonly step: "choose" | "code";
  readonly isAr: boolean;
  readonly resending: boolean;
  readonly resendCooldownSec: number;
  readonly onResendCode: () => void;
}) {
  const isAlreadySignedViaLink =
    authError.code === "already_signed_in_via_link";
  const isStaffAccessDenied = authError.code === "staff_access_denied";
  const showCodeRecoveryActions =
    step === "code" &&
    (isAlreadySignedViaLink ||
      authError.code === "expired" ||
      authError.code === "already_used" ||
      authError.code === "too_many_attempts");

  return (
    <div
      role="alert"
      className={
        isAlreadySignedViaLink
          ? "mb-4 flex flex-col gap-2.5 rounded-2xl bg-primary/10 px-4 py-3 text-xs text-foreground"
          : isStaffAccessDenied
            ? "mb-4 flex flex-col gap-3 rounded-2xl bg-secondary/80 px-4 py-3.5 text-xs text-foreground"
            : "mb-4 flex flex-col gap-2 rounded-2xl bg-destructive/10 px-4 py-3 text-xs font-normal text-destructive"
      }
    >
      <div className="flex items-start gap-2.5">
        <AppIcon
          icon={isAlreadySignedViaLink ? CheckmarkCircle02Icon : Alert02Icon}
          size={15}
          className={
            isAlreadySignedViaLink || isStaffAccessDenied
              ? "mt-0.5 shrink-0 text-primary-ink"
              : "mt-0.5 shrink-0"
          }
        />
        <span className="min-w-0 break-words leading-relaxed">
          {authError.message}
        </span>
      </div>

      {isStaffAccessDenied ? (
        <div className="flex flex-wrap items-center gap-2 ps-6">
          <Link
            to="/account"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
          >
            <span>{isAr ? "الانتقال لدخول الضيوف" : "Go to Guest Sign In"}</span>
            <AppIcon icon={ArrowRight02Icon} size={13} mirrorInRtl />
          </Link>
        </div>
      ) : null}

      {showCodeRecoveryActions ? (
        <div className="flex flex-wrap items-center gap-2 ps-5">
          {isAlreadySignedViaLink ? (
            <Button
              type="button"
              size="xs"
              variant="default"
              onClick={() => window.location.reload()}
              className="rounded-full"
            >
              {isAr ? "تحديث وفتح حسابي" : "Refresh Account"}
            </Button>
          ) : null}
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={resending || resendCooldownSec > 0}
            onClick={onResendCode}
            className="inline-grid place-items-center rounded-full"
          >
            <ResendLabelStack
              isAr={isAr}
              resending={resending}
              cooldownSec={resendCooldownSec}
              variant="compact"
            />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
