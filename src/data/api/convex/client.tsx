/** Singleton ConvexReactClient initialization and context wrapper. */
import {
  ConvexProvider,
  ConvexReactClient,
  useConvexConnectionState,
} from "convex/react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  dispatchRealtimeReconnectKick,
  getBrowserNetworkConnection,
  probeNetworkReachability,
} from "@/lib/network-probe";

const DISCONNECT_GRACE_MS = 900;
const INITIAL_CONNECT_GRACE_MS = 3000;
const RECONNECT_KICK_THROTTLE_MS = 1200;
const RECONNECT_PROBE_DELAYS_MS = [650, 1800, 3500, 6000, 10_000] as const;

function ConvexConnectionBridge({
  onDisconnectChange,
}: {
  readonly onDisconnectChange?: (disconnected: boolean) => void;
}) {
  const { hasEverConnected, isWebSocketConnected } = useConvexConnectionState();
  const lastKickAtRef = useRef(0);

  useEffect(() => {
    if (!onDisconnectChange) {
      return;
    }
    if (isWebSocketConnected) {
      onDisconnectChange(false);
      return;
    }
    const graceMs = hasEverConnected
      ? DISCONNECT_GRACE_MS
      : INITIAL_CONNECT_GRACE_MS;
    const timer = window.setTimeout(() => {
      onDisconnectChange(true);
    }, graceMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [hasEverConnected, isWebSocketConnected, onDisconnectChange]);

  useEffect(() => {
    if (isWebSocketConnected) {
      return;
    }

    let cancelled = false;
    let probeTimer: number | null = null;
    let probeAttempt = 0;
    let dispatchingSyntheticKick = false;

    const kickReconnect = () => {
      if (cancelled) {
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return;
      }
      const now = Date.now();
      if (now - lastKickAtRef.current < RECONNECT_KICK_THROTTLE_MS) {
        return;
      }
      lastKickAtRef.current = now;
      dispatchingSyntheticKick = true;
      try {
        dispatchRealtimeReconnectKick();
      } finally {
        dispatchingSyntheticKick = false;
      }
    };

    const scheduleNextProbe = () => {
      if (cancelled) {
        return;
      }
      if (probeTimer !== null) {
        window.clearTimeout(probeTimer);
        probeTimer = null;
      }
      if (probeAttempt >= RECONNECT_PROBE_DELAYS_MS.length) {
        return;
      }
      const delayMs = RECONNECT_PROBE_DELAYS_MS[probeAttempt]!;
      probeAttempt += 1;
      probeTimer = window.setTimeout(() => {
        probeTimer = null;
        if (cancelled) {
          return;
        }
        if (
          document.visibilityState === "hidden" ||
          (typeof navigator !== "undefined" && !navigator.onLine)
        ) {
          return;
        }
        void probeNetworkReachability(1500).then((reachable) => {
          if (cancelled) {
            return;
          }
          if (reachable) {
            kickReconnect();
          }
          scheduleNextProbe();
        });
      }, delayMs);
    };

    const handleResumeSignal = () => {
      if (document.visibilityState === "hidden") {
        return;
      }
      probeAttempt = 0;
      kickReconnect();
      scheduleNextProbe();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        handleResumeSignal();
      }
    };

    const handleBrowserOnline = () => {
      if (dispatchingSyntheticKick || document.visibilityState === "hidden") {
        return;
      }
      probeAttempt = 0;
      scheduleNextProbe();
    };

    const connection = getBrowserNetworkConnection();
    window.addEventListener("online", handleBrowserOnline);
    window.addEventListener("focus", handleResumeSignal);
    window.addEventListener("pageshow", handleResumeSignal);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    connection?.addEventListener?.("change", handleResumeSignal);

    scheduleNextProbe();

    return () => {
      cancelled = true;
      if (probeTimer !== null) {
        window.clearTimeout(probeTimer);
      }
      window.removeEventListener("online", handleBrowserOnline);
      window.removeEventListener("focus", handleResumeSignal);
      window.removeEventListener("pageshow", handleResumeSignal);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      connection?.removeEventListener?.("change", handleResumeSignal);
    };
  }, [isWebSocketConnected]);

  return null;
}

export function ConvexClientProvider({
  url,
  onDisconnectChange,
  children,
}: {
  readonly url: string;
  readonly onDisconnectChange?: (disconnected: boolean) => void;
  readonly children: ReactNode;
}) {
  const client = useMemo(() => new ConvexReactClient(url), [url]);
  const mountedClientRef = useRef<ConvexReactClient | null>(null);

  useEffect(() => {
    mountedClientRef.current = client;
    return () => {
      mountedClientRef.current = null;
      queueMicrotask(() => {
        if (mountedClientRef.current !== client) {
          void client.close();
        }
      });
    };
  }, [client]);

  return (
    <ConvexProvider client={client}>
      <ConvexConnectionBridge onDisconnectChange={onDisconnectChange} />
      {children}
    </ConvexProvider>
  );
}
