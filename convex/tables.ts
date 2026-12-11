/**
 * Dine-in table session & shared cart endpoints.
 *
 * How co-dining works:
 * 1. The first guest at a table opens a `tableSession` and receives a 4-digit table PIN.
 * 2. Friends at the same table join by entering that PIN (rate-limited against guessing)
 *    and get a per-diner `dinerToken` so only authorized table members can view/edit the cart.
 * 3. Every guest sees `cartItems` update in real time via Convex subscriptions until someone
 *    places the order to the kitchen.
 */
import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { resolveMemberBySessionToken } from "./auth";
import { isFloorStaffRole } from "./lib/auth/rbac";
import { reconcileOrdersForClosingSession } from "./lib/orders/orderLifecycle";
import { isOrderMidCapture } from "./lib/orders/orderLifecycleRules";
import {
  isWaitingSplitOrder,
  takeDinerOutOfSplit,
  waitingSharesFor,
  waitingSplitOrders,
} from "./lib/orders/splitAdjustDb";
import {
  getVisitReleaseInfo,
  isSessionLive,
  clearLeavingRequest,
} from "./lib/tables/tableHelpers";
import {
  handleListClearingTables,
  handleListStaffTableAlerts,
  handleMarkTableReady,
} from "./lib/tables/staffTableState";
import { handleExtendTableVisit } from "./lib/tables/visitExtension";
import { isExtensionAvailable, sessionExtensions } from "./lib/tables/visitIdle";
import { buildEnrichedFloorTables } from "./lib/tables/tableReservationBlocks";
import {
  handleAddCartItem,
  handleClearMyCartItems,
  handleRemoveCartItem,
  handleToggleCartItemShared,
  handleUpdateCartItemQty,
} from "./lib/tables/cartMutations";
import {
  closeTableSession,
  findAuthorizedDinerIndex,
  findCallerVisit,
  handleJoinTableSession,
  handleOpenTableSession,
} from "./lib/tables/tableSessionMutations";
import {
  handleForceCloseTableSession,
  handleHoldTableForFirstOrder,
  handleMergeTableSeats,
  handleMoveTableSession,
} from "./lib/tables/staffTableActions";
import { dishStationValidator, modifierOptionValidator } from "./validators";
import { isSeatInUse, loadSeatUsage } from "./lib/tables/seatUsage";
import {
  findUpcomingOtherBooking,
  handleAnnounceTableLeaving,
  handleReleaseLeftTable,
  LEAVING_GRACE_MS,
} from "./lib/tables/tableLeaving";
import { activeClearingUntilMs } from "./lib/tables/tableSessionClose";
import { priceBagAtCurrentMenu } from "./lib/orders/pricing";

export const listFloorTables = query({
  args: {
    sessionToken: v.optional(v.string()),
    // Clients send the current minute so the subscription re-runs every minute:
    // Convex never re-runs a query just because Date.now() moved on, so reservation
    // holds and stale sessions would otherwise stay on screen past their time.
    // The server still uses its own clock; this value is only a refresh key.
    clockMinute: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const member = args.sessionToken
      ? await resolveMemberBySessionToken(ctx, args.sessionToken)
      : null;
    // Floor staff only need counts; names stay with cashier and admin.
    const includeDinerIdentities = Boolean(
      member && (member.role === "cashier" || member.role === "admin"),
    );
    // A booked table shows the guest's name to floor staff too, so they can greet the
    // party by name. It is still never part of the public floor payload.
    const includeBookingNames = Boolean(member && isFloorStaffRole(member.role));
    const tables = await buildEnrichedFloorTables(ctx, Date.now(), {
      includeDinerIdentities,
      includeBookingNames,
    });
    // When a table frees up is for staff; the public floor only shows free or taken.
    const isStaff = isFloorStaffRole(member?.role);
    return isStaff
      ? tables
      : tables.map((table) => ({
          ...table,
          visit: undefined,
          activeSessionId: undefined,
          bookingName: undefined,
          bookingGuests: undefined,
        }));
  },
});

export const getActiveSessionByTable = query({
  args: {
    tableNumber: v.string(),
    dinerId: v.optional(v.string()),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    // See listFloorTables: a refresh key only, so stale sessions drop off on time.
    clockMinute: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    // A party staff moved still asks for its old table: it gets the visit at the new one,
    // whose tableNumber tells the phone where it now sits.
    const visit = await findCallerVisit(
      ctx,
      args.tableNumber.trim(),
      { dinerToken: args.dinerToken, memberId: member?.memberId },
      now,
    );
    if (visit === null) {
      return null;
    }
    const { session, callerIdx } = visit;

    const items = await ctx.db
      .query("cartItems")
      .withIndex("by_session", (q) => q.eq("sessionId", session._id))
      .take(100);

    // Only the seat-clearing notice reads this, and it needs a second guest.
    const seatUsage =
      session.diners.length > 1 ? await loadSeatUsage(ctx, session._id) : null;
    const releaseInfo = await getVisitReleaseInfo(ctx, session);
    const otherBooking = await findUpcomingOtherBooking(ctx, session, now);
    const tableRow = await ctx.db
      .query("tables")
      .withIndex("by_number", (q) => q.eq("number", session.tableNumber))
      .first();
    const clearingUntilMs = activeClearingUntilMs(tableRow, now);
    return {
      session: {
        _id: session._id,
        tableNumber: session.tableNumber,
        pin: session.pin,
        status: session.status,
        reservationCode: session.reservationCode,
        diners: session.diners.map((d, idx) => ({
          id: d.id,
          name: d.name,
          avatarId: d.avatarId,
          avatarStyle: d.avatarStyle,
          avatarImageUrl: d.avatarImageUrl,
          dietaryNote: d.dietaryNote,
          isYou: idx === callerIdx,
          seatInUse: seatUsage ? isSeatInUse(d, seatUsage) : true,
        })),
        openedAtMs: session.openedAtMs,
        // When the table frees itself (null while food is cooking).
        releaseAtMs: releaseInfo?.releaseAtMs ?? null,
        releaseMode: releaseInfo?.releaseMode ?? null,
        // Judged against the same booking shown below, so the button never contradicts it.
        extensionAvailable:
          releaseInfo !== null &&
          isExtensionAvailable({
            lastServedAtMs: releaseInfo.lastServedAtMs,
            hasBlockingOpenOrder: false,
            extensionsUsedAtMs: sessionExtensions(session),
            finishByMs: otherBooking?.finishByMs ?? null,
          }),
        // Another party's booking later today on this table (shown even while food cooks).
        finishByMs: otherBooking?.finishByMs ?? null,
        bookingStartMs: otherBooking?.startMs ?? null,
        clearingUntilMs,
        // "We've all left" by a tablemate: the others can still cancel it.
        leavingRequest: session.leavingRequestedAtMs
          ? {
              releaseAtMs: session.leavingRequestedAtMs + LEAVING_GRACE_MS,
              byName: session.leavingRequestedByName ?? "Guest",
              // The one who said it should never be asked to answer it.
              byYou: session.leavingRequestedByDinerId === session.diners[callerIdx]?.id,
            }
          : null,
        upcomingBookingLabel: otherBooking?.label ?? null,
      },
      // Today's menu prices, so the bag shows what sending it will charge.
      items: await priceBagAtCurrentMenu(ctx, items),
    };
  },
});

/** A seated guest says the whole party has gone: the table frees in five minutes. */
export const announceTableLeaving = mutation({
  args: {
    tableNumber: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
  },
  handler: (ctx, args) => handleAnnounceTableLeaving(ctx, args),
});

export const releaseLeftTableInternal = internalMutation({
  args: { sessionId: v.id("tableSessions"), requestedAtMs: v.number() },
  handler: (ctx, args) => handleReleaseLeftTable(ctx, args),
});

/** A seated guest answers "Still at the table?" with yes: cancels a pending "We've all left". */
export const confirmStillAtTable = mutation({
  args: {
    tableNumber: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const tableNumber = args.tableNumber.trim();
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    const visit = await findCallerVisit(ctx, tableNumber, { dinerToken: args.dinerToken, memberId: member?.memberId }, now);
    if (!visit) {
      const atTable = await ctx.db.query("tableSessions").withIndex("by_table_and_status", (q) => q.eq("tableNumber", tableNumber).eq("status", "active")).first();
      return { ok: false as const, reason: !atTable || !(await isSessionLive(ctx, atTable, now)) ? ("session_closed" as const) : ("not_seated" as const) };
    }
    await clearLeavingRequest(ctx, visit.session._id);
    return { ok: true as const };
  },
});

export const openTableSession = mutation({
  args: {
    tableNumber: v.string(),
    dinerId: v.string(),
    dinerToken: v.optional(v.string()),
    reservationCode: v.optional(v.string()),
    guestName: v.string(),
    avatarId: v.number(),
    pin: v.string(),
    sessionToken: v.optional(v.string()),
    moveBookingHere: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => handleOpenTableSession(ctx, args),
});

export const joinTableSession = mutation({
  args: {
    tableNumber: v.string(),
    pin: v.string(),
    dinerId: v.string(),
    dinerToken: v.optional(v.string()),
    guestName: v.string(),
    avatarId: v.number(),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => handleJoinTableSession(ctx, args),
});

export const leaveTableSession = mutation({
  args: {
    tableNumber: v.string(),
    dinerId: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    // Confirmed on the phone: leaving takes their dishes out of a split still waiting on them.
    takeOutMyDishes: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const tableNumber = args.tableNumber.trim();
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    const auth = { dinerToken: args.dinerToken, memberId: member?.memberId };
    const visit = await findCallerVisit(ctx, tableNumber, auth, now);
    const atTable = visit
      ? null
      : await ctx.db.query("tableSessions").withIndex("by_table_and_status", (q) => q.eq("tableNumber", tableNumber).eq("status", "active")).first();
    const session = visit?.session ?? atTable;
    if (!session) {
      return { ok: true as const };
    }
    const callerIdx = visit ? visit.callerIdx : findAuthorizedDinerIndex(session, auth);
    if (callerIdx < 0) {
      return { ok: false as const };
    }
    const leavingDiner = session.diners[callerIdx]!;
    const remainingDiners = session.diners.filter((_, idx) => idx !== callerIdx);

    // Nobody pays for food a guest who left will not eat: their dishes come out of a
    // split still waiting on their share, once they have confirmed it on their phone.
    // The last guest out takes the whole waiting order with them (holds are cancelled free).
    // Guests are never blocked from leaving while a tablemate pays.
    const lastGuest = remainingDiners.length === 0;
    const waiting = lastGuest
      ? await waitingSplitOrders(ctx, session._id)
      : await waitingSharesFor(ctx, session._id, leavingDiner.id);
    if (waiting.length > 0 && !args.takeOutMyDishes) {
      const sharePiasters = waiting
        .flatMap((order) => order.splitShares ?? [])
        .filter((share) => share.dinerId === leavingDiner.id && !share.paid)
        .reduce((sum, share) => sum + share.amountPiasters, 0);
      return { ok: false as const, reason: "unpaid_share" as const, sharePiasters, lastGuest };
    }
    if (!lastGuest) {
      for (const order of waiting) {
        await takeDinerOutOfSplit(ctx, order, leavingDiner.id, { now, actorName: leavingDiner.name });
      }
    }

    if (remainingDiners.length === 0) {
      for await (const order of ctx.db
        .query("orders")
        .withIndex("by_session", (q) => q.eq("sessionId", session._id))) {
        if (
          order.status !== "served" &&
          order.status !== "cancelled" &&
          // A split still waiting is cancelled and refunded with the table (confirmed above).
          !isWaitingSplitOrder(order) &&
          (order.paymentStatus === "paid" ||
            isOrderMidCapture(order) ||
            Boolean(order.splitShares?.some((s) => s.paid)))
        ) {
          return { ok: false as const, reason: "active_kitchen_order" as const };
        }
      }
      const reconciled = await reconcileOrdersForClosingSession(ctx, session._id, {
        mode: "table_closed",
        actorName: "Table Leave Cleanup",
        now,
      });
      if (reconciled.hasCapturingOrder) {
        return { ok: false as const, reason: "active_kitchen_order" as const };
      }
      await closeTableSession(ctx, session, { now });
    } else {
      // Their dishes stay in the bag: whoever pays keeps or removes each one.
      await ctx.db.patch("tableSessions", session._id, {
        diners: remainingDiners,
      });
      // Their saved allergy note leaves with their seat, so it rides on their dishes instead.
      const dietNote = leavingDiner.dietaryNote?.trim();
      if (dietNote) {
        for await (const line of ctx.db
          .query("cartItems")
          .withIndex("by_session_and_owner", (q) =>
            q.eq("sessionId", session._id).eq("ownerDinerId", leavingDiner.id),
          )) {
          if (!line.note.toLowerCase().includes(dietNote.toLowerCase())) {
            const note = line.note.trim() ? `${dietNote} · ${line.note.trim()}` : dietNote;
            await ctx.db.patch("cartItems", line._id, { note: note.slice(0, 160) });
          }
        }
      }
    }

    return { ok: true as const };
  },
});

export const forceCloseTableSession = mutation({
  args: {
    sessionToken: v.string(),
    tableNumber: v.string(),
    reason: v.optional(v.string()),
    expectedSessionId: v.optional(v.id("tableSessions")),
  },
  handler: async (ctx, args) => handleForceCloseTableSession(ctx, args),
});

/** Staff move a seated party, with its orders and booking, to a free table. */
export const moveTableSession = mutation({
  args: {
    sessionToken: v.string(),
    fromTable: v.string(),
    toTable: v.string(),
  },
  handler: async (ctx, args) => handleMoveTableSession(ctx, args),
});

/** Floor staff keep a table 15 more minutes for a party still waiting to order. */
export const holdTableForFirstOrder = mutation({
  args: { sessionToken: v.string(), tableNumber: v.string() },
  handler: async (ctx, args) => handleHoldTableForFirstOrder(ctx, args),
});

// joinedAtMs tells two same-name guests apart when a seat shifted after the screen loaded.
const seatRef = v.object({ slot: v.number(), name: v.string(), joinedAtMs: v.optional(v.number()) });

/** The cashier joins a guest's old seat to the new one they took on another phone. */
export const mergeTableSeats = mutation({
  args: { sessionToken: v.string(), tableNumber: v.string(), oldSeat: seatRef, newSeat: seatRef },
  handler: async (ctx, args) => handleMergeTableSeats(ctx, args),
});

export const markTableReady = mutation({
  args: { sessionToken: v.string(), tableNumber: v.string() },
  handler: async (ctx, args) => handleMarkTableReady(ctx, args),
});

export const extendTableVisit = mutation({
  args: {
    sessionId: v.id("tableSessions"),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => handleExtendTableVisit(ctx, args),
});

export const listClearingTables = query({
  args: { sessionToken: v.string(), clockMinute: v.optional(v.number()) },
  handler: async (ctx, args) => handleListClearingTables(ctx, args),
});

export const listStaffTableAlerts = query({
  args: { sessionToken: v.string(), clockMinute: v.optional(v.number()) },
  handler: async (ctx, args) => handleListStaffTableAlerts(ctx, args),
});

export const addCartItem = mutation({
  args: {
    sessionId: v.id("tableSessions"),
    dishId: v.string(),
    dishSlug: v.string(),
    nameEn: v.string(),
    nameAr: v.string(),
    image: v.string(),
    station: dishStationValidator,
    basePiasters: v.number(),
    requiredOption: modifierOptionValidator,
    extras: v.array(modifierOptionValidator),
    note: v.string(),
    quantity: v.number(),
    ownerDinerId: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    ownerName: v.string(),
    ownerAvatarId: v.number(),
    sharedWithTable: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => handleAddCartItem(ctx, args),
});

export const updateCartItemQty = mutation({
  args: {
    itemId: v.id("cartItems"),
    ownerDinerId: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
    delta: v.number(),
  },
  handler: async (ctx, args) => handleUpdateCartItemQty(ctx, args),
});

export const removeCartItem = mutation({
  args: {
    itemId: v.id("cartItems"),
    ownerDinerId: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => handleRemoveCartItem(ctx, args),
});

export const clearMyCartItems = mutation({
  args: {
    sessionId: v.id("tableSessions"),
    ownerDinerId: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => handleClearMyCartItems(ctx, args),
});

export const toggleCartItemShared = mutation({
  args: {
    itemId: v.id("cartItems"),
    ownerDinerId: v.string(),
    dinerToken: v.optional(v.string()),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => handleToggleCartItemShared(ctx, args),
});
