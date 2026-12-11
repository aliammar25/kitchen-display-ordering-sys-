import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isEmailConfigured, sendEmail, type OutgoingEmail } from "./emailTransport";

const EMAIL: OutgoingEmail = {
  fromName: "Krave",
  toEmail: "guest@example.com",
  subject: "Code",
  text: "123456",
  html: "<p>123456</p>",
};

const ENV_KEYS = ["GMAIL_USER", "GMAIL_APP_PASSWORD"] as const;
let savedEnv: Record<string, string | undefined>;

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  delete process.env.GMAIL_USER;
  delete process.env.GMAIL_APP_PASSWORD;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

function configureGmail(): void {
  process.env.GMAIL_USER = "krave@gmail.com";
  // Google shows app passwords in groups of four; spaces are not part of it.
  process.env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop";
}

describe("isEmailConfigured", () => {
  it("is false when Gmail credentials are missing", () => {
    expect(isEmailConfigured()).toBe(false);
  });

  it("is true when GMAIL_USER and GMAIL_APP_PASSWORD are set", () => {
    configureGmail();
    expect(isEmailConfigured()).toBe(true);
  });

  it("is false when only one Gmail credential is set", () => {
    process.env.GMAIL_USER = "krave@gmail.com";
    expect(isEmailConfigured()).toBe(false);
    delete process.env.GMAIL_USER;
    process.env.GMAIL_APP_PASSWORD = "secret";
    expect(isEmailConfigured()).toBe(false);
  });
});

describe("sendEmail (Gmail only)", () => {
  it("returns a non-retryable failure without any network call when Gmail is not configured", async () => {
    const result = await sendEmail(EMAIL);
    expect(result).toEqual({ sent: false, retryable: false });
  });

  it("returns a non-retryable failure for an invalid recipient even when Gmail is configured", async () => {
    configureGmail();
    const result = await sendEmail({ ...EMAIL, toEmail: "not-an-email" });
    expect(result).toEqual({ sent: false, retryable: false });
  });
});
