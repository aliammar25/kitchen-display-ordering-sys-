/** Verified-purchase dish review queries and mutations. */
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { resolveMemberBySessionToken } from "./auth";

const MIN_COMMENT_LENGTH = 4;
const MAX_COMMENT_LENGTH = 280;
const MAX_REVIEWS_RETURNED_IN_LIST = 40;
const MAX_FALLBACK_SUMMARY_REVIEWS = 500;
const MAX_MEMBER_ORDERS_SCAN = 2000;

interface FeaturedReviewSummary {
  readonly id: Id<"dishReviews">;
  readonly authorName: string;
  readonly authorNameAr?: string;
  readonly authorAvatarId: number;
  readonly authorAvatarStyle?: "face" | "initials";
  readonly authorAvatarImageUrl?: string;
  readonly rating: number;
  readonly comment: string;
  readonly commentAr?: string;
  readonly verifiedOrder: boolean;
  readonly createdAtMs: number;
}

function toFeaturedSummary(row: Doc<"dishReviews">): FeaturedReviewSummary {
  return {
    id: row._id,
    authorName: row.authorName,
    authorNameAr: row.authorNameAr,
    authorAvatarId: row.authorAvatarId,
    authorAvatarStyle: row.authorAvatarStyle,
    authorAvatarImageUrl: row.authorAvatarImageUrl,
    rating: row.rating,
    comment: row.comment,
    commentAr: row.commentAr,
    verifiedOrder: row.verifiedOrder,
    createdAtMs: row.createdAtMs,
  };
}

function isBetterFeaturedReview(
  candidate: { readonly verifiedOrder: boolean; readonly rating: number },
  current: { readonly verifiedOrder: boolean; readonly rating: number },
): boolean {
  return (
    (candidate.verifiedOrder && !current.verifiedOrder) ||
    (candidate.verifiedOrder === current.verifiedOrder &&
      candidate.rating > current.rating)
  );
}

async function pickFeaturedReviewIdForDish(
  ctx: MutationCtx,
  dishId: string,
): Promise<Id<"dishReviews"> | undefined> {
  const recent = await ctx.db
    .query("dishReviews")
    .withIndex("by_dish", (q) => q.eq("dishId", dishId))
    .order("desc")
    .take(25);
  let best = recent[0];
  for (const row of recent) {
    if (best && isBetterFeaturedReview(row, best)) {
      best = row;
    }
  }
  return best?._id;
}

async function syncMenuItemRatingAggregate(
  ctx: MutationCtx,
  dishId: string,
  delta: {
    readonly ratingDelta: number;
    readonly countDelta: number;
    readonly candidateReview?: {
      readonly id: Id<"dishReviews">;
      readonly verifiedOrder: boolean;
      readonly rating: number;
    };
    readonly removedReviewId?: Id<"dishReviews">;
  },
): Promise<void> {
  const menuItem = await ctx.db
    .query("menuItems")
    .withIndex("by_dish_id", (q) => q.eq("dishId", dishId))
    .unique();
  if (!menuItem) {
    return;
  }

  if (menuItem.ratingCount === undefined || menuItem.ratingSum === undefined) {
    let ratingSum = 0;
    let ratingCount = 0;
    let featured: Doc<"dishReviews"> | undefined;
    for await (const row of ctx.db
      .query("dishReviews")
      .withIndex("by_dish", (q) => q.eq("dishId", dishId))
      .order("desc")) {
      ratingSum += row.rating;
      ratingCount += 1;
      if (!featured || isBetterFeaturedReview(row, featured)) {
        featured = row;
      }
    }
    await ctx.db.patch("menuItems", menuItem._id, {
      ratingSum,
      ratingCount,
      featuredReviewId: featured?._id,
    });
    return;
  }

  let nextCount = Math.max(0, menuItem.ratingCount + delta.countDelta);
  let nextSum =
    nextCount === 0 ? 0 : Math.max(0, menuItem.ratingSum + delta.ratingDelta);
  let nextFeaturedId = menuItem.featuredReviewId;
  if (nextCount === 0) {
    nextFeaturedId = undefined;
  } else if (delta.removedReviewId) {
    const currentExists =
      nextFeaturedId && nextFeaturedId !== delta.removedReviewId
        ? Boolean(await ctx.db.get("dishReviews", nextFeaturedId))
        : false;
    if (!currentExists) {
      nextFeaturedId = await pickFeaturedReviewIdForDish(ctx, dishId);
      if (!nextFeaturedId) {
        nextCount = 0;
        nextSum = 0;
      }
    }
  } else if (delta.candidateReview) {
    if (!nextFeaturedId) {
      nextFeaturedId = delta.candidateReview.id;
    } else if (nextFeaturedId === delta.candidateReview.id) {
      nextFeaturedId =
        delta.ratingDelta < 0
          ? await pickFeaturedReviewIdForDish(ctx, dishId)
          : delta.candidateReview.id;
    } else {
      const current = await ctx.db.get("dishReviews", nextFeaturedId);
      if (!current || isBetterFeaturedReview(delta.candidateReview, current)) {
        nextFeaturedId = delta.candidateReview.id;
      }
    }
  }
  await ctx.db.patch("menuItems", menuItem._id, {
    ratingSum: nextSum,
    ratingCount: nextCount,
    featuredReviewId: nextFeaturedId,
  });
}

async function hasMemberPaidOrderForDish(
  ctx: QueryCtx | MutationCtx,
  memberId: Id<"members">,
  dishId: string,
): Promise<boolean> {
  const orderQuery = ctx.db
    .query("orders")
    .withIndex("by_member", (q) => q.eq("memberId", memberId))
    .order("desc");

  let scanned = 0;
  for await (const order of orderQuery) {
    scanned += 1;
    if (
      order.paymentStatus === "paid" &&
      order.status !== "cancelled" &&
      order.items.some((item) => item.dishId === dishId)
    ) {
      return true;
    }
    if (scanned >= MAX_MEMBER_ORDERS_SCAN) {
      break;
    }
  }
  return false;
}

export const listByDish = query({
  args: {
    dishId: v.string(),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    const [menuItem, docs, canReview] = await Promise.all([
      ctx.db
        .query("menuItems")
        .withIndex("by_dish_id", (q) => q.eq("dishId", args.dishId))
        .unique(),
      ctx.db
        .query("dishReviews")
        .withIndex("by_dish", (q) => q.eq("dishId", args.dishId))
        .order("desc")
        .take(MAX_REVIEWS_RETURNED_IN_LIST),
      member
        ? hasMemberPaidOrderForDish(ctx, member.memberId, args.dishId)
        : Promise.resolve(false),
    ]);

    const hasAggregate =
      menuItem !== null &&
      menuItem.ratingCount !== undefined &&
      menuItem.ratingSum !== undefined;
    const totalCount = hasAggregate ? menuItem.ratingCount! : docs.length;
    const sum = hasAggregate
      ? menuItem.ratingSum!
      : docs.reduce((acc, row) => acc + row.rating, 0);
    const averageRating =
      totalCount > 0 ? Math.round((sum / totalCount) * 10) / 10 : 0;

    return {
      averageRating,
      totalCount,
      canReview,
      reviews: docs.map((row) => ({
        id: row._id,
        dishId: row.dishId,
        authorName: row.authorName,
        authorNameAr: row.authorNameAr,
        authorAvatarId: row.authorAvatarId,
        authorAvatarStyle: row.authorAvatarStyle,
        authorAvatarImageUrl: row.authorAvatarImageUrl,
        rating: row.rating,
        comment: row.comment,
        commentAr: row.commentAr,
        verifiedOrder: row.verifiedOrder,
        createdAtMs: row.createdAtMs,
        isMine: Boolean(
          member?.memberId && row.authorMemberId === member.memberId,
        ),
      })),
    };
  },
});

export const listSummaries = query({
  args: {},
  handler: async (ctx) => {
    const menuRows = await ctx.db
      .query("menuItems")
      .withIndex("by_archived_and_sort", (q) => q.eq("isArchived", false))
      .take(250);

    const summaries: Array<{
      readonly dishId: string;
      readonly averageRating: number;
      readonly totalCount: number;
      readonly featured: FeaturedReviewSummary;
    }> = [];

    const unpopulatedDishIds = new Set<string>();
    const populatedRatedRows: Array<Doc<"menuItems">> = [];
    for (const row of menuRows) {
      if (row.ratingCount === undefined || row.ratingSum === undefined) {
        unpopulatedDishIds.add(row.dishId);
      } else if (row.ratingCount > 0) {
        populatedRatedRows.push(row);
      }
    }
  const populatedFeatured = await Promise.all(
      populatedRatedRows.map(async (row) => {
        const direct = row.featuredReviewId
          ? await ctx.db.get("dishReviews", row.featuredReviewId)
          : null;
        return {
          row,
          featured:
            direct ??
            (await ctx.db
              .query("dishReviews")
              .withIndex("by_dish", (q) => q.eq("dishId", row.dishId))
              .order("desc")
              .first()),
        };
      }),
    );
    for (const { row, featured } of populatedFeatured) {
      if (!featured || !row.ratingCount || row.ratingCount <= 0) {
        continue;
      }
      summaries.push({
        dishId: row.dishId,
        averageRating:
          Math.round(((row.ratingSum ?? 0) / row.ratingCount) * 10) / 10,
        totalCount: row.ratingCount,
        featured: toFeaturedSummary(featured),
      });
    }

    // Single bounded fallback scan for pre-backfill dishes (or unseeded menuItems)
    if (menuRows.length === 0 || unpopulatedDishIds.size > 0) {
      const recentReviews = await ctx.db
        .query("dishReviews")
        .withIndex("by_created")
        .order("desc")
        .take(MAX_FALLBACK_SUMMARY_REVIEWS);

      const grouped = new Map<
        string,
        { sum: number; count: number; featured: Doc<"dishReviews"> }
      >();
      for (const review of recentReviews) {
        if (menuRows.length > 0 && !unpopulatedDishIds.has(review.dishId)) {
          continue;
        }
        const entry = grouped.get(review.dishId);
        if (!entry) {
          grouped.set(review.dishId, {
            sum: review.rating,
            count: 1,
            featured: review,
          });
        } else {
          entry.sum += review.rating;
          entry.count += 1;
          if (isBetterFeaturedReview(review, entry.featured)) {
            entry.featured = review;
          }
        }
      }

      for (const [dishId, stats] of grouped) {
        summaries.push({
          dishId,
          averageRating: Math.round((stats.sum / stats.count) * 10) / 10,
          totalCount: stats.count,
          featured: toFeaturedSummary(stats.featured),
        });
      }
    }

    return summaries;
  },
});

/**
 * Production-grade review submission:
 * - Strictly requires a valid authenticated member sessionToken (no anonymous / arbitrary names).
 * - Author name & avatar are derived 100% from the verified `members` document on the server.
 * - Verified Order badge is granted strictly by inspecting paid orders owned by `member.memberId`.
 */
export const submitReview = mutation({
  args: {
    dishId: v.string(),
    rating: v.number(),
    comment: v.string(),
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    if (!member) {
      return {
        ok: false as const,
        errorCode: "auth_required" as const,
        errorEn: "Sign in to your account to post a review.",
        errorAr: "سجّل دخولك بحسابك أولاً لإضافة تقييم.",
      };
    }

    const now = Date.now();
    const dishId = args.dishId.trim().slice(0, 64);
    const comment = args.comment
      .replaceAll(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "")
      .trim()
      .replaceAll(/\s+/g, " ");

    if (!dishId) {
      return { ok: false as const, errorEn: "Dish not found.", errorAr: "الطبق غير موجود." };
    }
    if (
      !Number.isFinite(args.rating) ||
      !Number.isInteger(args.rating) ||
      args.rating < 1 ||
      args.rating > 5
    ) {
      return { ok: false as const, errorEn: "Choose a rating between 1 and 5 stars.", errorAr: "اختار تقييم من 1 إلى 5 نجوم." };
    }
    const rating = args.rating;
    if (comment.length < MIN_COMMENT_LENGTH || !/\p{L}|\p{N}/u.test(comment)) {
      return { ok: false as const, errorEn: "Write at least a few words about how the dish tasted.", errorAr: "اكتب كلمتين على الأقل عن رأيك في الطبق." };
    }
    if (comment.length > MAX_COMMENT_LENGTH) {
      return { ok: false as const, errorEn: `Keep your review under ${MAX_COMMENT_LENGTH} characters.`, errorAr: `خلي التقييم أقل من ${MAX_COMMENT_LENGTH} حرف.` };
    }

    const hasOrderedDish = await hasMemberPaidOrderForDish(
      ctx,
      member.memberId,
      dishId,
    );
    const dishRow = await ctx.db.query("menuItems").withIndex("by_dish_id", (q) => q.eq("dishId", dishId)).first();
    if (dishRow?.isArchived) {
      return { ok: false as const, errorEn: "This dish is no longer on the menu.", errorAr: "الطبق ده مش موجود في المنيو دلوقتي." };
    }
    if (!hasOrderedDish) {
      return { ok: false as const, errorCode: "order_required" as const, errorEn: "Order and pay for this dish on your account before leaving a review.", errorAr: "لازم تطلب الطبق ده وتدفعه من حسابك الأول عشان تقدر تقيّمه." };
    }
    const verifiedOrder = true;

    const existingMine = await ctx.db
      .query("dishReviews")
      .withIndex("by_author_and_dish", (q) =>
        q.eq("authorMemberId", member.memberId).eq("dishId", dishId),
      )
      .first();

    if (existingMine) {
      const nextVerified = existingMine.verifiedOrder || verifiedOrder;
      await ctx.db.patch("dishReviews", existingMine._id, {
        authorName: member.name,
        authorAvatarId: member.avatarId,
        authorAvatarStyle: member.avatarStyle,
        authorAvatarImageUrl: member.avatarImageUrl,
        rating,
        comment,
        verifiedOrder: nextVerified,
        updatedAtMs: now,
      });
      await syncMenuItemRatingAggregate(ctx, dishId, {
        ratingDelta: rating - existingMine.rating,
        countDelta: 0,
        candidateReview: {
          id: existingMine._id,
          verifiedOrder: nextVerified,
          rating,
        },
      });
      return {
        ok: true as const,
        reviewId: existingMine._id,
        updated: true,
        verifiedOrder: nextVerified,
      };
    }

    const reviewId = await ctx.db.insert("dishReviews", {
      dishId,
      authorName: member.name,
      authorAvatarId: member.avatarId,
      authorAvatarStyle: member.avatarStyle,
      authorAvatarImageUrl: member.avatarImageUrl,
      authorMemberId: member.memberId,
      rating,
      comment,
      verifiedOrder,
      createdAtMs: now,
    });
    await syncMenuItemRatingAggregate(ctx, dishId, {
      ratingDelta: rating,
      countDelta: 1,
      candidateReview: { id: reviewId, verifiedOrder, rating },
    });

    return {
      ok: true as const,
      reviewId,
      updated: false,
      verifiedOrder,
    };
  },
});

export const deleteOwnReview = mutation({
  args: {
    reviewId: v.id("dishReviews"),
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const member = await resolveMemberBySessionToken(ctx, args.sessionToken);
    if (!member) {
      return { ok: false as const };
    }
    const existing = await ctx.db.get("dishReviews", args.reviewId);
    if (!existing) {
      return { ok: true as const };
    }
    if (existing.authorMemberId !== member.memberId) {
      return { ok: false as const };
    }
    await ctx.db.delete("dishReviews", args.reviewId);
    await syncMenuItemRatingAggregate(ctx, existing.dishId, {
      ratingDelta: -existing.rating,
      countDelta: -1,
      removedReviewId: existing._id,
    });
    return { ok: true as const };
  },
});
