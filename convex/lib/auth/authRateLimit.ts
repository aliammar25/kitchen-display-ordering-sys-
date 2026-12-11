/** Fixed-window auth rate limiting and brute-force lockout helpers. */
import type { MutationCtx } from "../../_generated/server";
import type { MemberRole } from "./rbac";

export const OTP_REQUEST_COOLDOWN_MS = 30_000;
export const OTP_REQUEST_EMAIL_MAX = 5;
export const OTP_REQUEST_WINDOW_MS = 15 * 60 * 1000;
/**
 * Shared ceiling on code emails, whatever the address. It protects the mail
 * provider, so it has to sit above a full house asking for codes: a busy Friday
 * dinner is roughly 50 guests plus a shift change, and 40 per 10 minutes locked
 * every email sign-in out mid-service.
 */
export const OTP_REQUEST_GLOBAL_MAX = 200;
export const OTP_REQUEST_GLOBAL_WINDOW_MS = 10 * 60 * 1000;
export const OTP_REQUEST_GLOBAL_KEY = "otp_request:global";

export const GOOGLE_SIGNIN_EMAIL_MAX = 10;
export const GOOGLE_SIGNIN_WINDOW_MS = 15 * 60 * 1000;

export const STAFF_PORTAL_DENIED_MAX = 5;
export const STAFF_PORTAL_DENIED_WINDOW_MS = 15 * 60 * 1000;
export const STAFF_PORTAL_LOCKOUT_MS = 15 * 60 * 1000;

export type AuthPortal = "customer" | "staff";

export interface RateLimitSnapshot {
  readonly count: number;
  readonly windowStartMs: number;
  readonly lockedUntilMs?: number;
}

export interface RateLimitPolicy {
  readonly maxAttempts: number;
  readonly windowMs: number;
  readonly lockoutMs?: number;
}

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSec: number;
  readonly nextCount: number;
  readonly nextWindowStartMs: number;
  readonly nextLockedUntilMs?: number;
}

/**
 * Pure sliding-window + optional lockout evaluator for auth abuse protection.
 */
export function evaluateRateLimitWindow(
  existing: RateLimitSnapshot | null,
  policy: RateLimitPolicy,
  now: number,
): RateLimitDecision {
  if (existing?.lockedUntilMs && existing.lockedUntilMs > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(
        1,
        Math.ceil((existing.lockedUntilMs - now) / 1000),
      ),
      nextCount: existing.count,
      nextWindowStartMs: existing.windowStartMs,
      nextLockedUntilMs: existing.lockedUntilMs,
    };
  }

  const windowExpired =
    !existing || now - existing.windowStartMs >= policy.windowMs;
  const baseCount = windowExpired ? 0 : existing.count;
  const windowStartMs = windowExpired ? now : existing.windowStartMs;
  const nextCount = baseCount + 1;

  if (nextCount > policy.maxAttempts) {
    const lockoutDuration =
      policy.lockoutMs ?? Math.max(1000, policy.windowMs - (now - windowStartMs));
    const nextLockedUntilMs = now + lockoutDuration;
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil(lockoutDuration / 1000)),
      nextCount,
      nextWindowStartMs: windowStartMs,
      nextLockedUntilMs,
    };
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    nextCount,
    nextWindowStartMs: windowStartMs,
    nextLockedUntilMs: undefined,
  };
}

/**
 * Determines whether an authenticated identity is permitted to enter the
 * invite-only `/staff` portal without silently creating a customer account.
 */
export function canEnterStaffPortal(params: {
  readonly isBootstrapAdmin: boolean;
  readonly existingRole?: MemberRole;
  readonly activeInviteRole?: "kitchen" | "floor" | "cashier" | "admin";
}): boolean {
  if (params.isBootstrapAdmin) {
    return true;
  }
  if (params.activeInviteRole) {
    return true;
  }
  return Boolean(params.existingRole && params.existingRole !== "customer");
}

export async function getActiveLockoutRetrySec(
  ctx: MutationCtx,
  key: string,
  now: number,
): Promise<number> {
  const existing = await ctx.db
    .query("authRateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (!existing?.lockedUntilMs || existing.lockedUntilMs <= now) {
    return 0;
  }
  return Math.max(1, Math.ceil((existing.lockedUntilMs - now) / 1000));
}

export async function consumeAuthRateLimit(
  ctx: MutationCtx,
  key: string,
  policy: RateLimitPolicy,
  now: number,
): Promise<{ readonly allowed: boolean; readonly retryAfterSec: number }> {
  const existing = await ctx.db
    .query("authRateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();

  const decision = evaluateRateLimitWindow(
    existing
      ? {
          count: existing.count,
          windowStartMs: existing.windowStartMs,
          lockedUntilMs: existing.lockedUntilMs,
        }
      : null,
    policy,
    now,
  );

  if (existing) {
    await ctx.db.patch("authRateLimits", existing._id, {
      count: decision.nextCount,
      windowStartMs: decision.nextWindowStartMs,
      lockedUntilMs: decision.nextLockedUntilMs,
      updatedAtMs: now,
    });
  } else {
    await ctx.db.insert("authRateLimits", {
      key,
      count: decision.nextCount,
      windowStartMs: decision.nextWindowStartMs,
      lockedUntilMs: decision.nextLockedUntilMs,
      updatedAtMs: now,
    });
  }

  return {
    allowed: decision.allowed,
    retryAfterSec: decision.retryAfterSec,
  };
}

const OTP_REQUEST_GLOBAL_POLICY: RateLimitPolicy = {
  maxAttempts: OTP_REQUEST_GLOBAL_MAX,
  windowMs: OTP_REQUEST_GLOBAL_WINDOW_MS,
};

export type OtpRequestBudgetDecision =
  | {
      readonly allowed: true;
      readonly nextGlobal: RateLimitSnapshot;
    }
  | {
      readonly allowed: false;
      readonly retryAfterSec: number;
    };

/**
 * One email-code request, judged in the order it is paid for.
 *
 * The 30-second cooldown and the 5-per-15-minute cap belong to one address, so a
 * guest tapping "resend" must never spend the shared budget. Only a request that
 * clears the per-email gate may claim a slot in the global window; otherwise one
 * person repeating a rejected request can lock every email sign-in out.
 */
export function decideOtpRequestBudget(params: {
  readonly global: RateLimitSnapshot | null;
  readonly latestEmailRequestAtMs?: number;
  readonly recentEmailRequestCount: number;
  readonly now: number;
}): OtpRequestBudgetDecision {
  const { global, latestEmailRequestAtMs, recentEmailRequestCount, now } =
    params;

  if (latestEmailRequestAtMs !== undefined) {
    const sinceLastMs = now - latestEmailRequestAtMs;
    if (sinceLastMs < OTP_REQUEST_COOLDOWN_MS) {
      return {
        allowed: false,
        retryAfterSec: Math.max(
          1,
          Math.ceil((OTP_REQUEST_COOLDOWN_MS - sinceLastMs) / 1000),
        ),
      };
    }
  }

  if (recentEmailRequestCount >= OTP_REQUEST_EMAIL_MAX) {
    return { allowed: false, retryAfterSec: 120 };
  }

  const globalDecision = evaluateRateLimitWindow(
    global,
    OTP_REQUEST_GLOBAL_POLICY,
    now,
  );
  if (!globalDecision.allowed) {
    return { allowed: false, retryAfterSec: globalDecision.retryAfterSec };
  }

  return {
    allowed: true,
    nextGlobal: {
      count: globalDecision.nextCount,
      windowStartMs: globalDecision.nextWindowStartMs,
      lockedUntilMs: globalDecision.nextLockedUntilMs,
    },
  };
}

/** Reads one bucket so a caller can judge first and only then spend it. */
export async function loadRateLimitSnapshot(
  ctx: MutationCtx,
  key: string,
): Promise<RateLimitSnapshot | null> {
  const row = await ctx.db
    .query("authRateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (!row) {
    return null;
  }
  return {
    count: row.count,
    windowStartMs: row.windowStartMs,
    lockedUntilMs: row.lockedUntilMs,
  };
}

/**
 * Writes the shared code-email budget, and only after `decideOtpRequestBudget`
 * allowed the request. A refused request writes nothing, so retrying against a
 * full bucket cannot push the window forward.
 */
export async function recordOtpGlobalBudget(
  ctx: MutationCtx,
  next: RateLimitSnapshot,
  now: number,
): Promise<void> {
  const existing = await ctx.db
    .query("authRateLimits")
    .withIndex("by_key", (q) => q.eq("key", OTP_REQUEST_GLOBAL_KEY))
    .unique();
  const fields = {
    count: next.count,
    windowStartMs: next.windowStartMs,
    lockedUntilMs: next.lockedUntilMs,
    updatedAtMs: now,
  };
  if (existing) {
    await ctx.db.patch("authRateLimits", existing._id, fields);
    return;
  }
  await ctx.db.insert("authRateLimits", {
    key: OTP_REQUEST_GLOBAL_KEY,
    ...fields,
  });
}

export interface AuthFailureResult {
  readonly ok: false;
  readonly errorCode: "staff_access_denied" | "rate_limited";
  readonly errorEn: string;
  readonly errorAr: string;
}

export function formatRateLimitError(retryAfterSec: number): AuthFailureResult {
  return {
    ok: false,
    errorCode: "rate_limited",
    errorEn: `Too many sign-in attempts. Please wait ${retryAfterSec}s and try again.`,
    errorAr: `محاولات تسجيل دخول كثيرة. انتظر ${retryAfterSec} ثانية وحاول تاني.`,
  };
}

export async function recordDeniedStaffLogin(
  ctx: MutationCtx,
  params: {
    readonly email: string;
    readonly actorName: string;
    readonly provider: "google" | "email";
    readonly now: number;
  },
): Promise<AuthFailureResult> {
  const limit = await consumeAuthRateLimit(
    ctx,
    `staff_denied:${params.email}`,
    {
      maxAttempts: STAFF_PORTAL_DENIED_MAX,
      windowMs: STAFF_PORTAL_DENIED_WINDOW_MS,
      lockoutMs: STAFF_PORTAL_LOCKOUT_MS,
    },
    params.now,
  );

  await ctx.db.insert("auditLogs", {
    actorName: params.actorName.slice(0, 80),
    actorRole: "customer",
    action: "staff_login_denied",
    targetType: "auth",
    targetId: params.email,
    summary: `Unauthorized staff portal sign-in attempt via ${params.provider}`,
    createdAtMs: params.now,
  });

  if (!limit.allowed) {
    return formatRateLimitError(limit.retryAfterSec);
  }

  return {
    ok: false,
    errorCode: "staff_access_denied",
    errorEn:
      "This account isn't authorized for staff access. Ask a Krave manager to invite you, or use Guest sign in.",
    errorAr:
      "هذا الحساب غير مصرح له بدخول الطاقم. اطلب من مدير كريف إرسال دعوة لك، أو استخدم دخول الضيوف.",
  };
}
