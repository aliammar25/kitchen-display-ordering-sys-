"use node";
/**
 * Sends one email through Gmail SMTP (the dedicated Krave Gmail account) when
 * GMAIL_USER and GMAIL_APP_PASSWORD are set. Secrets come only from Convex environment variables.
 */
import nodemailer from "nodemailer";

export interface OutgoingEmail {
  /** Display name for the sender, e.g. "Krave". */
  readonly fromName: string;
  readonly toEmail: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export type EmailSendResult =
  | { readonly sent: true }
  | {
      readonly sent: false;
      /** Worth trying again later (rate limit, timeout, provider outage). */
      readonly retryable: boolean;
    };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function gmailCredentials(): { readonly user: string; readonly pass: string } | null {
  const user = process.env.GMAIL_USER?.trim();
  // Google shows app passwords in groups of four; spaces are not part of it.
  const pass = process.env.GMAIL_APP_PASSWORD?.replaceAll(/\s+/g, "");
  return user && pass ? { user, pass } : null;
}

/** Strips characters that would break a quoted display name in a From header. */
function safeDisplayName(name: string): string {
  return name.replaceAll(/["\r\n<>]/g, "").trim() || "Krave";
}

async function sendWithGmail(
  credentials: { readonly user: string; readonly pass: string },
  email: OutgoingEmail,
  toEmail: string,
): Promise<EmailSendResult> {
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: credentials,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transporter.sendMail({
      from: { name: safeDisplayName(email.fromName), address: credentials.user },
      to: toEmail,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    return { sent: true };
  } catch (error) {
    // SMTP 5xx is a permanent refusal; anything else (timeouts, 4xx) may pass later.
    const code = (error as { readonly responseCode?: number }).responseCode;
    return {
      sent: false,
      retryable: code === undefined || code < 500,
    };
  } finally {
    transporter.close();
  }
}

/** True when the Gmail account credentials are configured. */
export function isEmailConfigured(): boolean {
  return gmailCredentials() !== null;
}

export async function sendEmail(email: OutgoingEmail): Promise<EmailSendResult> {
  const toEmail = email.toEmail.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(toEmail)) {
    return { sent: false, retryable: false };
  }
  const gmail = gmailCredentials();
  if (!gmail) {
    return { sent: false, retryable: false };
  }
  return sendWithGmail(gmail, email, toEmail);
}
