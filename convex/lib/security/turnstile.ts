// Cloudflare Turnstile server-side verification.
//
// Convex only allows network I/O inside actions, so this helper must be called
// from an `action` (never from a mutation or query). Mutations that need bot
// protection are exposed through a thin action wrapper that verifies first and
// then delegates to an internal mutation.

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

interface TurnstileSiteverifyResponse {
  readonly success?: boolean;
  readonly action?: string;
  readonly hostname?: string;
  readonly "error-codes"?: ReadonlyArray<string>;
}

function parseAllowedHosts(raw: string | undefined): ReadonlyArray<string> {
  return (raw ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

export function evaluateTurnstileSiteverify(
  data: TurnstileSiteverifyResponse,
  expectedAction: string,
  allowedHosts: ReadonlyArray<string>,
): boolean {
  if (data.success !== true) {
    return false;
  }
  // The widget always sends an action; a mismatch means the token was
  // minted for a different form and must not be reused here.
  if (data.action !== expectedAction) {
    return false;
  }
  if (
    allowedHosts.length > 0 &&
    (!data.hostname || !allowedHosts.includes(data.hostname.toLowerCase()))
  ) {
    return false;
  }
  return true;
}

/**
 * Verifies a Turnstile token for a specific widget action.
 *
 * Returns `true` only when the token is valid. Verification fails closed when
 * `TURNSTILE_SECRET_KEY` is not configured; set `TURNSTILE_DISABLED=1` to skip
 * the check in local development so a missing secret cannot lock every visitor
 * out.
 */
export async function verifyTurnstileToken(
  token: string | undefined,
  expectedAction: string,
): Promise<boolean> {
  // Explicit opt-out for local development only. The bypass is never inferred
  // from a missing secret, so a misconfigured production deploy fails closed
  // instead of silently disabling bot protection.
  if (process.env.TURNSTILE_DISABLED === "1") {
    return true;
  }
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    console.warn(
      "[turnstile] TURNSTILE_SECRET_KEY is not configured; rejecting request.",
    );
    return false;
  }
  if (!token) {
    return false;
  }

  const allowedHosts = parseAllowedHosts(process.env.TURNSTILE_HOSTNAMES);

  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret, response: token }).toString(),
    });
    if (!response.ok) {
      return false;
    }
    const data = (await response.json()) as TurnstileSiteverifyResponse;
    return evaluateTurnstileSiteverify(data, expectedAction, allowedHosts);
  } catch {
    return false;
  }
}
