/** Table opening, reservation check-in claiming, diner leaving, and cart line mutations. */
import { isValidDinerId } from "../security/validation";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import { sanitizeDisplayName } from "../auth/authHelpers";
import {
  constantTimeEqual,
  generateRandomHex,
  generateSecure4DigitPin,
} from "../security/crypto";
import { cancelReleaseJobSafely } from "../reservations/reservationDb";
import { MAADI_FLOOR_TABLE_MAP } from "../reservations/reservationEngine";
import { reconcileOrdersForClosingSession } from "../orders/orderLifecycle";
import {
  getCairoServiceDayKey,
  isCairoVenueClosed,
  isSessionStale,
  migrateDinerIdentity,
  CANCEL_LEAVING,
} from "./tableHelpers";
import {
  closeTableSession,
  loadClearingUntilMs,
  patchTableRow,
} from "./tableSessionClose";
import {
  arrivalRefusalFor,
  canMoveBookingTo,
  findCallerArrivalBooking,
  isLateArrival,
  isOwnBookedTableHeldByOthers,
  moveBookingAndSeat,
  seatLateArrival,
} from "./arrivalBooking";
import { loadNextBookingForTable } from "./nextBooking";
import { isWalkInAllowed } from "./visitIdle";
import { resolveActiveReservationBlocks } from "./tableReservationBlocks";
export { closeTableSession } from "./tableSessionClose";
export { handleJoinTableSession } from "./tableJoinMutation";
export { isSessionLive } from "./tableHelpers";

export function findAuthorizedDinerIndex(
  session: Doc<"tableSessions">,
  auth: {
    readonly dinerToken?: string;
    readonly memberId?: Id<"members">;
  },
): number {
  const cleanedToken = auth.dinerToken?.trim();
  return session.diners.findIndex((d) => {
    if (auth.memberId && d.memberId && d.memberId === auth.memberId) {
      return true;
    }
    if (
      cleanedToken &&
      d.dinerToken &&
      constantTimeEqual(d.dinerToken, cleanedToken)
    ) {
      return true;
    }
    return false;
  });
}

export async function authorizeCartOwner(
  ctx: MutationCtx,
  sessionId: Id<"tableSessions">,
  ownerDinerId: string,
  auth: {
    readonly dinerToken?: string;
    readonly sessionToken?: string;
  },
): Promise<boolean> {
  const session = await ctx.db.get("tableSessions", sessionId);
  if (!session || session.status !== "active") {
    return false;
  }
  const member = await resolveMemberBySessionToken(ctx, auth.sessionToken);
  const idx = findAuthorizedDinerIndex(session, {
    dinerToken: auth.dinerToken,
    memberId: member?.memberId,
  });
  if (idx < 0) {
    return false;
  }
  const diner = session.diners[idx];
  return Boolean(diner && diner.id === ownerDinerId);
}

export async function reattachAuthorizedDiner(
  ctx: MutationCtx,
  session: Doc<"tableSessions">,
  params: {
    readonly dinerId: string;
    readonly dinerToken?: string;
    readonly cleanedName: string;
    readonly avatarId: number;
    readonly member: Awaited<ReturnType<typeof resolveMemberBySessionToken>>;
    readonly now: number;
  },
): Promise<{ readonly dinerToken: string } | null> {
  const existingIdx = findAuthorizedDinerIndex(session, {
    dinerToken: params.dinerToken,
    memberId: params.member?.memberId,
  });
  if (existingIdx < 0) {
    return null;
  }
  const previousDiner = session.diners[existingIdx];
  const resolvedDinerToken =
    previousDiner?.dinerToken || generateRandomHex(24);
  const collidesWithOtherDiner =
    !isValidDinerId(params.dinerId) ||
    session.diners.some((d, idx) => idx !== existingIdx && d.id === params.dinerId);
  const safeNextDinerId = collidesWithOtherDiner
    ? (previousDiner?.id ?? params.dinerId)
    : params.dinerId;
  if (previousDiner) {
    await migrateDinerIdentity(
      ctx,
      session._id,
      previousDiner.id,
      safeNextDinerId,
      params.cleanedName,
    );
  }
  const updatedDiners = session.diners.map((d, idx) =>
    idx === existingIdx
      ? {
          ...d,
          id: safeNextDinerId,
          dinerToken: resolvedDinerToken,
          name: params.cleanedName,
          avatarId: params.avatarId,
          avatarStyle: params.member?.avatarStyle ?? d.avatarStyle,
          avatarImageUrl: params.member?.avatarImageUrl ?? d.avatarImageUrl,
          memberId: params.member?.memberId ?? d.memberId,
          // Taking another id is a new identity: it does not inherit that id's older orders.
          joinedAtMs: safeNextDinerId === d.id ? d.joinedAtMs : params.now,
        }
      : d,
  );
  await ctx.db.patch("tableSessions", session._id, {
    diners: updatedDiners,
    ...CANCEL_LEAVING,
  });
  return { dinerToken: resolvedDinerToken };
}


/** Moves a confirmed booking to seated and cancels its no-show release job. */
async function markReservationSeated(
  ctx: MutationCtx,
  reservationId: Id<"reservations">,
  now: number,
): Promise<void> {
  const resDoc = await ctx.db.get("reservations", reservationId);
  if (resDoc && resDoc.status === "confirmed") {
    await cancelReleaseJobSafely(ctx, resDoc.releaseJobId);
    await ctx.db.patch("reservations", resDoc._id, {
      status: "seated",
      releaseJobId: undefined,
      updatedAtMs: now,
    });
  }
}

/** A visit that went stale is closed before anyone else takes its table. */
export async function closeStaleSession(
  ctx: MutationCtx,
  session: Doc<"tableSessions">,
  now: number,
): Promise<boolean> {
  const crossedServiceClose =
    getCairoServiceDayKey(session.openedAtMs) !== getCairoServiceDayKey(now) ||
    isCairoVenueClosed(now);
  const reconciled = await reconcileOrdersForClosingSession(ctx, session._id, {
    mode: crossedServiceClose ? "service_close" : "table_closed",
    actorName: "Table Session Rollover",
    now,
  });
  if (reconciled.hasCapturingOrder) {
    return false;
  }
  await closeTableSession(ctx, session, { now, skipClearing: crossedServiceClose });
  return true;
}

/** The caller's live visit at this table, or the one staff moved their party to from it. */
export async function findCallerVisit(
  ctx: QueryCtx,
  tableNumber: string,
  auth: { readonly dinerToken?: string; readonly memberId?: Id<"members"> },
  now: number,
): Promise<{ readonly session: Doc<"tableSessions">; readonly callerIdx: number } | null> {
  const atTable = await ctx.db
    .query("tableSessions")
    .withIndex("by_table_and_status", (q) =>
      q.eq("tableNumber", tableNumber).eq("status", "active"),
    )
    .first();
  const table = await ctx.db
    .query("tables")
    .withIndex("by_number", (q) => q.eq("number", tableNumber))
    .first();
  const moved = table?.movedSessionId
    ? await ctx.db.get("tableSessions", table.movedSessionId)
    : null;
  for (const session of [atTable, moved]) {
    if (session === null || (await isSessionStale(ctx, session, now))) {
      continue;
    }
    const callerIdx = findAuthorizedDinerIndex(session, auth);
    if (callerIdx >= 0) {
      return { session, callerIdx };
    }
  }
  return null;
}

export async function handleOpenTableSession(
  ctx: MutationCtx,
  args: {
    readonly tableNumber: string;
    readonly dinerId: string;
    readonly dinerToken?: string;
    readonly reservationCode?: string;
    readonly guestName: string;
    readonly avatarId: number;
    readonly pin: string;
    readonly sessionToken?: string;
    /** "Sit here instead": move the caller's booking from its own table to this one. */
    readonly moveBookingHere?: boolean;
  },
) {
  const now = Date.now();
  const normalizedTableNumber = args.tableNumber.trim().slice(0, 12);
  const table = await ctx.db
    .query("tables")
    .withIndex("by_number", (q) => q.eq("number", normalizedTableNumber))
    .first();
  if ((!table && !MAADI_FLOOR_TABLE_MAP.has(normalizedTableNumber)) || !isValidDinerId(args.dinerId)) {
    // Not a table on the floor: refuse, or a ghost session would hold a made-up number.
    return { sessionId: "", pin: "", dinerToken: "", alreadyOpen: false };
  }
  const existing = await ctx.db
    .query("tableSessions")
    .withIndex("by_table_and_status", (q) =>
      q.eq("tableNumber", normalizedTableNumber).eq("status", "active"),
    )
    .first();

  const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
  const rawName = args.guestName.trim() || member?.name || "Guest";
  const cleanedName =
    sanitizeDisplayName(rawName) ||
    "Guest";

  if (existing) {
    const stale = await isSessionStale(ctx, existing, now);
    if (stale) {
      const closed = await closeStaleSession(ctx, existing, now);
      if (!closed) {
        return {
          sessionId: "",
          pin: "",
          dinerToken: "",
          alreadyOpen: true,
          clearingUntilMs: await loadClearingUntilMs(ctx, normalizedTableNumber, now),
        };
      }
    } else {
      const reattached = await reattachAuthorizedDiner(ctx, existing, {
        dinerId: args.dinerId,
        dinerToken: args.dinerToken,
        cleanedName,
        avatarId: args.avatarId,
        member,
        now,
      });
      if (reattached) {
        return {
          sessionId: existing._id,
          pin: existing.pin,
          dinerToken: reattached.dinerToken,
          alreadyOpen: true,
          clearingUntilMs: await loadClearingUntilMs(ctx, normalizedTableNumber, now),
        };
      }
      const bookedHere = await isOwnBookedTableHeldByOthers(ctx, {
        memberId: member?.memberId,
        code: args.reservationCode?.trim().toUpperCase() ?? "",
        tableNumber: normalizedTableNumber,
        heldByReservationId: existing.reservationId,
        now,
      });
      return {
        sessionId: "",
        pin: "",
        dinerToken: "",
        alreadyOpen: true,
        blockedReason: bookedHere ? ("booked_table_occupied" as const) : undefined,
        clearingUntilMs: await loadClearingUntilMs(ctx, normalizedTableNumber, now),
      };
    }
  }

  const activeBlocks = await resolveActiveReservationBlocks(ctx, now);
  const activeBlock = activeBlocks.get(normalizedTableNumber);
  // Only cashier and admin may seat over booking rules; floor staff follow them like guests.
  const isStaff = member?.role === "cashier" || member?.role === "admin";
  const suppliedResCode = args.reservationCode?.trim().toUpperCase() ?? "";
  const callerBooking = isStaff
    ? null
    : await findCallerArrivalBooking(ctx, { memberId: member?.memberId, code: suppliedResCode, now });
  const callerTables = callerBooking?.assignedTableNumbers ?? [];
  let arrivalRefusal = isStaff ? null : arrivalRefusalFor(callerBooking, normalizedTableNumber, now);
  let movedBookingHere = false;
  if (
    arrivalRefusal?.blockedReason === "wrong_table" &&
    args.moveBookingHere === true &&
    callerBooking !== null &&
    !activeBlock &&
    (await canMoveBookingTo(ctx, callerBooking, normalizedTableNumber, now))
  ) {
    await moveBookingAndSeat(ctx, callerBooking, normalizedTableNumber, now);
    arrivalRefusal = null;
    movedBookingHere = true;
  }
  if (arrivalRefusal) {
    return {
      sessionId: "",
      pin: "",
      dinerToken: "",
      alreadyOpen: false,
      ...arrivalRefusal,
      clearingUntilMs: await loadClearingUntilMs(ctx, normalizedTableNumber, now),
    };
  }

  let linkedReservationId: Id<"reservations"> | undefined;
  let linkedReservationCode: string | undefined;

  if (activeBlock) {
    const codeMatches =
      suppliedResCode.length >= 4 &&
      constantTimeEqual(
        activeBlock.reservedForCode.toUpperCase(),
        suppliedResCode,
      );
    const memberOwnsReservation = Boolean(
      member?.memberId &&
        activeBlock.memberId &&
        activeBlock.memberId === member.memberId,
    );

    if (!isStaff && !codeMatches && !memberOwnsReservation) {
      return {
        sessionId: "",
        pin: "",
        dinerToken: "",
        alreadyOpen: false,
        blockedReason: "reserved" as const,
        reservedUntilLabel: activeBlock.reservedUntilLabel,
        clearingUntilMs: await loadClearingUntilMs(ctx, normalizedTableNumber, now),
      };
    }
    linkedReservationId = activeBlock.reservationId;
    linkedReservationCode = activeBlock.reservedForCode;
    if (activeBlock.status === "confirmed") {
      await markReservationSeated(ctx, activeBlock.reservationId, now);
    }
  } else if (movedBookingHere && callerBooking !== null) {
    linkedReservationId = callerBooking._id;
    linkedReservationCode = callerBooking.code;
  } else if (
    callerBooking !== null &&
    callerTables.includes(normalizedTableNumber) &&
    isLateArrival(callerBooking, now)
  ) {
    // Late but here, and their table is free: seat them on their booking, no no-show.
    linkedReservationId = callerBooking._id;
    linkedReservationCode = callerBooking.code;
    await seatLateArrival(ctx, callerBooking, now);
  } else {
    const upcoming = await loadNextBookingForTable(
      ctx,
      normalizedTableNumber,
      now,
    );
    if (upcoming) {
      const upcomingDoc = await ctx.db.get("reservations", upcoming.reservationId);
      const memberOwnsUpcoming = Boolean(
        member?.memberId &&
          upcomingDoc?.memberId &&
          upcomingDoc.memberId === member.memberId,
      );
      const upcomingCodeMatches =
        suppliedResCode.length >= 4 &&
        constantTimeEqual(upcomingDoc?.code.toUpperCase() ?? "", suppliedResCode);
      if (memberOwnsUpcoming || upcomingCodeMatches) {
        // Early is fine on the day itself: the table is free now and theirs is its next
        // booking, so they sit and the booking counts as used. Another day is refused.
        if (getCairoServiceDayKey(upcoming.startMs) !== getCairoServiceDayKey(now)) {
          return {
            sessionId: "",
            pin: "",
            dinerToken: "",
            alreadyOpen: false,
            blockedReason: "upcoming_reservation" as const,
            reservedUntilLabel: upcoming.startLabel,
            bookingStartMs: upcoming.startMs,
            finishByMs: upcoming.finishByMs,
            clearingUntilMs: await loadClearingUntilMs(ctx, normalizedTableNumber, now),
          };
        }
        // The booking's own party is here: seat them on their booking, or it would
        // later be marked a no-show while they sit at the table.
        linkedReservationId = upcoming.reservationId;
        linkedReservationCode = upcomingDoc?.code;
        await markReservationSeated(ctx, upcoming.reservationId, now);
      } else if (!isStaff && !isWalkInAllowed({ now, finishByMs: upcoming.finishByMs })) {
        return {
          sessionId: "",
          pin: "",
          dinerToken: "",
          alreadyOpen: false,
          blockedReason: "table_reserved" as const,
          reservedUntilLabel: upcoming.startLabel,
          bookingStartMs: upcoming.startMs,
          finishByMs: upcoming.finishByMs,
          clearingUntilMs: await loadClearingUntilMs(ctx, normalizedTableNumber, now),
        };
      }
    }
  }

  const safeAvatarId = Math.min(7, Math.max(0, Math.round(args.avatarId)));
  const safePin = /^\d{4}$/.test(args.pin.trim())
    ? args.pin.trim()
    : generateSecure4DigitPin();
  const mintedDinerToken = generateRandomHex(24);

  const sessionId = await ctx.db.insert("tableSessions", {
    tableNumber: normalizedTableNumber,
    pin: safePin,
    status: "active",
    reservationId: linkedReservationId,
    reservationCode: linkedReservationCode,
    diners: [
      {
        id: args.dinerId,
        dinerToken: mintedDinerToken,
        name: cleanedName,
        avatarId: safeAvatarId,
        avatarStyle: member?.avatarStyle,
        avatarImageUrl: member?.avatarImageUrl,
        memberId: member?.memberId,
        dietaryNote: member?.dietaryNote || undefined,
        joinedAtMs: now,
      },
    ],
    openedAtMs: now,
  });

  // A new party here: phones of a party moved off this table no longer follow from it.
  await patchTableRow(ctx, normalizedTableNumber, {
    activeSessionId: sessionId,
    movedSessionId: undefined,
  });

  return {
    sessionId,
    pin: safePin,
    dinerToken: mintedDinerToken,
    alreadyOpen: false,
    // Soft state: the new visit opens anyway, but the UI can warn that the
    // table is still being cleared. Opening never clears the flag.
    clearingUntilMs: await loadClearingUntilMs(ctx, normalizedTableNumber, now),
  };
}
