/** Offline/reconnecting banner driven by active network probe checks. */
import { useEffect, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useBackendMode } from "@/data/api";
import {
  getBrowserNetworkConnection,
  probeNetworkReachability,
} from "@/lib/network-probe";

type NetworkBannerState = "hidden" | "offline" | "reconnected";

const RECONNECTED_DURATION_MS = 2500;

function readInitialOnlineState(): boolean {
  if (typeof navigator === "undefined") {
    return true;
  }
  return navigator.onLine;
}

export function NetworkStatusBanner() {
  const { locale } = useAppAppearance();
  const { isRealtimeDisconnected } = useBackendMode();
  const isAr = locale === "ar";
  const [browserOffline, setBrowserOffline] = useState(
    () => !readInitialOnlineState(),
  );
  const isDisconnected = browserOffline || isRealtimeDisconnected;
  const [prevDisconnected, setPrevDisconnected] = useState(isDisconnected);
  const [showReconnected, setShowReconnected] = useState(false);

  if (prevDisconnected !== isDisconnected) {
    setPrevDisconnected(isDisconnected);
    setShowReconnected(!isDisconnected);
  }

  useEffect(() => {
    let cancelled = false;

    const handleOffline = () => {
      setBrowserOffline(true);
    };

    const handleOnline = () => {
      setBrowserOffline(false);
    };

    const handleResumeCheck = () => {
      if (document.visibilityState === "hidden") {
        return;
      }
      if (readInitialOnlineState()) {
        setBrowserOffline(false);
        return;
      }
      void probeNetworkReachability(1200).then((reachable) => {
        if (!cancelled && reachable) {
          setBrowserOffline(false);
        }
      });
    };

    const connection = getBrowserNetworkConnection();
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleResumeCheck);
    window.addEventListener("pageshow", handleResumeCheck);
    document.addEventListener("visibilitychange", handleResumeCheck);
    connection?.addEventListener?.("change", handleResumeCheck);

    return () => {
      cancelled = true;
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleResumeCheck);
      window.removeEventListener("pageshow", handleResumeCheck);
      document.removeEventListener("visibilitychange", handleResumeCheck);
      connection?.removeEventListener?.("change", handleResumeCheck);
    };
  }, []);

  useEffect(() => {
    if (!showReconnected) {
      return;
    }
    const timer = window.setTimeout(() => {
      setShowReconnected(false);
    }, RECONNECTED_DURATION_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [showReconnected]);

  const bannerState: NetworkBannerState = isDisconnected
    ? "offline"
    : showReconnected
      ? "reconnected"
      : "hidden";

  if (bannerState === "hidden") {
    return null;
  }

  const isOffline = bannerState === "offline";

  return (
    <div
      role="status"
      aria-live="polite"
      data-no-print="true"
      className="pointer-events-none fixed inset-x-4 top-[calc(var(--nav-bar-offset,0px)+var(--menu-dock-offset,0px)+0.5rem)] z-[60] flex justify-center transition-[top] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
    >
      <div className="inline-flex max-w-fit items-center gap-2 rounded-full border border-pass-border bg-pass px-4 py-2 text-xs font-bold text-pass-foreground shadow-dock">
        {isOffline ? (
          <>
            <span className="relative flex size-2 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-primary" />
            </span>
            <span>
              {isAr
                ? "لا يوجد اتصال بالإنترنت · جاري إعادة الاتصال..."
                : "You're offline · Reconnecting…"}
            </span>
          </>
        ) : (
          <>
            <span
              aria-hidden="true"
              className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full bg-status-ready text-white"
            >
              <svg viewBox="0 0 12 12" className="size-2.5" fill="none">
                <path
                  d="M2.5 6.25L4.8 8.5L9.5 3.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span>{isAr ? "تم استعادة الاتصال" : "Back online"}</span>
          </>
        )}
      </div>
    </div>
  );
}
