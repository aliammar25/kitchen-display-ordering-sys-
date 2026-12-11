/**
 * Internal-only reservation & waitlist database writes (`internalMutation`).
 *
 * Why these are `internalMutation` instead of public `mutation`:
 * Browsers CANNOT call `internalMutation` directly. The only way to reach these writes is
 * through the public `action`s in `convex/reservations.ts`, which verify the visitor's
 * Cloudflare Turnstile bot token first.
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { handleCreateReservation } from "./lib/reservations/reservationMutations";
import { isValidEmailAddress } from "./lib/security/validation";
import {
  reservationOccasionValidator,
  seatingPreferenceValidator,
} from "./validators";

// Internal writes live in their own module so the public Turnstile actions in
// `reservations.ts` can reference them without a circular type dependency.

export const createReservationInternal = internalMutation({
  args: {
    sessionToken: v.optional(v.string()),
    name: v.string(),
    phone: v.string(),
    email: v.string(),
    date: v.string(),
    time: v.string(),
    guests: v.number(),
    occasion: v.optional(reservationOccasionValidator),
    seatingZone: v.optional(seatingPreferenceValidator),
    specialRequest: v.optional(v.string()),
    originUrl: v.optional(v.string()),
    locale: v.optional(v.union(v.literal("en"), v.literal("ar"))),
  },
  handler: async (ctx, args) => handleCreateReservation(ctx, args),
});

export const joinWaitlistInternal = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const normalized = args.email.trim().toLowerCase().slice(0, 120);
    if (!isValidEmailAddress(normalized)) {
      return { ok: false as const, alreadyJoined: false };
    }
    const existing = await ctx.db
      .query("waitlist")
      .withIndex("by_email", (q) => q.eq("email", normalized))
      .unique();
    if (existing) {
      return { ok: true as const, alreadyJoined: true };
    }
    await ctx.db.insert("waitlist", {
      email: normalized,
      createdAtMs: Date.now(),
    });
    await ctx.scheduler.runAfter(
      0,
      internal.authActions.sendWaitlistConfirmationEmail,
      { email: normalized },
    );
    return { ok: true as const, alreadyJoined: false };
  },
});
