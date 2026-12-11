"use node";
/** Node.js Convex actions for OTP email delivery (Gmail SMTP) and Google ID token verification. */

import { randomBytes, randomInt } from "node:crypto";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { buildReservationTicketEmail } from "./lib/reservations/reservationEmail";
import { buildMagicCodeEmailHtml, buildWaitlistEmailHtml } from "./lib/auth/authEmail";
import { buildOrderCancelledEmail } from "./lib/orders/orderEmail";
import { isEmailConfigured, sendEmail } from "./lib/core/emailTransport";
import { getVenueConfig, resolveAllowedSiteUrl } from "./lib/core/venueConfig";
import {
  orderCancellationCodeValidator,
  orderRefundStatusValidator,
} from "./validators";

interface GoogleTokenInfo {
  readonly email?: string;
  readonly email_verified?: string | boolean;
  readonly name?: string;
  readonly sub?: string;
  readonly aud?: string;
  readonly iss?: string;
}

export const requestEmailMagicCode = action({
  args: {
    email: v.string(),
    name: v.optional(v.string()),
    originUrl: v.optional(v.string()),
    returnPath: v.optional(v.union(v.literal("/account"), v.literal("/staff"))),
  },
  handler: async (
    ctx,
    args,
  ): Promise<
    | {
        readonly ok: true;
        readonly delivery: "email";
        readonly expiresInMinutes: number;
      }
    | {
        readonly ok: false;
        readonly errorEn: string;
        readonly errorAr: string;
      }
  > => {
    const normalizedEmail = args.email.trim().toLowerCase().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return {
        ok: false,
        errorEn: "Enter a valid email address.",
        errorAr: "اكتب بريد إلكتروني صحيح.",
      };
    }

    if (!isEmailConfigured()) {
      return {
        ok: false,
        errorEn: "Email sign-in is temporarily unavailable. Please try again later.",
        errorAr: "إرسال كود الإيميل غير متاح حاليا. جرب تاني بعد شوية.",
      };
    }

    const code = String(randomInt(100_000, 1_000_000));
    const magicToken = randomBytes(24).toString("hex");

    const challengeResult = await ctx.runMutation(
      internal.auth.createEmailChallengeInternal,
      {
        email: normalizedEmail,
        name: args.name?.trim().slice(0, 40) || undefined,
        code,
        magicToken,
      },
    );
    if (!challengeResult.ok) {
      return {
        ok: false,
        errorEn: `Please wait ${challengeResult.retryAfterSec}s before requesting another code.`,
        errorAr: `انتظر ${challengeResult.retryAfterSec} ثانية قبل طلب كود جديد.`,
      };
    }

    const venue = getVenueConfig();
    const siteUrl = resolveAllowedSiteUrl(args.originUrl);
    const logoUrl = `${siteUrl}${venue.emailLogoPathEn}`;
    const safeReturnPath = args.returnPath === "/staff" ? "/staff" : "/account";
    const magicLinkUrl = `${siteUrl}${safeReturnPath}?magic=${encodeURIComponent(magicToken)}`;

    try {
      const emailHtml = buildMagicCodeEmailHtml({
        code,
        logoUrl,
        magicLinkUrl,
        normalizedEmail,
        venue,
      });

      const result = await sendEmail({
        fromName: venue.brandNameEn,
        toEmail: normalizedEmail,
        subject: `${code} is your Krave sign-in code`,
        text: `Your Krave sign-in code is ${code}. It expires in 10 minutes.\n\nOr sign in directly: ${magicLinkUrl}`,
        html: emailHtml,
      });

      if (result.sent) {
        return { ok: true, delivery: "email", expiresInMinutes: 10 };
      }

    } catch {
      // Handled cleanly below without ever exposing the OTP code
    }

    return {
      ok: false,
      errorEn: "Could not send the sign-in email right now. Please try again.",
      errorAr: "تعذر إرسال كود الدخول على الإيميل حاليا. جرب تاني.",
    };
  },
});

export const signInWithGoogle = action({
  args: {
    idToken: v.string(),
    guestFavorites: v.optional(v.array(v.string())),
    portal: v.optional(v.union(v.literal("customer"), v.literal("staff"))),
  },
  handler: async (
    ctx,
    args,
  ): Promise<
    | {
        readonly ok: true;
        readonly sessionToken: string;
        readonly account: {
          readonly id: string;
          readonly name: string;
          readonly firstName?: string;
          readonly lastName?: string;
          readonly email: string;
          readonly phone?: string;
          readonly gender?: "male" | "female" | "prefer-not-to-say";
          readonly birthday?: string;
          readonly avatarId: number;
          readonly avatarStyle?: "face" | "initials";
          readonly avatarImageUrl?: string;
          readonly dietaryNote: string;
          readonly role: "customer" | "kitchen" | "floor" | "cashier" | "admin";
          readonly joinedAtIso: string;
        };
      }
    | {
        readonly ok: false;
        readonly errorCode?: "staff_access_denied" | "rate_limited";
        readonly errorEn: string;
        readonly errorAr: string;
      }
  > => {
    const cleanedToken = args.idToken.trim();
    if (!cleanedToken) {
      return {
        ok: false,
        errorEn: "Missing Google sign-in token.",
        errorAr: "تعذر استلام بيانات الدخول من Google.",
      };
    }

    let info: GoogleTokenInfo;
    try {
      const response = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(cleanedToken)}`,
        { signal: AbortSignal.timeout(10_000) },
      );
      if (!response.ok) {
        return {
          ok: false,
          errorEn: "Google verification failed. Please try signing in again.",
          errorAr: "فشل التحقق من حساب Google. جرب تاني.",
        };
      }
      info = (await response.json()) as GoogleTokenInfo;
    } catch {
      return {
        ok: false,
        errorEn: "Could not reach Google sign-in right now.",
        errorAr: "تعذر الاتصال بـ Google حاليا.",
      };
    }

    const expectedClientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!expectedClientId || info.aud !== expectedClientId) {
      return {
        ok: false,
        errorEn: "Google client ID mismatch.",
        errorAr: "إعدادات Google OAuth غير متطابقة.",
      };
    }

    if (
      info.iss &&
      info.iss !== "https://accounts.google.com" &&
      info.iss !== "accounts.google.com"
    ) {
      return {
        ok: false,
        errorEn: "Invalid Google token issuer.",
        errorAr: "مصدر تسجيل الدخول من Google غير صالح.",
      };
    }

    const emailVerified =
      info.email_verified === true || info.email_verified === "true";
    if (!info.email || !info.sub || !emailVerified) {
      return {
        ok: false,
        errorEn: "Your Google account must have a verified email address.",
        errorAr: "لازم يكون الإيميل في حساب Google موثق.",
      };
    }

    return ctx.runMutation(internal.auth.completeGoogleSignInInternal, {
      email: info.email,
      name: info.name,
      googleSub: info.sub,
      guestFavorites: args.guestFavorites,
      portal: args.portal,
    });
  },
});

const EMAIL_RETRY_MAX_ATTEMPTS = 3;

function emailRetryDelayMs(attempt: number): number {
  return 2 * 60 * 1000 * 2 ** attempt;
}

async function postEmail(params: {
  readonly toEmail: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}): Promise<{ readonly sent: boolean; readonly retryable?: boolean }> {
  const result = await sendEmail({
    fromName: getVenueConfig().brandNameEn,
    toEmail: params.toEmail,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });
  return result.sent ? { sent: true } : { sent: false, retryable: result.retryable };
}

export const sendReservationConfirmationEmail = internalAction({
  args: {
    event: v.optional(
      v.union(
        v.literal("confirmed"),
        v.literal("updated"),
        v.literal("cancelled"),
        v.literal("reminder"),
        v.literal("missed"),
      ),
    ),
    locale: v.optional(v.union(v.literal("en"), v.literal("ar"))),
    code: v.string(),
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    date: v.string(),
    time: v.string(),
    guests: v.number(),
    manageToken: v.optional(v.string()),
    assignedTableNumbers: v.optional(v.array(v.string())),
    assignedZone: v.optional(v.string()),
    seatingDurationMinutes: v.optional(v.number()),
    occasion: v.optional(v.string()),
    specialRequest: v.optional(v.string()),
    originUrl: v.optional(v.string()),
    /** Retry count after a temporary send failure. */
    attempt: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ readonly sent: boolean }> => {
    const venue = getVenueConfig();
    const siteUrl = resolveAllowedSiteUrl(args.originUrl);
    const logoUrl = `${siteUrl}${args.locale === "ar" ? venue.emailLogoPathAr : venue.emailLogoPathEn}`;
    const manageUrl = args.manageToken
      ? `${siteUrl}/reserve/manage/${encodeURIComponent(args.manageToken)}`
      : `${siteUrl}/account?tab=reservations&code=${encodeURIComponent(args.code)}`;

    const built = buildReservationTicketEmail({
      event: args.event ?? "confirmed",
      locale: args.locale ?? "en",
      code: args.code,
      name: args.name,
      phone: args.phone,
      date: args.date,
      time: args.time,
      guests: args.guests,
      logoUrl,
      manageUrl,
      bookAgainUrl: `${siteUrl}/#reserve`,
      assignedTableNumbers: args.assignedTableNumbers,
      assignedZone: args.assignedZone,
      seatingDurationMinutes: args.seatingDurationMinutes,
      occasion: args.occasion,
      specialRequest: args.specialRequest,
      venue,
    });

    const result = await postEmail({
      toEmail: args.email,
      subject: built.subject,
      text: built.text,
      html: built.html,
    });
    // The manage link lives only in this email for guests without an account: retry
    // a temporary failure a few times (2, 4, then 8 minutes later).
    const attempt = args.attempt ?? 0;
    if (!result.sent && result.retryable && attempt < EMAIL_RETRY_MAX_ATTEMPTS) {
      await ctx.scheduler.runAfter(
        emailRetryDelayMs(attempt),
        internal.authActions.sendReservationConfirmationEmail,
        { ...args, attempt: attempt + 1 },
      );
    }
    return { sent: result.sent };
  },
});

export const sendWaitlistConfirmationEmail = internalAction({
  args: {
    email: v.string(),
  },
  handler: async (_ctx, args): Promise<{ readonly sent: boolean }> => {
    const venue = getVenueConfig();
    const siteUrl = venue.siteUrl;
    const logoUrl = `${siteUrl}${venue.emailLogoPathEn}`;
    const menuUrl = `${siteUrl}/menu`;
    const toEmail = args.email.trim().toLowerCase();

    const emailHtml = buildWaitlistEmailHtml({
      toEmail,
      logoUrl,
      menuUrl,
      brandNameEn: venue.brandNameEn,
      fullAddress: venue.fullAddress,
      operatingHoursLabelEn: venue.operatingHoursLabelEn,
      venue,
    });

    return postEmail({
      toEmail,
      subject: `You're on the ${venue.brandNameEn} delivery list`,
      text: `You're on the ${venue.brandNameEn} delivery list (${toEmail}). We'll email you as soon as home delivery opens in Cairo. Your first delivery order will be free.\n\nBrowse the menu: ${menuUrl}`,
      html: emailHtml,
    });
  },
});

export const sendOrderCancelledEmailInternal = internalAction({
  args: {
    orderId: v.optional(v.id("orders")),
    ticketCode: v.string(),
    tableNumber: v.string(),
    guestName: v.string(),
    toEmail: v.string(),
    totalPiasters: v.number(),
    refundablePiasters: v.number(),
    refundStatus: orderRefundStatusValidator,
    cancellationCode: orderCancellationCodeValidator,
    cancelledReason: v.string(),
    items: v.array(
      v.object({
        nameEn: v.string(),
        nameAr: v.string(),
        quantity: v.number(),
        lineTotalPiasters: v.number(),
        complimentary: v.optional(v.boolean()),
      }),
    ),
    /** Retry count after a temporary send failure. */
    attempt: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ readonly sent: boolean }> => {
    const venue = getVenueConfig();
    const logoUrl = `${venue.siteUrl}${venue.emailLogoPathEn}`;
    const trackUrl = `${venue.siteUrl}/track/${encodeURIComponent(args.ticketCode)}`;
    const built = buildOrderCancelledEmail({
      ticketCode: args.ticketCode,
      tableNumber: args.tableNumber,
      guestName: args.guestName,
      totalPiasters: args.totalPiasters,
      refundablePiasters: args.refundablePiasters,
      refundStatus: args.refundStatus,
      cancellationCode: args.cancellationCode,
      cancelledReason: args.cancelledReason,
      items: args.items,
      logoUrl,
      trackUrl,
      venue,
    });

    const delivery = await postEmail({
      toEmail: args.toEmail,
      subject: built.subject,
      text: built.text,
      html: built.html,
    });
    if (delivery.sent && args.orderId) {
      await ctx.runMutation(internal.orders.markCancellationEmailSentInternal, {
        orderId: args.orderId,
      });
    } else if (!delivery.sent && delivery.retryable) {
      // Actions are never retried automatically by Convex: reschedule with backoff (2, 4, 8 min).
      const attempt = args.attempt ?? 0;
      if (attempt < EMAIL_RETRY_MAX_ATTEMPTS) {
        await ctx.scheduler.runAfter(
          emailRetryDelayMs(attempt),
          internal.authActions.sendOrderCancelledEmailInternal,
          { ...args, attempt: attempt + 1 },
        );
      }
    }
    return { sent: delivery.sent };
  },
});
