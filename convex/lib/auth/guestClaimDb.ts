/** Links prior anonymous table orders and reservations to a newly signed-in member. */
import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { constantTimeEqual } from "../security/crypto";
import { findAuthorizedDinerIndex } from "../tables/tableSessionMutations";
import { normalizeTicketCode } from "../security/validation";
import { CANCEL_LEAVING } from "../tables/tableHelpers";

const MAX_CLAIMABLE_RESERVATIONS = 30;
const MAX_CLAIMABLE_ORDERS = 20;
const MAX_MEMBER_FAVORITES = 40;

export interface ResolvedMemberForClaim {
  readonly memberId: Id<"members">;
  readonly name: string;
  readonly email: string;
  readonly avatarId: number;
  readonly avatarStyle?: "face" | "initials";
  readonly avatarImageUrl?: string;
  readonly dietaryNote: string;
  readonly favoriteDishIds: ReadonlyArray<string>;
}

export interface ClaimableOrderSnapshot {
  readonly memberId?: Id<"members">;
  readonly trackingToken?: string;
}

export function canClaimGuestOrder(
  order: ClaimableOrderSnapshot | null | undefined,
  providedTrackingToken: string,
): boolean {
  const cleaned = providedTrackingToken.trim();
  return Boolean(
    order &&
      order.memberId === undefined &&
      cleaned.length > 0 &&
      order.trackingToken &&
      constantTimeEqual(order.trackingToken, cleaned),
  );
}

export function mergeMemberFavorites(
  existing: ReadonlyArray<string>,
  incoming: ReadonlyArray<string>,
): Array<string> {
  return [...new Set([...existing, ...incoming])].slice(0, MAX_MEMBER_FAVORITES);
}

export interface TableDinerEntry {
  readonly id: string;
  readonly dinerToken?: string;
  readonly name: string;
  readonly avatarId: number;
  readonly avatarStyle?: "face" | "initials";
  readonly avatarImageUrl?: string;
  readonly memberId?: Id<"members">;
  readonly dietaryNote?: string;
}

export function linkGuestDinerToMember(
  diners: ReadonlyArray<TableDinerEntry>,
  dinerIndex: number,
  member: Pick<
    ResolvedMemberForClaim,
    "memberId" | "name" | "avatarId" | "avatarStyle" | "avatarImageUrl" | "dietaryNote"
  >,
): Array<TableDinerEntry> | null {
  const target = diners[dinerIndex];
  if (!target || target.memberId !== undefined) {
    return null;
  }
  return diners.map((entry, entryIdx) =>
    entryIdx === dinerIndex
      ? {
          ...entry,
          memberId: member.memberId,
          name: member.name,
          avatarId: member.avatarId,
          avatarStyle: member.avatarStyle ?? entry.avatarStyle,
          avatarImageUrl: member.avatarImageUrl ?? entry.avatarImageUrl,
          dietaryNote: member.dietaryNote || entry.dietaryNote,
        }
      : entry,
  );
}

/**
 * Links any unclaimed guest reservations matching the member's cryptographically
 * verified email address to their memberId so bookings follow them across devices.
 */
export async function claimGuestReservationsByEmail(
  ctx: MutationCtx,
  memberId: Id<"members">,
  normalizedEmail: string,
): Promise<number> {
  const cleaned = normalizedEmail.trim().toLowerCase();
  if (!cleaned) {
    return 0;
  }
  const matching = await ctx.db
    .query("reservations")
    .withIndex("by_email", (q) => q.eq("email", cleaned))
    .order("desc")
    .take(MAX_CLAIMABLE_RESERVATIONS);

  let claimed = 0;
  for (const row of matching) {
    if (row.memberId === undefined) {
      await ctx.db.patch("reservations", row._id, { memberId });
      claimed += 1;
    }
  }
  return claimed;
}

/**
 * Securely migrates a guest's active device history (orders proven via trackingToken,
 * active table seat + cart ownership proven via dinerToken, verified-email reservations,
 * and saved guest favorites) onto their authenticated member account.
 */
export async function handleClaimGuestHistory(
  ctx: MutationCtx,
  member: ResolvedMemberForClaim,
  args: {
    readonly activeSessionId?: Id<"tableSessions">;
    readonly dinerToken?: string;
    readonly trackingTokens?: ReadonlyArray<{
      readonly ticketCode: string;
      readonly trackingToken: string;
    }>;
    readonly guestFavorites?: ReadonlyArray<string>;
  },
): Promise<{
  readonly ok: true;
  readonly claimedOrders: number;
  readonly claimedReservations: number;
  readonly linkedSession: boolean;
  readonly mergedFavorites: number;
}> {
  let claimedOrders = 0;
  const claimedOrderIds = new Set<string>();

  // 1. Claim guest orders proven by their secret per-order trackingToken
  for (const entry of (args.trackingTokens ?? []).slice(0, MAX_CLAIMABLE_ORDERS)) {
    const code = normalizeTicketCode(entry.ticketCode);
    const token = entry.trackingToken.trim();
    if (!code || !token) {
      continue;
    }
    const order = await ctx.db
      .query("orders")
      .withIndex("by_ticket_code", (q) => q.eq("ticketCode", code))
      .first();
    if (order && canClaimGuestOrder(order, token)) {
      await ctx.db.patch("orders", order._id, { memberId: member.memberId });
      claimedOrderIds.add(String(order._id));
      claimedOrders += 1;
    }
  }

  // 2. Link active table seat, sync cart owner profile, and claim any active-session orders placed by this diner
  let linkedSession = false;
  if (args.activeSessionId && args.dinerToken?.trim()) {
    const tableSession = await ctx.db.get("tableSessions", args.activeSessionId);
    if (tableSession && tableSession.status === "active") {
      const idx = findAuthorizedDinerIndex(tableSession, {
        dinerToken: args.dinerToken.trim(),
      });
      if (idx >= 0) {
        const diner = tableSession.diners[idx]!;
        const nextDiners = linkGuestDinerToMember(tableSession.diners, idx, member);
        if (nextDiners) {
          await ctx.db.patch("tableSessions", tableSession._id, {
            diners: nextDiners,
            // Signing in at the table is someone being there: cancel a "We've all left".
            ...CANCEL_LEAVING,
          });
          linkedSession = true;

          // Keep cart line attribution synced to the member's real name & avatar
          const ownedLines = await ctx.db
            .query("cartItems")
            .withIndex("by_session_and_owner", (q) =>
              q
                .eq("sessionId", tableSession._id)
                .eq("ownerDinerId", diner.id),
            )
            .take(100);
          for (const line of ownedLines) {
            if (
              line.ownerName !== member.name ||
              line.ownerAvatarId !== member.avatarId
            ) {
              await ctx.db.patch("cartItems", line._id, {
                ownerName: member.name,
                ownerAvatarId: member.avatarId,
              });
            }
          }
        }

        // Claim any unclaimed orders from this active table session placed by this diner
        const sessionOrders = await ctx.db
          .query("orders")
          .withIndex("by_session", (q) => q.eq("sessionId", tableSession._id))
          .order("desc")
          .take(30);
        for (const order of sessionOrders) {
          if (
            order.memberId === undefined &&
            order.dinerId === diner.id &&
            // Only what this seat ordered, not a departed guest's orders under a reused id.
            (diner.joinedAtMs ?? 0) <= order._creationTime &&
            !claimedOrderIds.has(String(order._id))
          ) {
            await ctx.db.patch("orders", order._id, {
              memberId: member.memberId,
            });
            claimedOrderIds.add(String(order._id));
            claimedOrders += 1;
          }
        }
      }
    }
  }

  // 3. Claim any unclaimed guest reservations matching the member's verified email
  const claimedReservations = await claimGuestReservationsByEmail(
    ctx,
    member.memberId,
    member.email,
  );

  // 4. Idempotently merge any remaining local guest favorites
  let mergedFavorites = 0;
  const incomingFavs = args.guestFavorites ?? [];
  if (incomingFavs.length > 0) {
    const merged = mergeMemberFavorites(member.favoriteDishIds, incomingFavs);
    if (merged.length > member.favoriteDishIds.length) {
      mergedFavorites = merged.length - member.favoriteDishIds.length;
      await ctx.db.patch("members", member.memberId, {
        favoriteDishIds: merged,
      });
    }
  }

  return {
    ok: true,
    claimedOrders,
    claimedReservations,
    linkedSession,
    mergedFavorites,
  };
}
