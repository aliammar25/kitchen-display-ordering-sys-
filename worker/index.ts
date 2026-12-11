/**
 * Copyright (c) 2026 Ahmed Hesham. All rights reserved.
 * Shared for DEPI internship evaluation only. Not licensed for reuse. See LICENSE.
 */
/** Cloudflare Worker edge entrypoint (configured in wrangler.jsonc). */
interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv {
  readonly ASSETS: AssetsBinding;
}

type ClientErrorKind = "error" | "unhandledrejection" | "boundary";

interface RawClientErrorBody {
  readonly kind?: unknown;
  readonly message?: unknown;
  readonly stack?: unknown;
  readonly route?: unknown;
  readonly release?: unknown;
}

const MAX_BODY_BYTES = 8192;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_REPORTS_PER_IP_PER_WINDOW = 30;
const ipErrorWindows = new Map<string, { count: number; resetAt: number }>();
const VALID_KINDS = new Set<string>([
  "error",
  "unhandledrejection",
  "boundary",
]);

function isIpRateLimited(request: Request): boolean {
  const clientIp =
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "";
  if (!clientIp) {
    return false;
  }
  const now = Date.now();
  const existing = ipErrorWindows.get(clientIp);
  if (!existing || now >= existing.resetAt) {
    if (ipErrorWindows.size > 500) {
      ipErrorWindows.clear();
    }
    ipErrorWindows.set(clientIp, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return false;
  }
  existing.count += 1;
  return existing.count > MAX_REPORTS_PER_IP_PER_WINDOW;
}

function redactSecrets(text: string): string {
  return text
    .replaceAll(/\/reserve\/manage\/[^\s/?#"'`]+/gi, "/reserve/manage/:token")
    .replaceAll(/pi_[A-Za-z0-9]+_secret_[A-Za-z0-9]+/g, "[redacted_stripe_secret]")
    .replaceAll(
      /((?:payment_intent_)?client_secret|manageToken|sessionToken|token)=[^&\s"'`]+/gi,
      "$1=[redacted]",
    );
}

function clampText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0
    ? redactSecrets(trimmed).slice(0, maxLength)
    : undefined;
}

function sanitizeRoute(value: unknown): string | undefined {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) {
    return undefined;
  }
  const pathOnly = raw.split(/[?#]/)[0]?.trim();
  if (!pathOnly) {
    return undefined;
  }
  return pathOnly
    .replace(/^\/reserve\/manage\/[^/]+/i, "/reserve/manage/:token")
    .replace(/^\/track\/[^/]+/i, "/track/:orderId")
    .slice(0, 200);
}

async function readBoundedText(
  request: Request,
  maxBytes: number,
): Promise<
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly status: 400 | 413 }
> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const parsedLen = Number(declared);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      return { ok: false, status: 413 };
    }
  }

  if (!request.body) {
    return { ok: false, status: 400 };
  }

  const reader = request.body.getReader();
  const chunks: Array<Uint8Array> = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    return { ok: false, status: 400 };
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

async function handleClientError(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }
  if (isIpRateLimited(request)) {
    return new Response(null, { status: 429 });
  }

  const bodyResult = await readBoundedText(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return new Response(null, { status: bodyResult.status });
  }
  const rawBody = bodyResult.text;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return new Response(null, { status: 400 });
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return new Response(null, { status: 400 });
  }

  const record = parsed as RawClientErrorBody;
  const message = clampText(record.message, 400);
  if (!message) {
    return new Response(null, { status: 400 });
  }

  const kind: ClientErrorKind =
    typeof record.kind === "string" && VALID_KINDS.has(record.kind)
      ? (record.kind as ClientErrorKind)
      : "error";

  console.error(
    JSON.stringify({
      event: "client_error",
      kind,
      message,
      stack: clampText(record.stack, 1500),
      route: sanitizeRoute(record.route),
      release: clampText(record.release, 40),
      ts: new Date().toISOString(),
    }),
  );

  return new Response(null, { status: 204 });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/client-error") {
      return handleClientError(request);
    }
    return env.ASSETS.fetch(request);
  },
};
