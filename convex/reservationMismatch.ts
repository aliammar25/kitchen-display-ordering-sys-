/** Staff view of the other bookings behind a "different contact details" flag. */
import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireRole } from "./lib/auth/rbac";
import {
  collectLinkedIdentityBookings,
  emailIdentityKey,
} from "./lib/reservations/reservationIdentity";
import { normalizeEgyptianMobile } from "./lib/security/validation";

type MatchedBy = "phone" | "email" | "account";

export const getIdentityMismatchDetails = query({
  args: { sessionToken: v.string(), reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["cashier", "admin"]);
    const booking = await ctx.db.get("reservations", args.reservationId);
    if (!booking) {
      return null;
    }
    const phone = normalizeEgyptianMobile(booking.phone) ?? booking.phone;
    const email = booking.email?.trim().toLowerCase() || undefined;
    // name+tag@x and name@x are one inbox, so they count as the same email.
    const emailKey = emailIdentityKey(email);
    const linked = await collectLinkedIdentityBookings(ctx, {
      normalizedPhone: phone,
      cleanedEmail: email,
      memberId: booking.memberId,
    });

    const others = linked.flatMap((row) => {
      if (row._id === booking._id) {
        return [];
      }
      const rowPhone = normalizeEgyptianMobile(row.phone) ?? row.phone;
      const rowEmail = row.email?.trim().toLowerCase() || undefined;
      const matchedBy: Array<MatchedBy> = [];
      if (rowPhone === phone) {
        matchedBy.push("phone");
      }
      if (emailKey && emailIdentityKey(rowEmail) === emailKey) {
        matchedBy.push("email");
      }
      if (booking.memberId && row.memberId === booking.memberId) {
        matchedBy.push("account");
      }
      const differs =
        rowPhone !== phone ||
        rowEmail !== email ||
        row.name.trim().toLowerCase() !== booking.name.trim().toLowerCase();
      if (matchedBy.length === 0 || !differs) {
        return [];
      }
      return [
        {
          code: row.code,
          name: row.name,
          phone: row.phone,
          email: row.email,
          date: row.date,
          time: row.time,
          status: row.status,
          createdAtMs: row.createdAtMs,
          matchedBy,
        },
      ];
    });

    return {
      booking: {
        code: booking.code,
        name: booking.name,
        phone: booking.phone,
        email: booking.email,
        date: booking.date,
        time: booking.time,
        createdAtMs: booking.createdAtMs,
      },
      others: others.toSorted((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 10),
    };
  },
});
