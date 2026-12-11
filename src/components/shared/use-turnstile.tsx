/** Lazy, on-intent React hook that wires Cloudflare Turnstile bot protection to a public form. */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";

const VERIFY_TIMEOUT_MS = 15_000;
const INTERACTIVE_TIMEOUT_MS = 60_000;

function getTurnstileSiteKey(): string {
  const raw = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  return typeof raw === "string" ? raw.trim() : "";
}

export interface UseTurnstileResult {
  readonly isEnabled: boolean;
  readonly token: string | null;
  readonly isVerifying: boolean;
  readonly arm: () => void;
  readonly ensureToken: () => Promise<string | null>;
  readonly reset: () => void;
  readonly widget: ReactElement | null;
}

export function useTurnstile(
  action: string,
  retryLabel?: string,
): UseTurnstileResult {
  const siteKey = getTurnstileSiteKey();
  const isEnabled = siteKey.length > 0;

  const [armed, setArmed] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [nonce, setNonce] = useState(0);

  const mountedRef = useRef(true);
  const armedRef = useRef(false);
  const tokenRef = useRef<string | null>(null);
  const hasErrorRef = useRef(false);
  const isExpiredRef = useRef(false);
  const pendingResolversRef = useRef<Array<(value: string | null) => void>>([]);
  const pendingTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const flushWaiters = useCallback((value: string | null) => {
    const timers = pendingTimersRef.current;
    pendingTimersRef.current = [];
    for (const timer of timers) {
      clearTimeout(timer);
    }
    const resolvers = pendingResolversRef.current;
    pendingResolversRef.current = [];
    if (mountedRef.current) {
      setIsVerifying(false);
    }
    for (const resolve of resolvers) {
      resolve(value);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const timers = pendingTimersRef.current;
      pendingTimersRef.current = [];
      for (const timer of timers) {
        clearTimeout(timer);
      }
      const resolvers = pendingResolversRef.current;
      pendingResolversRef.current = [];
      for (const resolve of resolvers) {
        resolve(null);
      }
    };
  }, []);

  const handleToken = useCallback(
    (nextToken: string) => {
      hasErrorRef.current = false;
      isExpiredRef.current = false;
      tokenRef.current = nextToken;
      if (mountedRef.current) {
        setToken(nextToken);
      }
      flushWaiters(nextToken);
    },
    [flushWaiters],
  );

  const handleExpire = useCallback(() => {
    tokenRef.current = null;
    isExpiredRef.current = true;
    if (mountedRef.current) {
      setToken(null);
    }
  }, []);

  const handleError = useCallback(() => {
    tokenRef.current = null;
    hasErrorRef.current = true;
    if (mountedRef.current) {
      setToken(null);
    }
    flushWaiters(null);
  }, [flushWaiters]);

  const handleInteractive = useCallback(() => {
    if (pendingResolversRef.current.length === 0) {
      return;
    }
    const timers = pendingTimersRef.current;
    pendingTimersRef.current = [];
    for (const timer of timers) {
      clearTimeout(timer);
    }
    const extendedTimer = setTimeout(() => {
      pendingTimersRef.current = pendingTimersRef.current.filter(
        (entry) => entry !== extendedTimer,
      );
      hasErrorRef.current = true;
      flushWaiters(null);
    }, INTERACTIVE_TIMEOUT_MS);
    pendingTimersRef.current.push(extendedTimer);
  }, [flushWaiters]);

  const arm = useCallback(() => {
    if (!siteKey || armedRef.current) {
      return;
    }
    armedRef.current = true;
    hasErrorRef.current = false;
    isExpiredRef.current = false;
    setArmed(true);
  }, [siteKey]);

  const ensureToken = useCallback((): Promise<string | null> => {
    if (!siteKey) {
      return Promise.resolve(null);
    }
    if (tokenRef.current) {
      return Promise.resolve(tokenRef.current);
    }
    if (!mountedRef.current) {
      return Promise.resolve(null);
    }

    setIsVerifying(true);

    if (!armedRef.current) {
      armedRef.current = true;
      hasErrorRef.current = false;
      isExpiredRef.current = false;
      setArmed(true);
    } else if (hasErrorRef.current || isExpiredRef.current) {
      hasErrorRef.current = false;
      isExpiredRef.current = false;
      setNonce((value) => value + 1);
    }

    return new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        pendingTimersRef.current = pendingTimersRef.current.filter(
          (entry) => entry !== timer,
        );
        hasErrorRef.current = true;
        flushWaiters(null);
      }, VERIFY_TIMEOUT_MS);
      pendingTimersRef.current.push(timer);
      pendingResolversRef.current.push(resolve);
    });
  }, [flushWaiters, siteKey]);

  const reset = useCallback(() => {
    flushWaiters(null);
    armedRef.current = false;
    tokenRef.current = null;
    hasErrorRef.current = false;
    isExpiredRef.current = false;
    if (mountedRef.current) {
      setArmed(false);
      setToken(null);
      setNonce((value) => value + 1);
    }
  }, [flushWaiters]);

  const widget =
    siteKey && armed ? (
      <TurnstileWidget
        siteKey={siteKey}
        action={action}
        resetNonce={nonce}
        retryLabel={retryLabel}
        onToken={handleToken}
        onExpire={handleExpire}
        onError={handleError}
        onInteractive={handleInteractive}
      />
    ) : null;

  return {
    isEnabled,
    token,
    isVerifying,
    arm,
    ensureToken,
    reset,
    widget,
  };
}
