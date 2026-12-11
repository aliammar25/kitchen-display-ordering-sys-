/** Production browser crash monitor (installed once in `src/main.tsx`). */
export type ClientErrorKind = "error" | "unhandledrejection" | "boundary";

export interface ClientErrorPayload {
  readonly kind: ClientErrorKind;
  readonly message: string;
  readonly stack?: string;
  readonly route: string;
  readonly release?: string;
}

const ENDPOINT = "/api/client-error";
const MAX_REPORTS_PER_SESSION = 10;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const reportedFingerprints = new Set<string>();
const pendingFingerprints = new Set<string>();
let installed = false;

function isProductionHost(): boolean {
  if (import.meta.env.DEV || typeof window === "undefined") {
    return false;
  }
  return !LOCAL_HOSTS.has(window.location.hostname);
}

function redactClientSecrets(text: string): string {
  return text
    .replaceAll(/\/reserve\/manage\/[^\s/?#"'`]+/gi, "/reserve/manage/:token")
    .replaceAll(/pi_[A-Za-z0-9]+_secret_[A-Za-z0-9]+/g, "[redacted_stripe_secret]")
    .replaceAll(
      /((?:payment_intent_)?client_secret|manageToken|sessionToken|token)=[^&\s"'`]+/gi,
      "$1=[redacted]",
    );
}

function sanitizeClientRoute(rawRoute: string): string {
  const pathOnly = rawRoute.split(/[?#]/)[0]?.trim() || "/";
  return pathOnly
    .replace(/^\/reserve\/manage\/[^/]+/i, "/reserve/manage/:token")
    .replace(/^\/track\/[^/]+/i, "/track/:orderId")
    .slice(0, 200);
}

export function buildClientErrorPayload(
  error: unknown,
  context?: {
    readonly kind?: ClientErrorKind;
    readonly route?: string;
  },
): ClientErrorPayload | null {
  const kind: ClientErrorKind = context?.kind ?? "error";
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : error &&
            typeof error === "object" &&
            "message" in error &&
            typeof error.message === "string"
          ? error.message
          : "";
  const message = redactClientSecrets(rawMessage.trim()).slice(0, 400);
  if (!message) {
    return null;
  }

  const stack =
    error instanceof Error && typeof error.stack === "string"
      ? redactClientSecrets(error.stack.trim()).slice(0, 1500) || undefined
      : undefined;
  const fallbackRoute =
    typeof window !== "undefined" ? window.location.pathname : "/";
  const route = sanitizeClientRoute(context?.route ?? fallbackRoute);
  const appVersion =
    typeof __APP_VERSION__ === "string" ? __APP_VERSION__.trim() : "";
  const release = appVersion.length > 0 ? appVersion.slice(0, 40) : undefined;

  return { kind, message, stack, route, release };
}

async function sendClientErrorPayload(
  payload: ClientErrorPayload,
): Promise<boolean> {
  try {
    const body = JSON.stringify(payload);
    if (typeof fetch === "function") {
      const signal =
        typeof AbortSignal !== "undefined" &&
        typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(5000)
          : undefined;
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
        signal,
      });
      return response.ok;
    }
    return false;
  } catch {
    return false;
  }
}

export async function reportClientError(
  error: unknown,
  context?: {
    readonly kind?: ClientErrorKind;
    readonly route?: string;
  },
): Promise<boolean> {
  if (
    !isProductionHost() ||
    reportedFingerprints.size + pendingFingerprints.size >=
      MAX_REPORTS_PER_SESSION
  ) {
    return false;
  }
  const payload = buildClientErrorPayload(error, context);
  if (!payload) {
    return false;
  }
  const fingerprint = `${payload.kind}|${payload.route}|${payload.message.slice(0, 120)}`;
  if (
    reportedFingerprints.has(fingerprint) ||
    pendingFingerprints.has(fingerprint)
  ) {
    return false;
  }
  pendingFingerprints.add(fingerprint);
  try {
    const delivered = await sendClientErrorPayload(payload);
    if (delivered) {
      reportedFingerprints.add(fingerprint);
    }
    return delivered;
  } finally {
    pendingFingerprints.delete(fingerprint);
  }
}

export function installClientErrorMonitor(): void {
  if (installed || !isProductionHost()) {
    return;
  }
  installed = true;

  window.addEventListener("error", (event) => {
    void reportClientError(event.error ?? event.message, { kind: "error" });
  });

  window.addEventListener("unhandledrejection", (event) => {
    void reportClientError(event.reason, { kind: "unhandledrejection" });
  });
}
