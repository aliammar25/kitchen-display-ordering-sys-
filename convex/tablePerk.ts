/**
 * The free table perk: one dish for every set spend a table's orders reach, up to a cap.
 * Guests read it in the bag; admins change it in Menu Manager.
 */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireRole, writeAuditLog } from "./lib/auth/rbac";
import {
  MAX_TABLE_PERK_MAX_PER_TABLE,
  MAX_TABLE_PERK_THRESHOLD_PIASTERS,
  MIN_TABLE_PERK_THRESHOLD_PIASTERS,
  readTablePerkForClient,
} from "./lib/menu/tablePerk";

/** The complimentary table perk shown in the guest bag and the admin Menu Manager. */
export const getTablePerk = query({
  args: {},
  handler: (ctx) => readTablePerkForClient(ctx),
});

export const updateTablePerk = mutation({
  args: {
    sessionToken: v.string(),
    enabled: v.boolean(),
    dishId: v.string(),
    thresholdPiasters: v.number(),
    maxPerTable: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
    const dish = await ctx.db
      .query("menuItems")
      .withIndex("by_dish_id", (q) => q.eq("dishId", args.dishId))
      .first();
    if (!dish || dish.isArchived) {
      return {
        ok: false as const,
        errorEn: "Pick a dish that is on the menu.",
        errorAr: "اختار طبق موجود في المنيو.",
      };
    }
    const threshold = Math.round(args.thresholdPiasters);
    if (
      !Number.isFinite(threshold) ||
      threshold < MIN_TABLE_PERK_THRESHOLD_PIASTERS ||
      threshold > MAX_TABLE_PERK_THRESHOLD_PIASTERS
    ) {
      return {
        ok: false as const,
        errorEn: "Set a spend between 100 and 20,000 EGP.",
        errorAr: "حدد مبلغ بين 100 و 20,000 جنيه.",
      };
    }
    const maxPerTable = args.maxPerTable ?? 1;
    if (
      !Number.isInteger(maxPerTable) ||
      maxPerTable < 1 ||
      maxPerTable > MAX_TABLE_PERK_MAX_PER_TABLE
    ) {
      return {
        ok: false as const,
        errorEn: `Allow between 1 and ${MAX_TABLE_PERK_MAX_PER_TABLE} free dishes per table.`,
        errorAr: `حدد من 1 لـ ${MAX_TABLE_PERK_MAX_PER_TABLE} أطباق مجانية للترابيزة.`,
      };
    }
    const now = Date.now();
    const patch = {
      enabled: args.enabled,
      dishId: dish.dishId,
      thresholdPiasters: threshold,
      maxPerTable,
      updatedAtMs: now,
      updatedByMemberId: actor.memberId,
    };
    const existing = await ctx.db.query("tablePerkSettings").first();
    if (existing) {
      await ctx.db.patch("tablePerkSettings", existing._id, patch);
    } else {
      await ctx.db.insert("tablePerkSettings", patch);
    }
    await writeAuditLog(ctx, {
      actor,
      action: "menu.table_perk",
      targetType: "menuItem",
      targetId: dish.dishId,
      summary: args.enabled
        ? `Table perk: free "${dish.nameEn}" every ${threshold / 100} EGP, up to ${maxPerTable} per table`
        : "Table perk turned off",
    });
    return { ok: true as const };
  },
});
