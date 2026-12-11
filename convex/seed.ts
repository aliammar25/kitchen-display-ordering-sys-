/**
 * Internal CLI-only seed mutations (run via `npx convex run seed:...` during environment setup).
 *
 * Populates the 12 Maadi floor tables (Patio, Indoor, Chef Counter, Private), starter menu
 * dishes, and sample reviews. Because these are `internalMutation`s, browsers can never call
 * them. Rarely needs edits unless you change the restaurant's physical floor layout.
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { generateRandomHex } from "./lib/security/crypto";
import { DEFAULT_MENU_SEED } from "./lib/menu/defaultMenuSeed";
import { buildSafeMenuSeedUpdates } from "./lib/menu/menuSeedUpdates";
import { mintOrderTrackingToken } from "./lib/orders/orderDb";
import {
  loadSpatialFloorTables,
  loadWindowBookingsForDate,
  resolveReservationInterval,
} from "./lib/reservations/reservationDb";
import {
  allocateTables,
  getSeatingDurationMinutes,
  GRACE_PERIOD_MS,
  MAADI_FLOOR_TABLES,
} from "./lib/reservations/reservationEngine";
import { memberRoleValidator } from "./validators";

export const INITIAL_FLOOR_TABLES = MAADI_FLOOR_TABLES;

export const seedFloorTables = internalMutation({
  args: {},
  handler: async (ctx) => {
    let inserted = 0;
    let patched = 0;
    for (const table of INITIAL_FLOOR_TABLES) {
      const existing = await ctx.db
        .query("tables")
        .withIndex("by_number", (q) => q.eq("number", table.number))
        .unique();
      if (!existing) {
        await ctx.db.insert("tables", {
          number: table.number,
          seats: table.seats,
          shape: table.shape,
          zone: table.zone,
          x: table.x,
          y: table.y,
          adjacentTo: [...table.adjacentTo],
        });
        inserted += 1;
        continue;
      }

      const existingAdj = existing.adjacentTo ?? [];
      const adjMatches =
        existingAdj.length === table.adjacentTo.length &&
        table.adjacentTo.every((n, i) => existingAdj[i] === n);
      const needsPatch =
        existing.seats !== table.seats ||
        existing.shape !== table.shape ||
        existing.zone !== table.zone ||
        existing.x !== table.x ||
        existing.y !== table.y ||
        !adjMatches;

      if (needsPatch) {
        await ctx.db.patch("tables", existing._id, {
          seats: table.seats,
          shape: table.shape,
          zone: table.zone,
          x: table.x,
          y: table.y,
          adjacentTo: [...table.adjacentTo],
        });
        patched += 1;
      }
    }
    return { inserted, patched, total: INITIAL_FLOOR_TABLES.length };
  },
});

const INITIAL_GUEST_REVIEWS: ReadonlyArray<{
  readonly dishId: string;
  readonly authorName: string;
  readonly authorNameAr: string;
  readonly authorAvatarId: number;
  readonly rating: number;
  readonly comment: string;
  readonly commentAr: string;
  readonly verifiedOrder: boolean;
}> = [
  {
    dishId: "double-smash-burger",
    authorName: "Nadine M.",
    authorNameAr: "نادين م.",
    authorAvatarId: 5,
    rating: 5,
    comment:
      "Crispy caramelized edges, juicy double patty, and we split the check right in ten seconds.",
    commentAr:
      "حواف مقرمشة ولحمة طرية ومظبوطة، وأحلى حاجة إننا قسّمنا الحساب في ثواني.",
    verifiedOrder: true,
  },
  {
    dishId: "hot-honey-pepperoni-pizza",
    authorName: "Ziad H.",
    authorNameAr: "زياد ح.",
    authorAvatarId: 2,
    rating: 5,
    comment:
      "Blistered sourdough crust with real spicy honey heat. Ordered two more for the table without flagging down anyone.",
    commentAr:
      "العجينة خفيفة ومقرمشة والعسل الحراق مع البيبروني تحفة، طلبنا اتنين زيادة للترابيزة من الموبايل على طول.",
    verifiedOrder: true,
  },
  {
    dishId: "charcoal-kofta-platter",
    authorName: "Hassan A.",
    authorNameAr: "حسن ع.",
    authorAvatarId: 0,
    rating: 5,
    comment:
      "Smoky charcoal-grilled flavor and super tender kofta. Best part is the whole table's food landed piping hot together.",
    commentAr:
      "طعم الشوي على الفحم تحفة والكفتة طرية ومظبوطة، وأحلى حاجة إن أكل الترابيزة كله نزل سخن مع بعض.",
    verifiedOrder: true,
  },
  {
    dishId: "hot-crispy-pie",
    authorName: "Farida R.",
    authorNameAr: "فريدة ر.",
    authorAvatarId: 4,
    rating: 5,
    comment:
      "Flaky, piping hot out of the oven, and the cinnamon-apple filling tastes homemade. Best finish to a table feast.",
    commentAr:
      "مقرمشة وطالعة سخنة من الفرن وحشوة التفاح بالقرفة بيتي بجد، أحلى تحلية بعد الأكل.",
    verifiedOrder: true,
  },
];

export const seedStarterReviews = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    let inserted = 0;
    let updated = 0;
    for (let i = 0; i < INITIAL_GUEST_REVIEWS.length; i += 1) {
      const review = INITIAL_GUEST_REVIEWS[i]!;
      const existing = await ctx.db
        .query("dishReviews")
        .withIndex("by_dish", (q) => q.eq("dishId", review.dishId))
        .first();
      if (!existing) {
        await ctx.db.insert("dishReviews", {
          ...review,
          createdAtMs:
            now - (INITIAL_GUEST_REVIEWS.length - i) * 36 * 60 * 60 * 1000,
        });
        inserted += 1;
      } else if (!existing.authorMemberId) {
        await ctx.db.patch("dishReviews", existing._id, {
          authorName: review.authorName,
          authorNameAr: review.authorNameAr,
          comment: review.comment,
          commentAr: review.commentAr,
        });
        updated += 1;
      }
    }
    return { inserted, updated };
  },
});

export const seedMenuItems = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    let inserted = 0;
    let patched = 0;
    let skipped = 0;

    for (let i = 0; i < DEFAULT_MENU_SEED.length; i += 1) {
      const dish = DEFAULT_MENU_SEED[i]!;
      const existing = await ctx.db
        .query("menuItems")
        .withIndex("by_dish_id", (q) => q.eq("dishId", dish.dishId))
        .unique();
      if (existing) {
        const updates = buildSafeMenuSeedUpdates(existing, dish);
        if (updates.patchCategory) {
          await ctx.db.patch("menuItems", existing._id, { category: "desserts", updatedAtMs: now });
        }
        if (updates.patchImageUrl) {
          await ctx.db.patch("menuItems", existing._id, { imageUrl: dish.imageUrl, updatedAtMs: now });
        }
        if (updates.patchNameAr) {
          await ctx.db.patch("menuItems", existing._id, { nameAr: dish.nameAr, updatedAtMs: now });
        }
        if (updates.patchDescEn) {
          await ctx.db.patch("menuItems", existing._id, { descEn: dish.descEn, updatedAtMs: now });
        }
        if (updates.patchDescAr) {
          await ctx.db.patch("menuItems", existing._id, { descAr: dish.descAr, updatedAtMs: now });
        }
        if (updates.patchSpecEn) {
          await ctx.db.patch("menuItems", existing._id, { specEn: dish.specEn, updatedAtMs: now });
        }
        if (updates.patchSpecAr) {
          await ctx.db.patch("menuItems", existing._id, { specAr: dish.specAr, updatedAtMs: now });
        }
        if (updates.patchCrustOption) {
          await ctx.db.patch("menuItems", existing._id, {
            requiredOptions: existing.requiredOptions.map((o) => {
              const seedOpt = dish.requiredOptions.find((s) => s.id === o.id);
              const nextAr = o.labelAr === "عجينة فرن حجري 48 ساعة" ? "عجينة 48 ساعة" : o.labelAr;
              const nextEn =
                seedOpt && /stone[ -]?oven|stone[ -]?deck|stone[ -]?baked/i.test(o.labelEn)
                  ? seedOpt.labelEn
                  : o.labelEn;
              return nextAr !== o.labelAr || nextEn !== o.labelEn
                ? { ...o, labelAr: nextAr, labelEn: nextEn }
                : o;
            }),
            updatedAtMs: now,
          });
        }
        if (updates.anyChange) {
          patched += 1;
        } else {
          skipped += 1;
        }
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

    return { inserted, patched, skipped, total: DEFAULT_MENU_SEED.length };
  },
});

export const setMemberRoleInternal = internalMutation({
  args: {
    email: v.string(),
    role: memberRoleValidator,
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    const now = Date.now();
    const existing = await ctx.db
      .query("members")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      await ctx.db.patch("members", existing._id, {
        role: args.role,
        disabled: false,
        roleUpdatedAtMs: now,
      });
      return { ok: true as const, created: false as const, memberId: existing._id };
    }
    const memberId = await ctx.db.insert("members", {
      email,
      name: args.name?.trim().slice(0, 24) || email.split("@")[0] || "Staff",
      avatarId: 0,
      avatarStyle: "face",
      dietaryNote: "",
      favoriteDishIds: [],
      role: args.role,
      roleUpdatedAtMs: now,
      joinedAtMs: now,
    });
    return { ok: true as const, created: true as const, memberId };
  },
});

/**
 * Idempotent backfill for legacy v1 reservations lacking spatial v2 metadata
 * (`startMs`, `endMs`, `assignedTableNumbers`, `manageToken`, `releaseJobId`).
 * Safe to run repeatedly in batches via `npx convex run seed:backfillReservationsV2`.
 */
export const backfillReservationsV2 = internalMutation({
  args: {
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const limit = Math.min(200, Math.max(1, Math.round(args.batchSize ?? 50)));
    const rows = await ctx.db.query("reservations").take(limit * 4);
    const tables = await loadSpatialFloorTables(ctx);

    let scanned = 0;
    let backfilled = 0;
    const unallocatableCodes: Array<string> = [];
    let remaining = 0;

    for (const row of rows) {
      const needsV2 =
        row.startMs === undefined ||
        row.endMs === undefined ||
        !row.manageToken ||
        ((row.status === "confirmed" || row.status === "seated") &&
          !row.assignedTableNumbers?.length);

      if (!needsV2) {
        continue;
      }
      if (scanned >= limit) {
        remaining += 1;
        continue;
      }
      scanned += 1;

      const interval = resolveReservationInterval(row);
      const durationMinutes =
        row.seatingDurationMinutes ?? getSeatingDurationMinutes(row.guests);
      const startMs = interval?.startMs;
      const endMs = interval?.endMs;
      const graceExpiresAtMs =
        row.graceExpiresAtMs ??
        (startMs !== undefined ? startMs + GRACE_PERIOD_MS : undefined);
      const manageToken = row.manageToken ?? generateRandomHex(24);

      let assignedTableNumbers = row.assignedTableNumbers;
      let assignedZone = row.assignedZone;

      if (
        (row.status === "confirmed" || row.status === "seated") &&
        !assignedTableNumbers?.length &&
        startMs !== undefined &&
        endMs !== undefined
      ) {
        const existingBookings = await loadWindowBookingsForDate(
          ctx,
          row.date,
          tables,
          now,
          { startMs, endMs },
        );
        const allocation = allocateTables({
          tables,
          existingBookings,
          guests: Math.min(20, Math.max(1, Math.round(row.guests))),
          startMs,
          endMs,
          preferredZone: row.seatingZone ?? "any",
          excludeBookingId: String(row._id),
        });
        if (allocation.ok) {
          assignedTableNumbers = [...allocation.tableNumbers];
          assignedZone = allocation.zone;
        } else {
          unallocatableCodes.push(row.code);
        }
      }

      let releaseJobId = row.releaseJobId;
      if (
        row.status === "confirmed" &&
        !releaseJobId &&
        graceExpiresAtMs !== undefined &&
        graceExpiresAtMs > now
      ) {
        releaseJobId = await ctx.scheduler.runAt(
          graceExpiresAtMs,
          internal.reservations.releaseExpiredHold,
          { reservationId: row._id },
        );
      }

      await ctx.db.patch("reservations", row._id, {
        startMs,
        endMs,
        graceExpiresAtMs,
        seatingDurationMinutes: durationMinutes,
        assignedTableNumbers,
        assignedZone,
        manageToken,
        releaseJobId,
        updatedAtMs: now,
      });
      backfilled += 1;
    }

    return {
      scanned,
      backfilled,
      unallocatableCodes,
      remaining,
    };
  },
});

/**
 * Idempotent backfill that mints a 24-byte random `trackingToken` for every
 * legacy order missing one so pre-v1.1.1 orders can never be enumerated.
 * Safe to invoke repeatedly in batches via `npx convex run seed:backfillOrderTrackingTokens`.
 */
export const backfillOrderTrackingTokens = internalMutation({
  args: {
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = Math.min(200, Math.max(1, Math.round(args.batchSize ?? 100)));
    const MAX_SCAN = 2000;
    let scanned = 0;
    let backfilled = 0;
    let hasMore = false;

    for await (const order of ctx.db.query("orders")) {
      scanned += 1;
      if (!order.trackingToken) {
        if (backfilled >= limit) {
          hasMore = true;
          break;
        }
        await ctx.db.patch("orders", order._id, {
          trackingToken: mintOrderTrackingToken(),
        });
        backfilled += 1;
      }
      if (scanned >= MAX_SCAN) {
        hasMore = true;
        break;
      }
    }

    return { scanned, backfilled, hasMore };
  },
});

/**
 * Idempotent backfill that computes exact `ratingSum`, `ratingCount`, and
 * `featuredReviewId` on `menuItems` so `reviews:listSummaries` runs in O(1)
 * per dish without scanning `dishReviews`.
 */
export const backfillDishRatingAggregates = internalMutation({
  args: {},
  handler: async (ctx) => {
    const menuRows = await ctx.db.query("menuItems").take(250);
    let updated = 0;
    for (const item of menuRows) {
      let ratingSum = 0;
      let ratingCount = 0;
      let featured:
        | {
            readonly id: (typeof item)["featuredReviewId"];
            readonly verifiedOrder: boolean;
            readonly rating: number;
          }
        | undefined;
      for await (const row of ctx.db
        .query("dishReviews")
        .withIndex("by_dish", (q) => q.eq("dishId", item.dishId))
        .order("desc")) {
        ratingSum += row.rating;
        ratingCount += 1;
        if (
          !featured ||
          (row.verifiedOrder && !featured.verifiedOrder) ||
          (row.verifiedOrder === featured.verifiedOrder &&
            row.rating > featured.rating)
        ) {
          featured = {
            id: row._id,
            verifiedOrder: row.verifiedOrder,
            rating: row.rating,
          };
        }
      }
      await ctx.db.patch("menuItems", item._id, {
        ratingSum,
        ratingCount,
        featuredReviewId: featured?.id,
      });
      updated += 1;
    }
    return { updated };
  },
});
