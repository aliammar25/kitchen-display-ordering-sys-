/**
 * Shared table-cart mutation handlers for `convex/tables.ts`.
 *
 * Every handler re-validates ownership and session liveness on the server, so a
 * client can never mutate another diner's cart line.
 */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import {
  isSessionLive,
  lookupAvailableMenuRow,
  clearLeavingRequest,
} from "./tableHelpers";
import { authorizeCartOwner } from "./tableSessionMutations";
import { isClaimActive, isClaimBlockingDiner } from "../payments/holdDecision";

async function isLineClaimLocked(
  ctx: MutationCtx,
  claim: Doc<"cartItems">["checkoutClaim"],
  dinerId: string,
  nowMs: number,
): Promise<boolean> {
  if (!isClaimActive(claim, nowMs)) {
    return false;
  }
  if (claim!.dinerId !== dinerId) {
    return true;
  }
  const owner = await ctx.db.get("pendingCheckouts", claim!.pendingCheckoutId);
  return isClaimBlockingDiner(claim, dinerId, owner?.status, nowMs);
}

export interface AddCartItemArgs {
  readonly sessionId: Id<"tableSessions">;
  readonly dishId: string;
  readonly dishSlug: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly image: string;
  readonly station: "cast-iron" | "stone-oven" | "oak-charcoal" | "bar";
  readonly basePiasters: number;
  readonly requiredOption: {
    readonly id: string;
    readonly labelEn: string;
    readonly labelAr: string;
    readonly deltaPiasters: number;
  };
  readonly extras: ReadonlyArray<{
    readonly id: string;
    readonly labelEn: string;
    readonly labelAr: string;
    readonly deltaPiasters: number;
  }>;
  readonly note: string;
  readonly quantity: number;
  readonly ownerDinerId: string;
  readonly dinerToken?: string | undefined;
  readonly sessionToken?: string | undefined;
  readonly ownerName: string;
  readonly ownerAvatarId: number;
  readonly sharedWithTable?: boolean | undefined;
}

export async function handleAddCartItem(
  ctx: MutationCtx,
  args: AddCartItemArgs,
) {
  const now = Date.now();
  const sessionDoc = await ctx.db.get("tableSessions", args.sessionId);
  if (!(await isSessionLive(ctx, sessionDoc, Date.now()))) {
    return { ok: false as const, reason: "session_closed" as const };
  }
  const authorized = await authorizeCartOwner(
    ctx,
    args.sessionId,
    args.ownerDinerId,
    { dinerToken: args.dinerToken, sessionToken: args.sessionToken },
  );
  if (!authorized) {
    return { ok: false as const, reason: "not_seated" as const };
  }

  const { available, menuRow } = await lookupAvailableMenuRow(ctx, args.dishId);
  if (!available) {
    return { ok: false as const, reason: "sold_out" as const };
  }

  // C-9: Canonicalize display fields & modifier pricing from server menuItems
  const canonicalRequired =
    menuRow && menuRow.requiredOptions.length > 0
      ? (menuRow.requiredOptions.find(
          (opt) => opt.id === args.requiredOption.id,
        ) ?? menuRow.requiredOptions[0]!)
      : args.requiredOption;

  const canonicalExtras = menuRow
    ? args.extras
        .map((extra) => menuRow.extras.find((opt) => opt.id === extra.id))
        .filter((opt): opt is NonNullable<typeof opt> => Boolean(opt))
        .slice(0, 20)
    : args.extras.slice(0, 20);

  const canonicalImage = menuRow
    ? ((menuRow.imageStorageId
        ? await ctx.storage.getUrl(menuRow.imageStorageId)
        : null) ?? menuRow.imageUrl)
    : args.image;
  const canonicalDishSlug = menuRow ? menuRow.slug : args.dishSlug;
  const canonicalNameEn = menuRow
    ? menuRow.nameEn.trim().slice(0, 100)
    : args.nameEn.trim().slice(0, 100);
  const canonicalNameAr = menuRow
    ? menuRow.nameAr.trim().slice(0, 100)
    : args.nameAr.trim().slice(0, 100);
  const canonicalStation = menuRow ? menuRow.station : args.station;
  const canonicalBasePiasters = menuRow
    ? Math.min(2_000_000, Math.max(0, Math.round(menuRow.pricePiasters)))
    : Number.isFinite(args.basePiasters)
      ? Math.min(2_000_000, Math.max(0, Math.round(args.basePiasters)))
      : 0;

  const cleanedNote = args.note.trim().slice(0, 160);
  const sharedFlag = Boolean(args.sharedWithTable);
  const clampedQty = Math.min(20, Math.max(1, Math.round(args.quantity)));
  const extrasSignature = canonicalExtras
    .map((e) => e.id)
    .toSorted()
    .join(",");

  const existingOwnerItems = await ctx.db
    .query("cartItems")
    .withIndex("by_session_and_owner", (q) =>
      q.eq("sessionId", args.sessionId).eq("ownerDinerId", args.ownerDinerId),
    )
    .take(100);

  // Never fold new dishes into a line awaiting removal or claimed by an active checkout.
  const matchingLine = existingOwnerItems.find((line) => {
    if (
      (line.removalRequest && line.removalRequest.keptAtMs === undefined) ||
      isClaimActive(line.checkoutClaim, now)
    ) {
      return false;
    }
    const lineExtrasSig = line.extras
      .map((e) => e.id)
      .toSorted()
      .join(",");
    return (
      line.dishId === args.dishId &&
      line.requiredOption.id === canonicalRequired.id &&
      lineExtrasSig === extrasSignature &&
      line.note.trim() === cleanedNote &&
      Boolean(line.sharedWithTable) === sharedFlag
    );
  });

  await clearLeavingRequest(ctx, args.sessionId);

  if (matchingLine) {
    const nextQty = Math.min(20, matchingLine.quantity + clampedQty);
    await ctx.db.patch("cartItems", matchingLine._id, {
      quantity: nextQty,
      updatedAtMs: now,
    });
    // The line merged, but anything past 20 is dropped: flag it so the guest
    // sees a toast instead of quietly receiving less than they ordered.
    return {
      ok: true as const,
      itemId: matchingLine._id,
      capped: nextQty < matchingLine.quantity + clampedQty,
      quantity: nextQty,
    };
  }

  const safeOwnerAvatarId = Math.min(
    7,
    Math.max(0, Math.round(args.ownerAvatarId)),
  );

  const itemId = await ctx.db.insert("cartItems", {
    sessionId: args.sessionId,
    dishId: args.dishId,
    dishSlug: canonicalDishSlug,
    nameEn: canonicalNameEn,
    nameAr: canonicalNameAr,
    image: canonicalImage,
    station: canonicalStation,
    basePiasters: canonicalBasePiasters,
    requiredOption: canonicalRequired,
    extras: canonicalExtras,
    note: cleanedNote,
    sharedWithTable: sharedFlag,
    quantity: clampedQty,
    ownerDinerId: args.ownerDinerId,
    ownerName: args.ownerName.trim().slice(0, 40) || "Guest",
    ownerAvatarId: safeOwnerAvatarId,
    updatedAtMs: now,
  });
  return { ok: true as const, itemId };
}

export interface CartLineOwnerArgs {
  readonly itemId: Id<"cartItems">;
  readonly ownerDinerId: string;
  readonly dinerToken?: string | undefined;
  readonly sessionToken?: string | undefined;
}

/**
 * Resolves an owned, still-open cart line or returns the matching failure reason.
 * Shared by every single-line cart mutation so ownership checks cannot drift.
 */
async function resolveOwnedCartLine(
  ctx: MutationCtx,
  args: CartLineOwnerArgs,
): Promise<
  | { readonly ok: true; readonly line: { readonly _id: Id<"cartItems">; readonly sessionId: Id<"tableSessions">; readonly dishId: string; readonly quantity: number; readonly sharedWithTable?: boolean } }
  | { readonly ok: false; readonly reason: "not_found" | "session_closed" | "not_seated" | "payment_in_progress" }
> {
  const now = Date.now();
  const existing = await ctx.db.get("cartItems", args.itemId);
  if (!existing || existing.ownerDinerId !== args.ownerDinerId) {
    return { ok: false, reason: "not_found" };
  }
  const sessionDoc = await ctx.db.get("tableSessions", existing.sessionId);
  if (!(await isSessionLive(ctx, sessionDoc, now))) {
    return { ok: false, reason: "session_closed" };
  }
  const authorized = await authorizeCartOwner(
    ctx,
    existing.sessionId,
    args.ownerDinerId,
    { dinerToken: args.dinerToken, sessionToken: args.sessionToken },
  );
  if (!authorized) {
    return { ok: false, reason: "not_seated" };
  }
  if (await isLineClaimLocked(ctx, existing.checkoutClaim, args.ownerDinerId, now)) {
    return { ok: false, reason: "payment_in_progress" };
  }
  return { ok: true, line: existing };
}

export async function handleUpdateCartItemQty(
  ctx: MutationCtx,
  args: CartLineOwnerArgs & { readonly delta: number },
) {
  const resolved = await resolveOwnedCartLine(ctx, args);
  if (!resolved.ok) {
    return { ok: false as const, reason: resolved.reason };
  }
  const now = Date.now();
  await clearLeavingRequest(ctx, resolved.line.sessionId);
  const safeDelta = Number.isFinite(args.delta) ? Math.trunc(args.delta) : 0;
  if (safeDelta > 0) {
    const { available } = await lookupAvailableMenuRow(ctx, resolved.line.dishId);
    if (!available) {
      return { ok: false as const, reason: "sold_out" as const };
    }
  }
  const nextQty = resolved.line.quantity + safeDelta;
  if (nextQty <= 0) {
    await ctx.db.delete("cartItems", args.itemId);
    return { ok: true as const, deleted: true };
  }
  await ctx.db.patch("cartItems", args.itemId, {
    quantity: Math.min(20, nextQty),
    updatedAtMs: now,
    // The owner is clearly here: a tablemate's request to remove it no longer applies.
    removalRequest: undefined,
  });
  return { ok: true as const, deleted: false };
}

export async function handleRemoveCartItem(
  ctx: MutationCtx,
  args: CartLineOwnerArgs,
) {
  const resolved = await resolveOwnedCartLine(ctx, args);
  if (!resolved.ok) {
    return { ok: false as const, reason: resolved.reason };
  }
  await clearLeavingRequest(ctx, resolved.line.sessionId);
  await ctx.db.delete("cartItems", args.itemId);
  return { ok: true as const };
}

export async function handleClearMyCartItems(
  ctx: MutationCtx,
  args: {
    readonly sessionId: Id<"tableSessions">;
    readonly ownerDinerId: string;
    readonly dinerToken?: string | undefined;
    readonly sessionToken?: string | undefined;
  },
) {
  const sessionDoc = await ctx.db.get("tableSessions", args.sessionId);
  if (!(await isSessionLive(ctx, sessionDoc, Date.now()))) {
    return {
      ok: false as const,
      reason: "session_closed" as const,
      removed: 0,
    };
  }
  const authorized = await authorizeCartOwner(
    ctx,
    args.sessionId,
    args.ownerDinerId,
    { dinerToken: args.dinerToken, sessionToken: args.sessionToken },
  );
  if (!authorized) {
    return { ok: false as const, reason: "not_seated" as const, removed: 0 };
  }
  const now = Date.now();
  const ownerLines = await ctx.db
    .query("cartItems")
    .withIndex("by_session_and_owner", (q) =>
      q.eq("sessionId", args.sessionId).eq("ownerDinerId", args.ownerDinerId),
    )
    .collect();
  for (const line of ownerLines) {
    if (await isLineClaimLocked(ctx, line.checkoutClaim, args.ownerDinerId, now)) {
      return { ok: false as const, reason: "payment_in_progress" as const, removed: 0 };
    }
  }
  let removed = 0;
  for (const line of ownerLines) {
    await ctx.db.delete("cartItems", line._id);
    removed += 1;
  }
  await clearLeavingRequest(ctx, args.sessionId);
  return { ok: true as const, removed };
}

export async function handleToggleCartItemShared(
  ctx: MutationCtx,
  args: CartLineOwnerArgs,
) {
  const resolved = await resolveOwnedCartLine(ctx, args);
  if (!resolved.ok) {
    return { ok: false as const, reason: resolved.reason };
  }
  const now = Date.now();
  await clearLeavingRequest(ctx, resolved.line.sessionId);
  await ctx.db.patch("cartItems", args.itemId, {
    sharedWithTable: !resolved.line.sharedWithTable,
    updatedAtMs: now,
    removalRequest: undefined,
  });
  return {
    ok: true as const,
    sharedWithTable: !resolved.line.sharedWithTable,
  };
}
