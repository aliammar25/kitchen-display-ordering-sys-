import { afterEach, describe, expect, it } from "vitest";
import {
  evaluateTurnstileSiteverify,
  verifyTurnstileToken,
} from "./turnstile";

describe("Turnstile verification security", () => {
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalDisabled = process.env.TURNSTILE_DISABLED;

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.TURNSTILE_SECRET_KEY;
    } else {
      process.env.TURNSTILE_SECRET_KEY = originalSecret;
    }
    if (originalDisabled === undefined) {
      delete process.env.TURNSTILE_DISABLED;
    } else {
      process.env.TURNSTILE_DISABLED = originalDisabled;
    }
  });

  it("fails closed when TURNSTILE_SECRET_KEY is missing and opt-out is not enabled", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_DISABLED;
    await expect(verifyTurnstileToken("some-token", "reserve")).resolves.toBe(
      false,
    );
  });

  it("rejects missing tokens when secret is configured", async () => {
    process.env.TURNSTILE_SECRET_KEY = "test-secret";
    delete process.env.TURNSTILE_DISABLED;
    await expect(verifyTurnstileToken(undefined, "reserve")).resolves.toBe(
      false,
    );
    await expect(verifyTurnstileToken("", "reserve")).resolves.toBe(false);
  });

  it("allows bypass only when TURNSTILE_DISABLED=1 is explicitly set", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    process.env.TURNSTILE_DISABLED = "1";
    await expect(verifyTurnstileToken(undefined, "reserve")).resolves.toBe(
      true,
    );
  });

  it("enforces success, action match, and hostname allowlist strictly", () => {
    expect(
      evaluateTurnstileSiteverify(
        { success: true, action: "reserve", hostname: "krave.example" },
        "reserve",
        ["krave.example"],
      ),
    ).toBe(true);
    expect(
      evaluateTurnstileSiteverify(
        { success: false, action: "reserve", hostname: "krave.example" },
        "reserve",
        ["krave.example"],
      ),
    ).toBe(false);
    expect(
      evaluateTurnstileSiteverify(
        { success: true, action: "waitlist", hostname: "krave.example" },
        "reserve",
        ["krave.example"],
      ),
    ).toBe(false);
    expect(
      evaluateTurnstileSiteverify(
        { success: true, action: "reserve", hostname: "evil.example" },
        "reserve",
        ["krave.example"],
      ),
    ).toBe(false);
    expect(
      evaluateTurnstileSiteverify(
        { success: true, action: "reserve" },
        "reserve",
        [],
      ),
    ).toBe(true);
  });
});
