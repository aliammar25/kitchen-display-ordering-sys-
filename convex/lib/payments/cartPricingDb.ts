/** Reads live table cart lines and recomputes authoritative checkout totals on the server. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { resolveMemberBySessionToken } from "../../auth";
import {
  computeServerCheckBreakdown,
  pickSplitPeople,
  splitAmountsForPeople,
} from "../orders/orderState";
import { resolveCartLinesForCheckout } from "./cartClaimsDb";
import { priceOrderItemsFromDb, type ClientOrderItemInput } from "../orders/pricing";
import { findAuthorizedDinerIndex, isSessionLive } from "../tables/tableSessionMutations";

export async function priceCartItemsForCheckout(
  ctx: QueryCtx,
  args: {
    readonly items: ReadonlyArray<ClientOrderItemInput>;
    readonly tipPercent: 0 | 5 | 10;
    readonly tipPiasters?: number;
    readonly paymentMethod: "split" | "full" | "mine";
    readonly splitDinerIds?: ReadonlyArray<string>;
    readonly sessionId?: Id<"tableSessions">;
    readonly tableNumber?: string;
    readonly sessionToken?: string;
    readonly dinerId?: string;
    readonly dinerToken?: string;
    readonly targetDinerId?: string;
  },
) {
  let verifiedDinerId: string;
  let splitSession: Doc<"tableSessions">;

  // Dine-in only: every checkout belongs to a guest seated at a live table. Without
  // this, a caller who never joined could pay for an order on any table number.
  if (!args.sessionId) {
    return {
      ok: false as const,
      reason: "not_seated" as const,
      unavailableDishIds: [] as Array<string>,
    };
  }
  {
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    const session = await ctx.db.get("tableSessions", args.sessionId);
    const seatedIdx =
      session && (await isSessionLive(ctx, session, Date.now()))
        ? findAuthorizedDinerIndex(session, {
            dinerToken: args.dinerToken,
            memberId: member?.memberId,
          })
        : -1;
    const isCashierOrAdmin =
      member?.role === "cashier" || member?.role === "admin";
    if (
      !session ||
      session.status !== "active" ||
      (args.tableNumber && session.tableNumber !== args.tableNumber.trim()) ||
      seatedIdx < 0
    ) {
      return {
        ok: false as const,
        reason: "not_seated" as const,
        unavailableDishIds: [] as Array<string>,
      };
    }
    const seatedId = session.diners[seatedIdx]!.id;
    if (
      (args.dinerId && args.dinerId !== seatedId) ||
      (args.targetDinerId &&
        args.targetDinerId !== seatedId &&
        !isCashierOrAdmin)
    ) {
      return {
        ok: false as const,
        reason: "not_seated" as const,
        unavailableDishIds: [] as Array<string>,
      };
    }
    verifiedDinerId = seatedId;
    splitSession = session;
  }

  // No card payment for lines claimed by a tablemate, already ordered, or awaiting keep/remove.
  const bag = await resolveCartLinesForCheckout(ctx, {
    sessionId: splitSession._id,
    items: args.items,
    dinerId: verifiedDinerId,
    preferOwnerDinerId:
      args.paymentMethod === "mine"
        ? (args.targetDinerId ?? verifiedDinerId)
        : undefined,
    nowMs: Date.now(),
  });
  if (!bag.ok) {
    return { ok: false as const, reason: bag.reason, unavailableDishIds: [] as Array<string> };
  }

  const pricing = await priceOrderItemsFromDb(ctx, args.items);
  if (!pricing.ok) {
    return {
      ok: false as const,
      reason: pricing.reason,
      unavailableDishIds: pricing.unavailableDishIds,
    };
  }

  const breakdown = computeServerCheckBreakdown(
    pricing.menuTotalPiasters,
    args.tipPercent,
    args.tipPiasters,
  );
  let expectedChargePiasters = breakdown.totalPiasters;
  let splitSharesSnapshot:
    | Array<{
        readonly dinerId: string;
        readonly dinerName: string;
        readonly amountPiasters: number;
      }>
    | undefined;

  if (args.paymentMethod === "split" && splitSession) {
    const picked = pickSplitPeople(
      splitSession.diners,
      args.splitDinerIds,
      verifiedDinerId,
    );
    if (!picked.ok) {
      return {
        ok: false as const,
        reason: "split_people_changed" as const,
        unavailableDishIds: [] as Array<string>,
      };
    }
    if (picked.people.length >= 2) {
      const amounts = splitAmountsForPeople(
        breakdown.totalPiasters,
        picked.people,
        verifiedDinerId,
      );
      const payerIdx = picked.people.findIndex((d) => d.id === verifiedDinerId);
      expectedChargePiasters =
        (payerIdx >= 0 ? amounts[payerIdx] : amounts[0]) ??
        breakdown.totalPiasters;
      splitSharesSnapshot = picked.people.map((diner, idx) => ({
        dinerId: diner.id,
        dinerName: diner.name,
        amountPiasters: amounts[idx] ?? 0,
      }));
    }
  }

  if (
    !Number.isFinite(pricing.menuTotalPiasters) ||
    !Number.isFinite(breakdown.totalPiasters) ||
    !Number.isFinite(expectedChargePiasters) ||
    expectedChargePiasters <= 0
  ) {
    return {
      ok: false as const,
      reason: "invalid_item" as const,
      unavailableDishIds: [] as Array<string>,
    };
  }

  return {
    ok: true as const,
    menuTotalPiasters: pricing.menuTotalPiasters,
    subtotalPiasters: breakdown.subtotalPiasters,
    servicePiasters: breakdown.servicePiasters,
    vatPiasters: breakdown.vatPiasters,
    tipPiasters: breakdown.tipPiasters,
    totalPiasters: breakdown.totalPiasters,
    expectedChargePiasters,
    splitSharesSnapshot,
    splitDinerIds: splitSharesSnapshot?.map((share) => share.dinerId),
    pricedItems: pricing.pricedItems,
  };
}
