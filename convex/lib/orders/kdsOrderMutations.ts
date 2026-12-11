/**
 * Kitchen ticket progression handlers (`/kds` pass rail).
 *
 * Split out of `convex/orders.ts` to keep every module under the repository's
 * file-size hygiene limit, and so the whole KDS status machine lives in one place.
 *
 * Ticket status flow: `new -> firing -> ready -> served`, with `served -> firing`
 * reserved for a controlled recall. Cancelled tickets can never be resurrected.
 */
import type { MutationCtx } from "../../_generated/server";
import { requireRole, writeAuditLog } from "../auth/rbac";
import { normalizeTicketCode } from "../security/validation";
import {
  canToggleOrderLine,
  canTransitionKdsStatus,
  deriveKdsStatusAfterToggle,
  type ServerOrderStatus,
} from "./orderState";

export type KdsNextStatus = ServerOrderStatus;

export type KdsRefusalReason =
  | "already_served"
  | "cancelled"
  | "unpaid"
  | "wrong_state"
  | "not_found";

export interface KdsAdvanceResult {
  readonly ok: boolean;
  readonly reason?: KdsRefusalReason;
}

/** Why a kitchen tap was refused, so the pass can say it instead of a generic error. */
export function kdsRefusalReason(
  order: { readonly status: string; readonly paymentStatus: string } | null,
  nextStatus?: string,
): KdsRefusalReason {
  if (!order) {
    return "not_found";
  }
  if (order.paymentStatus !== "paid") {
    return "unpaid";
  }
  if (order.status === "cancelled") {
    return "cancelled";
  }
  if (order.status === "served" && nextStatus === "served") {
    return "already_served";
  }
  return "wrong_state";
}

/**
 * Manual ticket bump (`new -> firing`, `firing -> ready`, `ready -> served`).
 * `cancelled` is never reachable from the KDS.
 */
export async function handleAdvanceOrderStatus(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly ticketCode: string;
    readonly nextStatus: KdsNextStatus;
  },
): Promise<KdsAdvanceResult> {
  const actor = await requireRole(ctx, args.sessionToken, ["kitchen", "admin"]);
  if (args.nextStatus === "cancelled") {
    return { ok: false, reason: "wrong_state" as const };
  }
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) =>
      q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
    )
    .first();
  if (
    !order ||
    order.paymentStatus !== "paid" ||
    !canTransitionKdsStatus(order.status, args.nextStatus)
  ) {
    return { ok: false, reason: kdsRefusalReason(order, args.nextStatus) };
  }

  // Pulling a served plate back is a recall: it goes back on the rail with its
  // lines reopened, the same as the dedicated recall button.
  const recalled = order.status === "served" && args.nextStatus !== "served";
  await ctx.db.patch("orders", order._id, {
    status: args.nextStatus,
    bumpedAtMs: args.nextStatus === "served" ? Date.now() : recalled ? undefined : order.bumpedAtMs,
    recalledAtMs: recalled ? Date.now() : order.recalledAtMs,
    // The plate left the kitchen, so every line is done. Recording it keeps the
    // ticket history truthful instead of leaving the checklist half open.
    items:
      args.nextStatus === "served"
        ? order.items.map((item) => ({ ...item, checkedOff: true }))
        : recalled && args.nextStatus === "firing"
          ? order.items.map((item) => ({ ...item, checkedOff: false }))
          : order.items,
  });
  try {
    await writeAuditLog(ctx, {
      actor,
      action: "order.kds_status_changed",
      targetType: "order",
      targetId: order.ticketCode,
      summary: `Changed #${order.ticketCode} (Table ${order.tableNumber ?? "?"}) status ${order.status} -> ${args.nextStatus}`,
    });
  } catch {
    // The audit trail is best effort: a failed insert must never abort a bump
    // and leave the cook staring at a tap that silently did nothing.
    console.warn("KDS audit log write failed", order.ticketCode);
  }
  return { ok: true };
}

/**
 * Reverts EXACTLY one served ticket back onto the line, with every line
 * unchecked again. This is what an "Undo" affordance on a bumped ticket has to
 * use: a global recall picks the latest served ticket from a different window
 * than the client, so the banner could name one ticket while the server
 * reverted another.
 */
export async function handleRevertServedOrder(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly ticketCode: string;
  },
): Promise<KdsRecallResult> {
  const actor = await requireRole(ctx, args.sessionToken, ["kitchen", "admin"]);
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) =>
      q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
    )
    .first();
  if (!order || order.paymentStatus !== "paid" || order.status !== "served") {
    return { ok: false, ticketCode: null, reason: kdsRefusalReason(order) };
  }

  await ctx.db.patch("orders", order._id, {
    status: "firing",
    bumpedAtMs: undefined,
    // The recall is what puts the plate back on the line, so this is the
    // moment that decides the ticket's place in the rail. The ticket keeps
    // its original creation time, which is why the rail cannot sort a
    // recalled plate by age alone.
    recalledAtMs: Date.now(),
    items: order.items.map((item) => ({ ...item, checkedOff: false })),
  });
  try {
    await writeAuditLog(ctx, {
      actor,
      action: "order.kds_status_changed",
      targetType: "order",
      targetId: order.ticketCode,
      summary:
        "Undid #" +
        order.ticketCode +
        " (Table " +
        (order.tableNumber ?? "?") +
        ") from served back to firing",
    });
  } catch {
    console.warn("KDS audit log write failed", order.ticketCode);
  }
  return { ok: true, ticketCode: order.ticketCode };
}

export interface KdsRecallResult {
  readonly ok: boolean;
  readonly ticketCode: string | null;
  readonly reason?: KdsRefusalReason;
}

export function compareServedOrderRecency<
  T extends { readonly bumpedAtMs?: number; readonly createdAtMs: number },
>(a: T, b: T): number {
  return (
    (b.bumpedAtMs ?? b.createdAtMs) -
    (a.bumpedAtMs ?? a.createdAtMs)
  );
}

export function sortServedOrders<
  T extends { readonly bumpedAtMs?: number; readonly createdAtMs: number },
>(orders: ReadonlyArray<T>): Array<T> {
  return orders.toSorted(compareServedOrderRecency);
}

export function selectLatestServedOrder<
  T extends { readonly bumpedAtMs?: number; readonly createdAtMs: number },
>(orders: ReadonlyArray<T>): T | null {
  return sortServedOrders(orders)[0] ?? null;
}

/**
 * Reopens the most recently served ticket as `firing` with every line unchecked,
 * so a remade plate goes back through the full cooking flow.
 */
export async function handleRecallLastServedOrder(
  ctx: MutationCtx,
  args: { readonly sessionToken: string },
): Promise<KdsRecallResult> {
  const actor = await requireRole(ctx, args.sessionToken, ["kitchen", "admin"]);
  const [latestTimestamped, latestLegacy] = await Promise.all([
    ctx.db
      .query("orders")
      .withIndex("by_payment_status_bumped_at", (q) =>
        q
          .eq("paymentStatus", "paid")
          .eq("status", "served")
          .gt("bumpedAtMs", undefined),
      )
      .order("desc")
      .first(),
    ctx.db
      .query("orders")
      .withIndex("by_payment_status_bumped_at", (q) =>
        q
          .eq("paymentStatus", "paid")
          .eq("status", "served")
          .eq("bumpedAtMs", undefined),
      )
      .order("desc")
      .first(),
  ]);

  const latest = selectLatestServedOrder(
    [
      ...(latestTimestamped ? [latestTimestamped] : []),
      ...(latestLegacy ? [latestLegacy] : []),
    ],
  );

  if (!latest) {
    return { ok: false, ticketCode: null, reason: "not_found" as const };
  }

  await ctx.db.patch("orders", latest._id, {
    status: "firing",
    bumpedAtMs: undefined,
    // The recall is what puts the plate back on the line, so this is the
    // moment that decides the ticket's place in the rail.
    recalledAtMs: Date.now(),
    items: latest.items.map((item) => ({ ...item, checkedOff: false })),
  });
  try {
    await writeAuditLog(ctx, {
      actor,
      action: "order.kds_status_changed",
      targetType: "order",
      targetId: latest.ticketCode,
      summary: `Recalled #${latest.ticketCode} (Table ${latest.tableNumber ?? "?"}) from served back to firing`,
    });
  } catch {
    console.warn("KDS audit log write failed", latest.ticketCode);
  }
  return { ok: true, ticketCode: latest.ticketCode };
}

export interface KdsToggleLineResult {
  readonly ok: boolean;
  /** The status the server moved the ticket to on this tap, if any. */
  readonly autoAdvancedTo: KdsNextStatus | null;
  readonly reason?: KdsRefusalReason;
}

/**
 * Toggles one line's check-off and derives the ticket status in the same
 * transactional patch, so one tap produces exactly one transition:
 * 1. A `new` ticket auto-fires to `firing` on its first check-off.
 * 2. A ticket whose lines are ALL checked off is cooked, so it auto-advances to
 *    `ready`. The cook still bumps `ready -> served` by hand, because handing
 *    the plate to the table is a physical action, not a checklist state.
 *
 * Both transitions are derived in the same transactional patch as the line
 * check-off, so two rapid taps can never race into a double bump.
 *
 * The "ready -> firing" correction is deliberately table-exempt: the shared
 * bump table must stay strict, so the correction is applied here, from the
 * checklist edit alone.
 */
export async function handleToggleOrderLineChecked(
  ctx: MutationCtx,
  args: {
    readonly sessionToken: string;
    readonly ticketCode: string;
    readonly lineIndex: number;
  },
): Promise<KdsToggleLineResult> {
  const actor = await requireRole(ctx, args.sessionToken, ["kitchen", "admin"]);
  const order = await ctx.db
    .query("orders")
    .withIndex("by_ticket_code", (q) =>
      q.eq("ticketCode", normalizeTicketCode(args.ticketCode)),
    )
    .first();
  if (
    !order ||
    !canToggleOrderLine(order.paymentStatus, order.status) ||
    !Number.isInteger(args.lineIndex) ||
    args.lineIndex < 0 ||
    args.lineIndex >= order.items.length
  ) {
    const reason = !order || !Number.isInteger(args.lineIndex) || args.lineIndex < 0 || (order && args.lineIndex >= order.items.length)
      ? order
        ? "wrong_state" as const
        : "not_found" as const
      : order!.status === "served"
        ? "already_served" as const
        : kdsRefusalReason(order);
    return { ok: false, autoAdvancedTo: null, reason };
  }

  const nextItems = order.items.map((item, idx) =>
    idx === args.lineIndex ? { ...item, checkedOff: !item.checkedOff } : item,
  );

  const allLinesChecked =
    nextItems.length > 0 && nextItems.every((item) => item.checkedOff);
  // A fully checked ticket is `ready` regardless of where it started, including a
  // `new` single-item ticket whose only line is checked in one tap.
  //
  // The reverse also has to be true: un-ticking a line on a ticket that was
  // ticked off completely means the plate is NOT done, so the ticket goes back
  // to `firing` and leaves the READY column. Without this the ticket kept its
  // finished colouring while a line was still outstanding.
  const desiredStatus = deriveKdsStatusAfterToggle(
    order.status,
    allLinesChecked,
  );
  // The "ready -> firing" correction is a consequence of the checklist edit, so
  // it is allowed here even though the shared bump table does not contain it.
  const isChecklistCorrection =
    order.status === "ready" && desiredStatus === "firing";
  const nextStatus =
    desiredStatus !== order.status &&
    (isChecklistCorrection ||
      canTransitionKdsStatus(order.status, desiredStatus))
      ? desiredStatus
      : order.status;

  const statusPatch =
    nextStatus !== order.status ? { status: nextStatus } : undefined;
  await ctx.db.patch("orders", order._id, {
    items: nextItems,
    ...statusPatch,
  });
  if (statusPatch) {
    try {
      await writeAuditLog(ctx, {
        actor,
        action: "order.kds_status_changed",
        targetType: "order",
        targetId: order.ticketCode,
        summary: `Changed #${order.ticketCode} (Table ${order.tableNumber ?? "?"}) status ${order.status} -> ${nextStatus}`,
      });
    } catch {
      console.warn("KDS audit log write failed", order.ticketCode);
    }
  }
  return {
    ok: true,
    autoAdvancedTo: nextStatus !== order.status ? nextStatus : null,
  };
}
