/** Real internet connectivity probe (`public/network-probe.txt`). */
export interface NetworkInformationLike {
  addEventListener?: (type: "change", listener: () => void) => void;
  removeEventListener?: (type: "change", listener: () => void) => void;
}

interface NavigatorWithConnection extends Navigator {
  readonly connection?: NetworkInformationLike;
  readonly mozConnection?: NetworkInformationLike;
  readonly webkitConnection?: NetworkInformationLike;
}

const PROBE_PATH = "/network-probe.txt";

export function getBrowserNetworkConnection(): NetworkInformationLike | null {
  if (typeof navigator === "undefined") {
    return null;
  }
  const nav = navigator as NavigatorWithConnection;
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection ?? null;
}

export function dispatchRealtimeReconnectKick(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new Event("online"));
}

export async function probeNetworkReachability(
  timeoutMs = 1500,
): Promise<boolean> {
  if (typeof fetch !== "function" || typeof window === "undefined") {
    return typeof navigator === "undefined" ? true : navigator.onLine;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${PROBE_PATH}?_=${Date.now()}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}
