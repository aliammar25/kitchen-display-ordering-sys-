/** Fixed-height Google Identity Services sign-in slot with zero-flash iframe reveal. */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AuthPortal } from "@/domain/contracts";
import {
  GOOGLE_CLIENT_ID,
  GoogleMark,
  type AuthError,
  type GisWidgetState,
} from "@/features/auth/auth-flow-state";
import { cn } from "@/lib/utils";

/** Pixels Google adds on top of the requested `width` when framing its button iframe. */
const GOOGLE_IFRAME_WIDTH_PADDING_PX = 20;

function stripCredentialFromHash(): void {
  const { hash } = window.location;
  if (!hash.includes("credential=")) {
    return;
  }
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  params.delete("credential");
  const rest = params.toString();
  const nextHash = rest.length > 0 ? `#${rest}` : "";
  window.history.replaceState(
    {},
    "",
    `${window.location.pathname}${window.location.search}${nextHash}`,
  );
}

interface GoogleSignInSlotProps {
  readonly locale: "en" | "ar";
  readonly theme: "light" | "dark";
  readonly portal: AuthPortal;
  readonly isAnyBusy: boolean;
  readonly onVerifyGoogle: (credential: string, portal: AuthPortal) => void;
  readonly onFallbackError: (error: AuthError) => void;
}

export function GoogleSignInSlot({
  locale,
  theme,
  portal,
  isAnyBusy,
  onVerifyGoogle,
  onFallbackError,
}: GoogleSignInSlotProps) {
  const isAr = locale === "ar";
  const gisKey = `${locale}-${theme}`;
  const [gisState, setGisState] = useState<GisWidgetState>(() =>
    GOOGLE_CLIENT_ID ? "loading" : "unconfigured",
  );
  const [readyKey, setReadyKey] = useState<string | null>(null);

  const googleSlotWrapperRef = useRef<HTMLDivElement | null>(null);
  const googleBtnContainerRef = useRef<HTMLDivElement | null>(null);
  const verifyRef = useRef({ portal, onVerifyGoogle });

  useEffect(() => {
    verifyRef.current = { portal, onVerifyGoogle };
  }, [portal, onVerifyGoogle]);

  const effectiveGisState: GisWidgetState =
    gisState === "ready" && readyKey !== gisKey ? "loading" : gisState;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) {
      return;
    }
    let cancelled = false;
    let readyTimer: number | null = null;
    let mountedIframe: HTMLIFrameElement | null = null;
    const targetLocale = locale === "ar" ? "ar" : "en";
    const container = googleBtnContainerRef.current;

    const markReady = () => {
      if (cancelled) {
        return;
      }
      if (readyTimer !== null) {
        window.clearTimeout(readyTimer);
        readyTimer = null;
      }
      setReadyKey(gisKey);
      setGisState("ready");
    };

    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled) {
        setGisState((prev) => (prev === "ready" ? prev : "fallback"));
      }
    }, 3500);

    const mountGoogleButton = () => {
      const gis = window.google?.accounts?.id;
      const target = googleBtnContainerRef.current;
      if (!gis || !target || cancelled) {
        return;
      }
      window.clearTimeout(fallbackTimer);
      target.replaceChildren();
      gis.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (cancelled) {
            return;
          }
          const token = response.credential?.trim();
          if (!token) {
            return;
          }
          stripCredentialFromHash();
          const { portal: activePortal, onVerifyGoogle: runVerify } =
            verifyRef.current;
          runVerify(token, activePortal);
        },
        use_fedcm_for_button: true,
      });
      const visibleWrapper = googleSlotWrapperRef.current ?? target.parentElement;
      const measuredWidth = Math.floor(
        visibleWrapper?.getBoundingClientRect().width || 0,
      );
      const viewportFallback =
        typeof window !== "undefined"
          ? Math.min(340, window.innerWidth - 40)
          : 340;
      const safeWidth = Math.max(
        220,
        Math.min(368, measuredWidth || viewportFallback),
      );
      const renderOptions = {
        type: "standard",
        theme: theme === "dark" ? "filled_black" : "outline",
        size: "large",
        shape: "pill",
        width: Math.max(200, safeWidth - GOOGLE_IFRAME_WIDTH_PADDING_PX),
        text: "continue_with",
        locale: targetLocale,
      } as const;
      gis.renderButton(target, renderOptions);
      mountedIframe = target.querySelector("iframe");
      if (mountedIframe) {
        mountedIframe.addEventListener("load", markReady, { once: true });
        readyTimer = window.setTimeout(markReady, 900);
      } else {
        markReady();
      }
    };

    const cleanupMounted = () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      if (readyTimer !== null) {
        window.clearTimeout(readyTimer);
        readyTimer = null;
      }
      if (mountedIframe) {
        mountedIframe.removeEventListener("load", markReady);
        mountedIframe = null;
      }
      container?.replaceChildren();
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src^="https://accounts.google.com/gsi/client"]',
    );

    if (
      existingScript &&
      existingScript.dataset.locale === targetLocale &&
      window.google?.accounts?.id
    ) {
      mountGoogleButton();
      return cleanupMounted;
    }

    if (existingScript && existingScript.dataset.locale === targetLocale) {
      existingScript.addEventListener("load", mountGoogleButton, {
        once: true,
      });
      return () => {
        existingScript.removeEventListener("load", mountGoogleButton);
        cleanupMounted();
      };
    }

    if (existingScript) {
      existingScript.remove();
    }

    const script = document.createElement("script");
    script.id = "krave-gsi-client";
    script.dataset.locale = targetLocale;
    script.src = `https://accounts.google.com/gsi/client?hl=${targetLocale}`;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", mountGoogleButton, { once: true });
    document.head.append(script);

    return () => {
      script.removeEventListener("load", mountGoogleButton);
      cleanupMounted();
    };
  }, [gisKey, locale, theme]);

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={googleSlotWrapperRef}
        className="relative h-[46px] w-full overflow-hidden"
      >
        {GOOGLE_CLIENT_ID ? (
          <div
            key={gisKey}
            style={{ colorScheme: "light" }}
            inert={effectiveGisState !== "ready"}
            aria-hidden={effectiveGisState !== "ready"}
            className={cn(
              "absolute inset-0 flex items-center justify-center transition-opacity duration-200",
              effectiveGisState === "ready"
                ? "opacity-100"
                : "pointer-events-none invisible opacity-0",
            )}
          >
            <div
              ref={googleBtnContainerRef}
              className="flex h-[46px] w-full items-center justify-center"
            />
          </div>
        ) : null}

        {effectiveGisState === "loading" ? (
          <div
            aria-hidden="true"
            className="krave-shimmer absolute inset-x-0 top-1/2 h-10 -translate-y-1/2 rounded-full"
          />
        ) : effectiveGisState !== "ready" ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isAnyBusy}
              onClick={() => {
                if (
                  effectiveGisState === "unconfigured" ||
                  effectiveGisState === "unconfigured_notice"
                ) {
                  setGisState("unconfigured_notice");
                  return;
                }
                onFallbackError({
                  message: isAr
                    ? "الدخول بـ Google غير متاح في هذا المتصفح حالياً. استخدم الإيميل أدناه."
                    : "Google sign-in couldn't load in this browser. Continue with email below.",
                });
              }}
              className="h-10 w-full gap-2.5 rounded-full bg-card font-bold active:scale-[0.98]"
            >
              <GoogleMark />
              <span>
                {isAr ? "المتابعة باستخدام Google" : "Continue with Google"}
              </span>
            </Button>
          </div>
        ) : null}
      </div>

      {effectiveGisState === "unconfigured_notice" ? (
        <p className="rounded-2xl bg-surface-tint px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
          {isAr
            ? "الدخول بـ Google غير متاح حالياً. استخدم الإيميل أدناه."
            : "Google sign-in isn't available right now. Continue with email below."}
        </p>
      ) : null}
    </div>
  );
}
