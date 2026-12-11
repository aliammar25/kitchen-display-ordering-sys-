/** Invisible-by-default Cloudflare Turnstile bot check (only appears if Cloudflare asks for a click). */
import { useEffect, useRef, useState } from "react";

interface TurnstileWidgetProps {
  readonly siteKey: string;
  readonly action?: string;
  readonly onToken: (token: string) => void;
  readonly onExpire?: () => void;
  readonly onError?: () => void;
  readonly onInteractive?: () => void;
  readonly theme?: "light" | "dark" | "auto";
  readonly appearance?: "always" | "execute" | "interaction-only";
  readonly resetNonce?: number;
  readonly retryLabel?: string;
}

interface TurnstileRenderOptions {
  readonly sitekey: string;
  readonly theme?: "light" | "dark" | "auto";
  readonly appearance?: "always" | "execute" | "interaction-only";
  readonly action?: string;
  readonly "refresh-expired"?: "auto" | "manual" | "never";
  readonly "refresh-timeout"?: "auto" | "manual" | "never";
  readonly callback?: (token: string) => void;
  readonly "expired-callback"?: () => void;
  readonly "error-callback"?: () => void;
  readonly "before-interactive-callback"?: () => void;
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) {
    return Promise.resolve();
  }
  if (scriptPromise) {
    return scriptPromise;
  }
  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${SCRIPT_SRC}"]`,
    );
    if (existing) {
      if (existing.dataset.turnstileState === "loaded") {
        existing.remove();
      } else {
        const cleanup = () => {
          existing.removeEventListener("load", onLoad);
          existing.removeEventListener("error", onError);
        };
        const onLoad = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          existing.remove();
          reject(new Error("turnstile load failed"));
        };
        existing.addEventListener("load", onLoad);
        existing.addEventListener("error", onError);
        return;
      }
    }
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.turnstileState = "loaded";
      resolve();
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("turnstile load failed"));
    };
    document.head.append(script);
  }).finally(() => {
    scriptPromise = null;
  });
  return scriptPromise;
}

type WidgetStatus = "loading" | "ready" | "error";

export function TurnstileWidget({
  siteKey,
  action,
  onToken,
  onExpire,
  onError,
  onInteractive,
  theme = "auto",
  appearance = "interaction-only",
  resetNonce = 0,
  retryLabel = "Verification failed. Retry",
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const onExpireRef = useRef(onExpire);
  const onErrorRef = useRef(onError);
  const onInteractiveRef = useRef(onInteractive);
  const lastResetNonceRef = useRef(resetNonce);
  const [status, setStatus] = useState<WidgetStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    onInteractiveRef.current = onInteractive;
  }, [onInteractive]);

  useEffect(() => {
    if (resetNonce === lastResetNonceRef.current) {
      return;
    }
    lastResetNonceRef.current = resetNonce;
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        queueMicrotask(() => {
          setStatus("ready");
        });
        return;
      } catch {
      }
    }
    queueMicrotask(() => {
      setAttempt((value) => value + 1);
    });
  }, [resetNonce]);

  useEffect(() => {
    if (!siteKey || !containerRef.current) {
      return;
    }
    let cancelled = false;
    setStatus("loading");
    loadScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) {
          return;
        }
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme,
          appearance,
          action,
          "refresh-expired": "manual",
          "refresh-timeout": "manual",
          callback: (token: string) => {
            if (!cancelled) {
              onTokenRef.current(token);
            }
          },
          "expired-callback": () => {
            if (!cancelled) {
              onExpireRef.current?.();
            }
          },
          "error-callback": () => {
            if (!cancelled) {
              setStatus("error");
              onErrorRef.current?.();
            }
          },
          "before-interactive-callback": () => {
            if (!cancelled) {
              onInteractiveRef.current?.();
            }
          },
        });
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
          onErrorRef.current?.();
        }
      });
    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action, theme, appearance, attempt]);

  if (!siteKey) {
    return null;
  }

  return (
    <div className={status === "error" ? "flex flex-col gap-1.5" : undefined}>
      <div ref={containerRef} />
      {status === "error" ? (
        <button
          type="button"
          className="self-start text-xs font-normal text-primary underline underline-offset-4"
          onClick={() => {
            setAttempt((value) => value + 1);
          }}
        >
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
