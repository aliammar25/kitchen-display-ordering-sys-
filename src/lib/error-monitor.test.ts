/** Tests for Error monitor. */
import { describe, expect, it } from "vitest";
import { buildClientErrorPayload, reportClientError } from "./error-monitor";

describe("client error monitor", () => {
  it("normalizes Error instances, clamps fields, and strips route query/hash", () => {
    const err = new Error("  " + "A".repeat(500));
    const payload = buildClientErrorPayload(err, {
      kind: "boundary",
      route: "/checkout/return?payment_intent_client_secret=pi_secret#frag",
    });

    expect(payload).not.toBeNull();
    expect(payload?.kind).toBe("boundary");
    expect(payload?.message.length).toBe(400);
    expect(payload?.route).toBe("/checkout/return");
    expect(payload?.stack).toBeDefined();
    expect(payload?.release).toBe(__APP_VERSION__);
    expect(payload?.release).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("redacts reservation manage tokens, track IDs, and Stripe secrets before sending", () => {
    const err = new Error(
      "Crash on /reserve/manage/secret-manage-token-abc with pi_999_secret_leak",
    );
    const payload = buildClientErrorPayload(err, {
      kind: "error",
      route: "/reserve/manage/secret-manage-token-abc?token=abc",
    });

    expect(payload).not.toBeNull();
    expect(payload?.route).toBe("/reserve/manage/:token");
    expect(payload?.message).not.toContain("secret-manage-token-abc");
    expect(payload?.message).not.toContain("pi_999_secret_leak");
    expect(payload?.message).toContain("/reserve/manage/:token");
    expect(payload?.message).toContain("[redacted_stripe_secret]");
  });

  it("drops empty errors and suppresses network reports on dev/localhost", async () => {
    expect(buildClientErrorPayload("   ")).toBeNull();
    expect(buildClientErrorPayload(null)).toBeNull();
    await expect(reportClientError(new Error("local dev error"))).resolves.toBe(
      false,
    );
  });
});
