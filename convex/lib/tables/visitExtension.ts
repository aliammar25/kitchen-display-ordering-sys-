/** The after-meal extensions (+15 min, up to MAX_EXTENSIONS per visit). */
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { findUpcomingOtherBooking } from "./tableLeaving";
import { CANCEL_LEAVING, isSessionLive } from "./tableHelpers";
import { findAuthorizedDinerIndex } from "./tableSessionMutations";
import {
  AFTER_MEAL_MS,
  computeVisitRelease,
  EXTENSION_MS,
  isExtensionAvailable,
  loadVisitIdleFacts,
  MAX_EXTENSIONS,
  sessionExtensions,
} from "./visitIdle";

export async function handleExtendTableVisit(
  ctx: MutationCtx,
  args: {
    readonly sessionId: Id<"tableSessions">;
    readonly dinerToken?: string;
    readonly sessionToken?: string;
  },
) {
  const now = Date.now();
  const session = await ctx.db.get("tableSessions", args.sessionId);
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
  const facts = await loadVisitIdleFacts(ctx, session._id);
  if (facts.hasBlockingOpenOrder) {
    return { ok: false as const, reason: "order_open" as const };
  }
  if (facts.lastServedAtMs === null) {
    return { ok: false as const, reason: "not_after_meal" as const };
  }
  // The same "another party's booking" the guests see on their screen.
  const finishByMs = (await findUpcomingOtherBooking(ctx, session, now))?.finishByMs ?? null;
  const used = sessionExtensions(session);
  if (used.length >= MAX_EXTENSIONS) {
    return { ok: false as const, reason: "extension_used" as const };
  }
  if (
    !isExtensionAvailable({
      lastServedAtMs: facts.lastServedAtMs,
      hasBlockingOpenOrder: facts.hasBlockingOpenOrder,
      extensionsUsedAtMs: used,
      finishByMs,
    })
  ) {
    return { ok: false as const, reason: "past_finish_by" as const };
  }
  // Asking for more time is someone at the table: it also cancels a "We've all left".
  const extensionsUsedAtMs = [...used, now];
  await ctx.db.patch("tableSessions", session._id, { extensionsUsedAtMs, ...CANCEL_LEAVING });
  return {
    ok: true as const,
    releaseAtMs:
      computeVisitRelease({ ...facts, openedAtMs: session.openedAtMs, extensionsUsedAtMs })
        ?.releaseAtMs ?? facts.lastServedAtMs + AFTER_MEAL_MS + EXTENSION_MS,
    extensionUsedAtMs: now,
  };
}
