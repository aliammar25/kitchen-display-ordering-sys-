/**
 * "We've all left": a guest tells the app the party has gone, so the table frees in
 * five minutes instead of waiting out the idle timer. Anyone still seated sees the
 * notice and can cancel it with "We're still here", so one guest cannot end the
 * visit for the others.
 */
import { internal } from "../../_generated/api";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { reconcileOrdersForClosingSession } from "../orders/orderLifecycle";
import { getCairoServiceDayStartUtcMs } from "../core/venueTime";
import { formatUtcMsToCairoTimeLabel, GRACE_PERIOD_MS } from "../reservations/reservationEngine";
import { isSessionLive, clearLeavingRequest } from "./tableHelpers";
import { PAYMENT_CONFIRM_HOLD_MS } from "./seatUsage";
import { closeTableSession } from "./tableSessionClose";
import { FINISH_BEFORE_BOOKING_MS, LEAVING_GRACE_MS } from "./visitIdle";

export { LEAVING_GRACE_MS };
import { findAuthorizedDinerIndex } from "./tableSessionMutations";
import { loadVisitIdleFacts } from "./visitIdle";

export async function handleAnnounceTableLeaving(
  ctx: MutationCtx,
  args: { readonly tableNumber: string; readonly dinerToken?: string; readonly sessionToken?: string },
) {
  const now = Date.now();
  const session = await ctx.db
    .query("tableSessions")
    .withIndex("by_table_and_status", (q) =>
      q.eq("tableNumber", args.tableNumber.trim()).eq("status", "active"),
    )
    .first();
  if (!session || !(await isSessionLive(ctx, session, now))) {
    return { ok: false as const, reason: "session_closed" as const };
  }
  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  const callerIdx = findAuthorizedDinerIndex(session, {
    dinerToken: args.dinerToken,
    memberId: member?.memberId,
  });
  if (callerIdx < 0) {
    return { ok: false as const, reason: "not_seated" as const };
  }
  // Food still on its way: freeing the table now would send it to an empty table.
  const facts = await loadVisitIdleFacts(ctx, session._id);
  if (facts.hasOpenOrder) {
    return { ok: false as const, reason: "order_open" as const };
  }
  // Saying it again changes nothing: the first countdown stands, so repeating the
  // announcement can neither push the release back nor pile up scheduled jobs.
  if (session.leavingRequestedAtMs !== undefined) {
    return { ok: true as const, releaseAtMs: session.leavingRequestedAtMs + LEAVING_GRACE_MS };
  }
  await ctx.db.patch("tableSessions", session._id, {
    leavingRequestedAtMs: now,
    leavingRequestedByName: session.diners[callerIdx]?.name ?? "Guest",
    leavingRequestedByDinerId: session.diners[callerIdx]?.id,
  });
  await ctx.scheduler.runAfter(LEAVING_GRACE_MS, internal.tables.releaseLeftTableInternal, {
    sessionId: session._id,
    requestedAtMs: now,
  });
  return { ok: true as const, releaseAtMs: now + LEAVING_GRACE_MS };
}

/** Runs five minutes after "We've all left": frees the table unless someone answered. */
export async function handleReleaseLeftTable(
  ctx: MutationCtx,
  args: { readonly sessionId: Id<"tableSessions">; readonly requestedAtMs: number },
) {
  const session = await ctx.db.get("tableSessions", args.sessionId);
  // Cancelled ("We're still here" or any tap clears the request) or already closed.
  if (!session || session.status !== "active" || session.leavingRequestedAtMs !== args.requestedAtMs) {
    return { released: false };
  }
  const facts = await loadVisitIdleFacts(ctx, session._id);
  // An unpaid served bill does not hold the table: it stays with the cashier by ticket.
  // Someone ordered, or started paying, around or after the announcement: still here.
  const payingSince = (facts.lastPaymentStartedAtMs ?? 0) > args.requestedAtMs - PAYMENT_CONFIRM_HOLD_MS;
  if (facts.hasOpenOrder || payingSince) {
    await clearLeavingRequest(ctx, session._id);
    return { released: false };
  }
  const now = Date.now();
  const reconciled = await reconcileOrdersForClosingSession(ctx, session._id, {
    mode: "table_closed",
    actorName: "Guests Left",
    now,
  });
  if (reconciled.hasCapturingOrder) {
    await clearLeavingRequest(ctx, session._id);
    return { released: false };
  }
  await closeTableSession(ctx, session, { now });
  return { released: true };
}

/**
 * Another party's booking for this table starting soon (or due now), so guests are not
 * surprised when it arrives. Only the start time is shared, never who booked.
 */
export async function findUpcomingOtherBooking(
  ctx: QueryCtx,
  session: Pick<Doc<"tableSessions">, "tableNumber" | "reservationId" | "diners">,
  now: number,
): Promise<{ readonly startMs: number; readonly finishByMs: number; readonly label: string } | null> {
  // A booking made by someone already sitting here is theirs, not "another party",
  // whether it is linked to their account or only carries their email.
  const seatedMemberIds = new Set(session.diners.flatMap((d) => (d.memberId ? [d.memberId] : [])));
  const seatedEmails = new Set<string>();
  for (const memberId of seatedMemberIds) {
    const member = await ctx.db.get("members", memberId);
    if (member?.email) {
      seatedEmails.add(member.email.trim().toLowerCase());
    }
  }
  // Any later booking today counts (not just the next 45 minutes): the seated
  // screen shows it for the whole visit. Seated bookings count too: a party
  // seated at one of its tables still claims the others.
  const serviceDayEndMs = getCairoServiceDayStartUtcMs(now) + 24 * 60 * 60 * 1000;
  const inWindow = (status: "confirmed" | "seated") =>
    ctx.db
      .query("reservations")
      .withIndex("by_status_and_start", (q) =>
        q
          .eq("status", status)
          .gte("startMs", now - GRACE_PERIOD_MS)
          .lte("startMs", serviceDayEndMs),
      )
      .take(200);
  const candidates = [...(await inWindow("confirmed")), ...(await inWindow("seated"))];
  let earliestStartMs: number | null = null;
  for (const res of candidates) {
    if (
      res.startMs === undefined ||
      res._id === session.reservationId ||
      (res.memberId !== undefined && seatedMemberIds.has(res.memberId)) ||
      (res.email !== undefined && seatedEmails.has(res.email.trim().toLowerCase())) ||
      !res.assignedTableNumbers?.includes(session.tableNumber)
    ) {
      continue;
    }
    if (earliestStartMs === null || res.startMs < earliestStartMs) {
      earliestStartMs = res.startMs;
    }
  }
  return earliestStartMs === null
    ? null
    : {
        startMs: earliestStartMs,
        finishByMs: earliestStartMs - FINISH_BEFORE_BOOKING_MS,
        label: formatUtcMsToCairoTimeLabel(earliestStartMs, false),
      };
}
