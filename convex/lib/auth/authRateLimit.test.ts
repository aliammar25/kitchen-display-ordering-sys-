import { describe, expect, it } from "vitest";
import {
  canEnterStaffPortal,
  decideOtpRequestBudget,
  evaluateRateLimitWindow,
  OTP_REQUEST_EMAIL_MAX,
  OTP_REQUEST_GLOBAL_MAX,
  type RateLimitPolicy,
  type RateLimitSnapshot,
} from "./authRateLimit";

describe("evaluateRateLimitWindow", () => {
  const policy: RateLimitPolicy = {
    maxAttempts: 3,
    windowMs: 60_000,
    lockoutMs: 120_000,
  };

  it("allows attempts within the window up to maxAttempts", () => {
    const t0 = 1_000_000;
    const first = evaluateRateLimitWindow(null, policy, t0);
    expect(first.allowed).toBe(true);
    expect(first.nextCount).toBe(1);

    const second = evaluateRateLimitWindow(
      { count: first.nextCount, windowStartMs: first.nextWindowStartMs },
      policy,
      t0 + 1000,
    );
    expect(second.allowed).toBe(true);
    expect(second.nextCount).toBe(2);

    const third = evaluateRateLimitWindow(
      { count: second.nextCount, windowStartMs: second.nextWindowStartMs },
      policy,
      t0 + 2000,
    );
    expect(third.allowed).toBe(true);
    expect(third.nextCount).toBe(3);
  });

  it("blocks and locks out once maxAttempts is exceeded", () => {
    const t0 = 1_000_000;
    const blocked = evaluateRateLimitWindow(
      { count: 3, windowStartMs: t0 },
      policy,
      t0 + 5000,
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(120);
    expect(blocked.nextLockedUntilMs).toBe(t0 + 5000 + 120_000);

    // Subsequent call during lockout remains blocked with remaining time
    const duringLockout = evaluateRateLimitWindow(
      {
        count: blocked.nextCount,
        windowStartMs: blocked.nextWindowStartMs,
        lockedUntilMs: blocked.nextLockedUntilMs,
      },
      policy,
      t0 + 65_000,
    );
    expect(duringLockout.allowed).toBe(false);
    expect(duringLockout.retryAfterSec).toBe(60);
  });

  it("resets cleanly after the window and lockout expire", () => {
    const t0 = 1_000_000;
    const afterExpiry = evaluateRateLimitWindow(
      {
        count: 4,
        windowStartMs: t0,
        lockedUntilMs: t0 + 120_000,
      },
      policy,
      t0 + 125_000,
    );
    expect(afterExpiry.allowed).toBe(true);
    expect(afterExpiry.nextCount).toBe(1);
    expect(afterExpiry.nextLockedUntilMs).toBeUndefined();
  });
});

describe("decideOtpRequestBudget", () => {
  const now = 2_000_000_000;

  it("refuses a code inside the 30-second cooldown without spending the shared budget", () => {
    const decision = decideOtpRequestBudget({
      global: null,
      latestEmailRequestAtMs: now - 10_000,
      recentEmailRequestCount: 1,
      now,
    });
    expect(decision).toEqual({ allowed: false, retryAfterSec: 20 });
  });

  it("refuses the sixth code for one address inside 15 minutes", () => {
    const decision = decideOtpRequestBudget({
      global: null,
      latestEmailRequestAtMs: now - 5 * 60 * 1000,
      recentEmailRequestCount: OTP_REQUEST_EMAIL_MAX,
      now,
    });
    expect(decision).toEqual({ allowed: false, retryAfterSec: 120 });
  });

  it("checks the per-email gate before the shared budget, so a reject costs nobody else", () => {
    // Shared budget is already full for this window; the address is still cooling down.
    const fullGlobal: RateLimitSnapshot = { count: OTP_REQUEST_GLOBAL_MAX, windowStartMs: now - 60_000 };
    const decision = decideOtpRequestBudget({
      global: fullGlobal,
      latestEmailRequestAtMs: now - 15_000,
      recentEmailRequestCount: 2,
      now,
    });
    // 15s of the 30s cooldown left, not the rest of the shared window.
    expect(decision).toEqual({ allowed: false, retryAfterSec: 15 });
  });

  it("blocks once the shared budget is used up", () => {
    const decision = decideOtpRequestBudget({
      global: { count: OTP_REQUEST_GLOBAL_MAX, windowStartMs: now - 60_000 },
      recentEmailRequestCount: 0,
      now,
    });
    expect(decision).toEqual({ allowed: false, retryAfterSec: 540 });
  });

  it("allows a full house of 200 codes per shared window and refills after it", () => {
    let global: RateLimitSnapshot | null = null;
    const windowStartMs = now;
    for (let request = 0; request < OTP_REQUEST_GLOBAL_MAX; request += 1) {
      const decision = decideOtpRequestBudget({
        global,
        recentEmailRequestCount: 0,
        now: windowStartMs + request,
      });
      expect(decision.allowed).toBe(true);
      if (decision.allowed) {
        global = decision.nextGlobal;
      }
    }
    expect(global?.count).toBe(OTP_REQUEST_GLOBAL_MAX);

    const overBudget = decideOtpRequestBudget({
      global,
      recentEmailRequestCount: 0,
      now: windowStartMs + OTP_REQUEST_GLOBAL_MAX + 1,
    });
    expect(overBudget.allowed).toBe(false);

    // The fixed window ends 10 minutes after its first request.
    const nextWindow = decideOtpRequestBudget({
      global,
      recentEmailRequestCount: 0,
      now: windowStartMs + 10 * 60 * 1000,
    });
    expect(nextWindow).toEqual({
      allowed: true,
      nextGlobal: {
        count: 1,
        windowStartMs: windowStartMs + 10 * 60 * 1000,
        lockedUntilMs: undefined,
      },
    });
  });
});

describe("canEnterStaffPortal", () => {
  it("allows bootstrap admins, staff roles, and active staff invites", () => {
    expect(canEnterStaffPortal({ isBootstrapAdmin: true })).toBe(true);
    expect(
      canEnterStaffPortal({ isBootstrapAdmin: false, existingRole: "cashier" }),
    ).toBe(true);
    expect(
      canEnterStaffPortal({ isBootstrapAdmin: false, existingRole: "kitchen" }),
    ).toBe(true);
    expect(
      canEnterStaffPortal({ isBootstrapAdmin: false, existingRole: "admin" }),
    ).toBe(true);
    expect(
      canEnterStaffPortal({
        isBootstrapAdmin: false,
        existingRole: "customer",
        activeInviteRole: "cashier",
      }),
    ).toBe(true);
  });

  it("denies unknown emails and customer accounts without an active invite", () => {
    expect(canEnterStaffPortal({ isBootstrapAdmin: false })).toBe(false);
    expect(
      canEnterStaffPortal({
        isBootstrapAdmin: false,
        existingRole: "customer",
      }),
    ).toBe(false);
  });
});
