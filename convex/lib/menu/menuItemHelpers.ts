/** Menu item validation, slug normalization, and storage image URL resolution helpers. */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { DEFAULT_MENU_SEED } from "./defaultMenuSeed";
import { writeAuditLog, type AuthenticatedMember } from "../auth/rbac";

const LOCAL_IMAGE_PATTERN = /^\/images\/[a-z0-9-]+\.(?:jpg|jpeg|png|webp)$/;
const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_UPLOAD_BYTES = 3_000_000;

export function normalizeDishSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function sanitizeModifierList(
  options: ReadonlyArray<{
    readonly id: string;
    readonly labelEn: string;
    readonly labelAr: string;
    readonly deltaPiasters: number;
  }>,
  maxItems: number,
) {
  const seen = new Set<string>();
  const cleaned: Array<{
    id: string;
    labelEn: string;
    labelAr: string;
    deltaPiasters: number;
  }> = [];

  for (const opt of options.slice(0, maxItems)) {
    const id = normalizeDishSlug(opt.id || opt.labelEn);
    const labelEn = opt.labelEn.trim().slice(0, 80);
    const labelAr = opt.labelAr.trim().slice(0, 80);
    if (!id || !labelEn || !labelAr || seen.has(id)) {
      continue;
    }
    seen.add(id);
    // Negative deltas are legitimate cheaper variants; pricing clamps the
    // final unit price at zero, so only bound the magnitude here.
    const delta = Number.isFinite(opt.deltaPiasters)
      ? Math.min(500_000, Math.max(-500_000, Math.round(opt.deltaPiasters)))
      : 0;
    cleaned.push({ id, labelEn, labelAr, deltaPiasters: delta });
  }
  return cleaned;
}

export async function resolveDishForClient(
  ctx: QueryCtx,
  doc: Doc<"menuItems">,
) {
  let image = doc.imageUrl;
  if (doc.imageStorageId) {
    const storageUrl = await ctx.storage.getUrl(doc.imageStorageId);
    if (storageUrl) {
      image = storageUrl;
    }
  }
  return {
    _id: doc._id,
    id: doc.dishId,
    slug: doc.slug,
    category: doc.category,
    station: doc.station,
    nameEn: doc.nameEn,
    nameAr: doc.nameAr,
    descEn: doc.descEn,
    descAr: doc.descAr,
    pricePiasters: doc.pricePiasters,
    kcal: doc.kcal,
    specEn: doc.specEn,
    specAr: doc.specAr,
    image,
    imageUrl: doc.imageUrl,
    imageStorageId: doc.imageStorageId,
    tags: doc.tags,
    allergensEn: doc.allergensEn,
    allergensAr: doc.allergensAr,
    requiredLabelEn: doc.requiredLabelEn,
    requiredLabelAr: doc.requiredLabelAr,
    requiredOptions: doc.requiredOptions,
    extras: doc.extras,
    soldOut: doc.soldOut,
    isArchived: doc.isArchived,
    sortOrder: doc.sortOrder,
    createdAtMs: doc.createdAtMs,
    updatedAtMs: doc.updatedAtMs,
  };
}

export async function validateImagePayload(
  ctx: MutationCtx,
  imageUrl: string,
  imageStorageId: Id<"_storage"> | undefined,
): Promise<
  | {
      readonly ok: true;
      readonly imageUrl: string;
      readonly imageStorageId?: Id<"_storage">;
    }
  | { readonly ok: false; readonly errorEn: string; readonly errorAr: string }
> {
  if (imageStorageId) {
    const meta = await ctx.db.system.get(imageStorageId);
    const contentType =
      meta?.contentType?.split(";")[0]?.trim().toLowerCase() ?? "";
    const validType = ALLOWED_UPLOAD_MIME_TYPES.has(contentType);
    const validSize = Boolean(
      meta && meta.size > 0 && meta.size <= MAX_UPLOAD_BYTES,
    );
    if (!meta || !validType || !validSize) {
      try {
        await ctx.storage.delete(imageStorageId);
      } catch {
        // Blob already removed or invalid reference
      }
      return {
        ok: false,
        errorEn:
          "Uploaded photo must be a JPG, PNG, or WebP image under 3 MB (SVG is not allowed).",
        errorAr:
          "الصورة المرفوعة لازم تكون JPG أو PNG أو WebP وحجمها أقل من 3 ميجا.",
      };
    }
    const fallbackUrl = LOCAL_IMAGE_PATTERN.test(imageUrl.trim())
      ? imageUrl.trim()
      : "/images/dish-smoked-smash.jpg";
    return { ok: true, imageUrl: fallbackUrl, imageStorageId };
  }

  const trimmed = imageUrl.trim();
  if (!LOCAL_IMAGE_PATTERN.test(trimmed)) {
    return {
      ok: false,
      errorEn:
        "Choose a preset Krave photo (/images/*.jpg|png|webp) or upload a JPG/PNG/WebP image.",
      errorAr:
        "اختار صورة من صور كريف الجاهزة أو ارفع صورة بصيغة JPG أو PNG أو WebP.",
    };
  }
  return { ok: true, imageUrl: trimmed, imageStorageId: undefined };
}

export async function deleteStorageBlobSafely(
  ctx: MutationCtx,
  storageId: Id<"_storage"> | undefined,
): Promise<void> {
  if (!storageId) {
    return;
  }
  try {
    await ctx.storage.delete(storageId);
  } catch {
    // Ignore already-deleted or invalid blobs
  }
}

export async function seedDefaultMenuInDb(
  ctx: MutationCtx,
  now: number,
): Promise<{
  readonly inserted: number;
  readonly skipped: number;
  readonly total: number;
}> {
  let inserted = 0;
  let skipped = 0;

  for (let i = 0; i < DEFAULT_MENU_SEED.length; i += 1) {
    const dish = DEFAULT_MENU_SEED[i]!;
    const existing = await ctx.db
      .query("menuItems")
      .withIndex("by_dish_id", (q) => q.eq("dishId", dish.dishId))
      .unique();
    if (existing) {
      skipped += 1;
      continue;
    }
    await ctx.db.insert("menuItems", {
      ...dish,
      soldOut: false,
      isArchived: false,
      sortOrder: (i + 1) * 10,
      createdAtMs: now,
      updatedAtMs: now,
    });
    inserted += 1;
  }

  return { inserted, skipped, total: DEFAULT_MENU_SEED.length };
}

export async function ensureMenuItemsSeededIfEmpty(
  ctx: MutationCtx,
  now: number,
): Promise<void> {
  const firstRow = await ctx.db.query("menuItems").first();
  if (!firstRow) {
    await seedDefaultMenuInDb(ctx, now);
  }
}

export async function toggleDishSoldOutForActor(
  ctx: MutationCtx,
  actor: AuthenticatedMember,
  dishId: string,
): Promise<{ readonly soldOut: boolean }> {
  const now = Date.now();
  await ensureMenuItemsSeededIfEmpty(ctx, now);
  const item = await ctx.db
    .query("menuItems")
    .withIndex("by_dish_id", (q) => q.eq("dishId", dishId))
    .unique();

  if (!item) {
    return { soldOut: false };
  }

  const nextSoldOut = !item.soldOut;
  await ctx.db.patch("menuItems", item._id, {
    soldOut: nextSoldOut,
    updatedAtMs: now,
    updatedByMemberId: actor.memberId,
  });

  await writeAuditLog(ctx, {
    actor,
    action: nextSoldOut ? "stock.sold_out" : "stock.restore",
    targetType: "menuItem",
    targetId: dishId,
    summary: nextSoldOut
      ? `Marked ${item.nameEn} sold out`
      : `Restored ${item.nameEn}`,
  });

  return { soldOut: nextSoldOut };
}

export async function setCategorySoldOutForActor(
  ctx: MutationCtx,
  actor: AuthenticatedMember,
  dishes: ReadonlyArray<{
    readonly dishId: string;
    readonly category: Doc<"menuItems">["category"];
  }>,
  soldOut: boolean,
): Promise<{ readonly updated: number }> {
  const now = Date.now();
  await ensureMenuItemsSeededIfEmpty(ctx, now);
  let updated = 0;

  // The admin menu holds at most 250 dishes, so a whole-menu action covers all of them.
  for (const entry of dishes.slice(0, 250)) {
    const item = await ctx.db
      .query("menuItems")
      .withIndex("by_dish_id", (q) => q.eq("dishId", entry.dishId))
      .first();
    if (item && item.soldOut !== soldOut) {
      await ctx.db.patch("menuItems", item._id, {
        soldOut,
        updatedAtMs: now,
        updatedByMemberId: actor.memberId,
      });
      updated += 1;
    }
  }

  await writeAuditLog(ctx, {
    actor,
    action: soldOut ? "stock.bulk_sold_out" : "stock.bulk_restore",
    targetType: "menuCategory",
    targetId: dishes[0]?.category ?? "all",
    summary: soldOut
      ? `Marked ${updated} dishes sold out`
      : `Restored ${updated} dishes`,
  });

  return { updated };
}
