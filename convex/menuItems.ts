/**
 * Menu catalog queries, admin CRUD mutations, and image upload URL generator.
 *
 * How menu images work:
 * - Default seeded dishes point to static `/images/*.jpg` files in `public/images/`.
 * - When an admin uploads a new dish photo in `/admin`, we mint a short-lived Convex
 *   file-storage upload URL, validate the uploaded blob, and clean up old blobs safely
 *   when replaced (`deleteStorageBlobSafely`).
 * - Prices are enforced in integer piasters (`MIN_PRICE_PIASTERS` to `MAX_PRICE_PIASTERS`).
 */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  deleteStorageBlobSafely,
  ensureMenuItemsSeededIfEmpty,
  normalizeDishSlug,
  resolveDishForClient,
  sanitizeModifierList,
  seedDefaultMenuInDb,
  setCategorySoldOutForActor,
  toggleDishSoldOutForActor,
  validateImagePayload,
} from "./lib/menu/menuItemHelpers";
import { requireRole, writeAuditLog } from "./lib/auth/rbac";
import {
  dishCategoryValidator,
  dishStationValidator,
  dishTagValidator,
  modifierOptionValidator,
} from "./validators";

const MIN_PRICE_PIASTERS = 500;
const MAX_PRICE_PIASTERS = 2_000_000;

export const seedDefaultMenu = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    const result = await seedDefaultMenuInDb(ctx, now);
    if (result.inserted > 0) {
      await writeAuditLog(ctx, {
        actor,
        action: "menu.seed_default",
        targetType: "menuItem",
        targetId: "default-menu",
        summary: `Seeded ${result.inserted} default Krave menu dishes`,
      });
    }
    return { ok: true as const, ...result };
  },
});

export const listPublicMenu = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("menuItems")
      .withIndex("by_archived_and_sort", (q) => q.eq("isArchived", false))
      .take(200);
    return Promise.all(rows.map((row) => resolveDishForClient(ctx, row)));
  },
});

export const listAllMenuItemsAdmin = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const rows = await ctx.db.query("menuItems").take(250);
    const sorted = rows.toSorted((a, b) => a.sortOrder - b.sortOrder);
    return Promise.all(sorted.map((row) => resolveDishForClient(ctx, row)));
  },
});

export const generateImageUploadUrl = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const uploadUrl = await ctx.storage.generateUploadUrl();
    return { uploadUrl };
  },
});

const dishInputFields = {
  slug: v.string(),
  category: dishCategoryValidator,
  station: dishStationValidator,
  nameEn: v.string(),
  nameAr: v.string(),
  descEn: v.string(),
  descAr: v.string(),
  pricePiasters: v.number(),
  kcal: v.number(),
  specEn: v.string(),
  specAr: v.string(),
  imageUrl: v.string(),
  imageStorageId: v.optional(v.id("_storage")),
  tags: v.array(dishTagValidator),
  allergensEn: v.array(v.string()),
  allergensAr: v.array(v.string()),
  requiredLabelEn: v.string(),
  requiredLabelAr: v.string(),
  requiredOptions: v.array(modifierOptionValidator),
  extras: v.array(modifierOptionValidator),
  soldOut: v.optional(v.boolean()),
  sortOrder: v.optional(v.number()),
};

export const createDish = mutation({
  args: {
    sessionToken: v.string(),
    ...dishInputFields,
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    await ensureMenuItemsSeededIfEmpty(ctx, now);

    const failCreate = async (errorEn: string, errorAr: string) => {
      await deleteStorageBlobSafely(ctx, args.imageStorageId);
      return { ok: false as const, errorEn, errorAr };
    };

    const slug = normalizeDishSlug(args.slug || args.nameEn);
    if (slug.length < 2) {
      return failCreate(
        "Enter a valid English dish name or URL slug.",
        "اكتب اسم إنجليزي صحيح أو رابط مناسب للطبق.",
      );
    }

    const nameEn = args.nameEn.trim().slice(0, 80);
    const nameAr = args.nameAr.trim().slice(0, 80);
    if (nameEn.length < 2 || nameAr.length < 2) {
      return failCreate(
        "Both English and Arabic dish names are required.",
        "اسم الطبق بالعربي والإنجليزي مطلوب.",
      );
    }

    const pricePiasters = Math.round(args.pricePiasters);
    if (
      !Number.isInteger(pricePiasters) ||
      pricePiasters < MIN_PRICE_PIASTERS ||
      pricePiasters > MAX_PRICE_PIASTERS
    ) {
      return failCreate(
        "Price must be between 5 EGP and 20,000 EGP.",
        "السعر لازم يكون بين 5 ج.م و 20,000 ج.م.",
      );
    }

    const requiredOptions = sanitizeModifierList(args.requiredOptions, 12);
    if (requiredOptions.length < 1) {
      return failCreate(
        "Add at least one required option for guests to pick.",
        "أضف اختيار أساسي واحد على الأقل للطبق.",
      );
    }
    const extras = sanitizeModifierList(args.extras, 16);

    const existingSlug = await ctx.db
      .query("menuItems")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    // A renamed dish keeps its old id, so the new slug must not reuse that id either.
    const existingDishId = await ctx.db
      .query("menuItems")
      .withIndex("by_dish_id", (q) => q.eq("dishId", slug))
      .first();
    if (existingSlug || existingDishId) {
      return failCreate(
        `A dish with slug "${slug}" already exists.`,
        `يوجد طبق بالفعل بنفس الرابط "${slug}".`,
      );
    }

    const imageCheck = await validateImagePayload(
      ctx,
      args.imageUrl,
      args.imageStorageId,
    );
    if (!imageCheck.ok) {
      await deleteStorageBlobSafely(ctx, args.imageStorageId);
      return imageCheck;
    }

    const existingAll = await ctx.db.query("menuItems").take(250);
    const maxSort = existingAll.reduce(
      (max, row) => Math.max(max, row.sortOrder),
      0,
    );
    const soldOut = Boolean(args.soldOut);

    const docId = await ctx.db.insert("menuItems", {
      dishId: slug,
      slug,
      category: args.category,
      station: args.station,
      nameEn,
      nameAr,
      descEn: args.descEn.trim().slice(0, 320),
      descAr: args.descAr.trim().slice(0, 320),
      pricePiasters,
      kcal: Math.min(5000, Math.max(0, Math.round(args.kcal))),
      specEn: args.specEn.trim().slice(0, 80),
      specAr: args.specAr.trim().slice(0, 80),
      imageUrl: imageCheck.imageUrl,
      imageStorageId: imageCheck.imageStorageId,
      tags: [...new Set(args.tags)],
      allergensEn: args.allergensEn.map((a) => a.trim().slice(0, 40)).filter(Boolean),
      allergensAr: args.allergensAr.map((a) => a.trim().slice(0, 40)).filter(Boolean),
      requiredLabelEn: args.requiredLabelEn.trim().slice(0, 60) || "Style",
      requiredLabelAr: args.requiredLabelAr.trim().slice(0, 60) || "الاختيار",
      requiredOptions,
      extras,
      soldOut,
      isArchived: false,
      sortOrder:
        typeof args.sortOrder === "number" && Number.isFinite(args.sortOrder)
          ? Math.round(args.sortOrder)
          : maxSort + 10,
      createdAtMs: now,
      updatedAtMs: now,
      updatedByMemberId: actor.memberId,
    });

    await writeAuditLog(ctx, {
      actor,
      action: "menu.create",
      targetType: "menuItem",
      targetId: slug,
      summary: `Created dish "${nameEn}" (${(pricePiasters / 100).toFixed(0)} EGP)`,
    });

    return { ok: true as const, dishId: slug, docId };
  },
});

export const updateDish = mutation({
  args: {
    sessionToken: v.string(),
    dishId: v.string(),
    ...dishInputFields,
    clearUploadedImage: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    await ensureMenuItemsSeededIfEmpty(ctx, now);

    const existing = await ctx.db
      .query("menuItems")
      .withIndex("by_dish_id", (q) => q.eq("dishId", args.dishId))
      .unique();

    const newlyUploadedStorageId =
      args.imageStorageId && args.imageStorageId !== existing?.imageStorageId
        ? args.imageStorageId
        : undefined;

    const failUpdate = async (errorEn: string, errorAr: string) => {
      await deleteStorageBlobSafely(ctx, newlyUploadedStorageId);
      return { ok: false as const, errorEn, errorAr };
    };

    if (!existing) {
      return failUpdate("Dish not found.", "الطبق غير موجود.");
    }

    const slug = normalizeDishSlug(args.slug || existing.slug);
    if (slug.length < 2) {
      return failUpdate("Enter a valid URL slug.", "اكتب رابط صحيح للطبق.");
    }
    if (slug !== existing.slug) {
      const conflict = await ctx.db
        .query("menuItems")
        .withIndex("by_slug", (q) => q.eq("slug", slug))
        .unique();
      if (conflict && conflict._id !== existing._id) {
        return failUpdate(
          `Slug "${slug}" is already in use by another dish.`,
          `الرابط "${slug}" مستخدم في طبق تاني.`,
        );
      }
    }

    const nameEn = args.nameEn.trim().slice(0, 80);
    const nameAr = args.nameAr.trim().slice(0, 80);
    if (nameEn.length < 2 || nameAr.length < 2) {
      return failUpdate(
        "Both English and Arabic dish names are required.",
        "اسم الطبق بالعربي والإنجليزي مطلوب.",
      );
    }

    const pricePiasters = Math.round(args.pricePiasters);
    if (
      !Number.isInteger(pricePiasters) ||
      pricePiasters < MIN_PRICE_PIASTERS ||
      pricePiasters > MAX_PRICE_PIASTERS
    ) {
      return failUpdate(
        "Price must be between 5 EGP and 20,000 EGP.",
        "السعر لازم يكون بين 5 ج.م و 20,000 ج.م.",
      );
    }

    const requiredOptions = sanitizeModifierList(args.requiredOptions, 12);
    if (requiredOptions.length < 1) {
      return failUpdate(
        "Add at least one required option.",
        "أضف اختيار أساسي واحد على الأقل.",
      );
    }
    const extras = sanitizeModifierList(args.extras, 16);

    const nextStorageId = args.clearUploadedImage
      ? undefined
      : (args.imageStorageId ?? existing.imageStorageId);
    const imageCheck = await validateImagePayload(
      ctx,
      args.imageUrl,
      nextStorageId,
    );
    if (!imageCheck.ok) {
      await deleteStorageBlobSafely(ctx, newlyUploadedStorageId);
      return imageCheck;
    }

    // Delete superseded storage blob if replaced or cleared
    if (
      existing.imageStorageId &&
      existing.imageStorageId !== imageCheck.imageStorageId
    ) {
      await deleteStorageBlobSafely(ctx, existing.imageStorageId);
    }

    const soldOut =
      args.soldOut !== undefined ? Boolean(args.soldOut) : existing.soldOut;

    await ctx.db.patch("menuItems", existing._id, {
      slug,
      category: args.category,
      station: args.station,
      nameEn,
      nameAr,
      descEn: args.descEn.trim().slice(0, 320),
      descAr: args.descAr.trim().slice(0, 320),
      pricePiasters,
      kcal: Math.min(5000, Math.max(0, Math.round(args.kcal))),
      specEn: args.specEn.trim().slice(0, 80),
      specAr: args.specAr.trim().slice(0, 80),
      imageUrl: imageCheck.imageUrl,
      imageStorageId: imageCheck.imageStorageId,
      tags: [...new Set(args.tags)],
      allergensEn: args.allergensEn.map((a) => a.trim().slice(0, 40)).filter(Boolean),
      allergensAr: args.allergensAr.map((a) => a.trim().slice(0, 40)).filter(Boolean),
      requiredLabelEn: args.requiredLabelEn.trim().slice(0, 60) || "Style",
      requiredLabelAr: args.requiredLabelAr.trim().slice(0, 60) || "الاختيار",
      requiredOptions,
      extras,
      soldOut,
      sortOrder:
        typeof args.sortOrder === "number" && Number.isFinite(args.sortOrder)
          ? Math.round(args.sortOrder)
          : existing.sortOrder,
      updatedAtMs: now,
      updatedByMemberId: actor.memberId,
    });

    await writeAuditLog(ctx, {
      actor,
      action: "menu.update",
      targetType: "menuItem",
      targetId: existing.dishId,
      summary: `Updated dish "${nameEn}" (${(pricePiasters / 100).toFixed(0)} EGP)`,
    });

    return { ok: true as const, dishId: existing.dishId };
  },
});

export const archiveDish = mutation({
  args: { sessionToken: v.string(), dishId: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    await ensureMenuItemsSeededIfEmpty(ctx, now);
    const existing = await ctx.db
      .query("menuItems")
      .withIndex("by_dish_id", (q) => q.eq("dishId", args.dishId))
      .unique();
    if (!existing) {
      return { ok: false as const };
    }
    await ctx.db.patch("menuItems", existing._id, {
      isArchived: true,
      updatedAtMs: now,
      updatedByMemberId: actor.memberId,
    });
    await writeAuditLog(ctx, {
      actor,
      action: "menu.archive",
      targetType: "menuItem",
      targetId: existing.dishId,
      summary: `Archived dish "${existing.nameEn}"`,
    });
    return { ok: true as const };
  },
});

export const restoreDish = mutation({
  args: { sessionToken: v.string(), dishId: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    await ensureMenuItemsSeededIfEmpty(ctx, now);
    const existing = await ctx.db
      .query("menuItems")
      .withIndex("by_dish_id", (q) => q.eq("dishId", args.dishId))
      .unique();
    if (!existing) {
      return { ok: false as const };
    }
    await ctx.db.patch("menuItems", existing._id, {
      isArchived: false,
      updatedAtMs: now,
      updatedByMemberId: actor.memberId,
    });
    await writeAuditLog(ctx, {
      actor,
      action: "menu.restore",
      targetType: "menuItem",
      targetId: existing.dishId,
      summary: `Restored dish "${existing.nameEn}"`,
    });
    return { ok: true as const };
  },
});

export const toggleDishSoldOut = mutation({
  args: {
    sessionToken: v.string(),
    dishId: v.string(),
    category: dishCategoryValidator,
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["kitchen", "admin"]);
    return toggleDishSoldOutForActor(ctx, actor, args.dishId);
  },
});

export const setCategorySoldOut = mutation({
  args: {
    sessionToken: v.string(),
    dishes: v.array(
      v.object({
        dishId: v.string(),
        category: dishCategoryValidator,
      }),
    ),
    soldOut: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, args.sessionToken, ["kitchen", "admin"]);
    return setCategorySoldOutForActor(ctx, actor, args.dishes, args.soldOut);
  },
});
