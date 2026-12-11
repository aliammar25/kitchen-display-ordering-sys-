/** Dish rating breakdown, verified-purchase review list, and review submission form. */
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useKraveStore } from "@/app/store/store-context";
import {
  AppIcon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Login01Icon,
  StarIcon,
} from "@/components/icons";
import { AvatarDot } from "@/components/shared/AvatarDot";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { hasMeaningfulText, stripControlChars } from "@/domain/input-validation";
import { useDishReviewsForDish } from "@/features/reviews/use-dish-reviews";
import { cn } from "@/lib/utils";

interface DishReviewsPanelProps {
  readonly dishId: string;
  readonly dishSlug: string;
  readonly dishName: string;
  readonly isAr: boolean;
  readonly standalone?: boolean;
}

function formatReviewCount(count: number, isAr: boolean): string {
  const formatted = new Intl.NumberFormat("en-EG").format(count);
  if (!isAr) {
    return count === 1 ? "1 review" : `${formatted} reviews`;
  }
  if (count === 0) { return "بدون تقييمات"; }
  if (count === 1) { return "تقييم واحد"; }
  if (count === 2) { return "تقييمان"; }
  return count <= 10 ? `${formatted} تقييمات` : `${formatted} تقييم`;
}

function formatReviewDate(timestampMs: number, isAr: boolean): string {
  try {
    return new Intl.DateTimeFormat(isAr ? "ar-EG-u-nu-latn" : "en-US", {
      month: "short",
      day: "numeric",
    }).format(new Date(timestampMs));
  } catch {
    return "";
  }
}

export function DishReviewsPanel(props: DishReviewsPanelProps) {
  const { backendMode } = useKraveStore();
  if (backendMode === "local") {
    return (
      <div className="rounded-[24px] bg-surface-tint/75 p-6 text-center text-xs leading-relaxed text-muted-foreground">
        {props.isAr
          ? "تقييمات وآراء الضيوف متاحة عند الاتصال بالسحابة فقط."
          : "Guest reviews are available when connected to the live cloud backend."}
      </div>
    );
  }
  return <ConvexDishReviewsPanel {...props} />;
}

function ConvexDishReviewsPanel({
  dishId,
  dishSlug,
  dishName,
  isAr,
  standalone = false,
}: DishReviewsPanelProps) {
  const { account, authSessionToken } = useKraveStore();
  const {
    loading,
    averageRating,
    totalCount,
    canReview,
    reviews,
    submitReview,
    deleteOwnReview,
  } = useDishReviewsForDish(dishId);

  const isSignedIn = Boolean(account && authSessionToken);
  const myExisting = reviews.find((r) => r.isMine);
  const [formOpen, setFormOpen] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(standalone ? 20 : 4);

  const openEditor = () => {
    setRating(myExisting?.rating ?? 5);
    setComment(myExisting?.comment ?? "");
    setErrorText(null);
    setFormOpen(true);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setErrorText(null);

    if (!account || !authSessionToken) {
      setErrorText(
        isAr
          ? "سجّل دخولك بحسابك أولاً لإضافة تقييم."
          : "Sign in with your account to leave a review.",
      );
      return;
    }

    const cleanedComment = stripControlChars(comment).trim();
    if (!hasMeaningfulText(cleanedComment, 4)) {
      setErrorText(
        isAr
          ? "اكتب كلمتين على الأقل عن تجربتك مع الطبق."
          : "Share a quick note about how the dish tasted.",
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await submitReview({
        dishId,
        rating,
        comment: cleanedComment,
        sessionToken: authSessionToken,
      });

      if (!res.ok) {
        setErrorText(isAr ? res.errorAr : res.errorEn);
        return;
      }

      setFormOpen(false);
      setComment("");
      toast.add({
        type: "success",
        title: res.updated
          ? isAr
            ? "تم تحديث تقييمك"
            : "Review updated"
          : isAr
            ? "شكراً على تقييمك!"
            : "Thanks for your review!",
        description: res.verifiedOrder
          ? isAr
            ? `تم نشر تقييمك الموثّق على ${dishName}.`
            : `Your verified-order review is now live on ${dishName}.`
          : isAr
            ? `تقييمك ظاهر الآن على ${dishName}.`
            : `Your review is now live on ${dishName}.`,
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleDelete = async (reviewId: string) => {
    if (!authSessionToken) {
      return;
    }
    await deleteOwnReview({
      reviewId,
      sessionToken: authSessionToken,
    });
    toast.add({
      type: "info",
      title: isAr ? "تم حذف تقييمك" : "Review removed",
    });
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        standalone ? "pt-3" : "pt-5",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-bold tracking-tight text-foreground">
            {isAr ? "تقييمات الضيوف" : "Guest Reviews"}
          </span>
          {totalCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-primary-ink tabular-price dark:text-primary">
              <AppIcon
                icon={StarIcon}
                size={12}
                className="fill-primary text-primary-ink"
              />
              <span>{averageRating.toFixed(1)}</span>
              <span className="font-normal text-muted-foreground">
                ({formatReviewCount(totalCount, isAr)})
              </span>
            </span>
          ) : null}
        </div>

        {isSignedIn ? (
          canReview ? (
            !formOpen ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={openEditor}
                className="rounded-full text-xs font-bold text-primary-ink hover:bg-primary/10"
              >
                {myExisting
                  ? isAr
                    ? "عدّل تقييمك"
                    : "Edit review"
                  : isAr
                    ? "أضف تقييمك"
                    : "Write a review"}
              </Button>
            ) : null
          ) : !loading ? (
            <span className="text-xs font-normal text-muted-foreground">
              {isAr ? "اطلب الطبق للتقييم" : "Order dish to review"}
            </span>
          ) : null
        ) : (
          <Link
            to="/account"
            search={{ redirect: `/menu?review=${dishSlug}` }}
            className={cn(
              buttonVariants({ variant: "secondary", size: "xs" }),
              "rounded-full text-xs font-bold",
            )}
          >
            <AppIcon icon={Login01Icon} size={12} />
            <span>{isAr ? "سجّل دخولك للتقييم" : "Sign in to review"}</span>
          </Link>
        )}
      </div>

      {isSignedIn && canReview && formOpen && account ? (
        <form
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="flex flex-col gap-3 rounded-[24px] bg-surface-tint p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <AvatarDot
                avatarId={account.avatarId}
                name={account.name}
                firstName={account.firstName}
                lastName={account.lastName}
                mode={account.avatarStyle ?? "face"}
                imageUrl={account.avatarImageUrl}
                size="xs"
                ringless
              />
              <span
                title={account.name}
                className="max-w-[140px] truncate text-xs font-bold text-foreground"
              >
                {account.name}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label={isAr ? "عدد النجوم" : "Star rating"}
              className="flex shrink-0 items-center gap-0.5"
            >
              {[1, 2, 3, 4, 5].map((value) => {
                const filled = value <= rating;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={rating === value}
                    aria-label={
                      isAr ? `${value} من 5 نجوم` : `${value} out of 5 stars`
                    }
                    onClick={() => setRating(value)}
                    className="rounded-full p-1 transition-colors duration-150 hover:bg-secondary"
                  >
                    <AppIcon
                      icon={StarIcon}
                      size={18}
                      className={cn(
                        filled
                          ? "fill-primary text-primary-ink"
                          : "text-muted-foreground/45",
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <Textarea
            value={comment}
            maxLength={280}
            rows={2}
            onChange={(event) => {
              setComment(event.target.value);
              setErrorText(null);
            }}
            placeholder={
              isAr
                ? "احكيلنا عجبك إيه في الطبق..."
                : "What stood out about this dish?"
            }
            className="min-h-[68px] resize-none rounded-2xl border-transparent bg-card text-xs shadow-none focus-visible:border-primary/40"
          />

          {errorText ? (
            <p role="alert" className="text-xs font-normal text-destructive">
              {errorText}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setFormOpen(false)}
              className="rounded-full"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button
              type="submit"
              size="xs"
              disabled={submitting}
              className="rounded-full px-3.5 font-bold"
            >
              {submitting
                ? isAr
                  ? "جاري النشر..."
                  : "Posting..."
                : myExisting
                  ? isAr
                    ? "تحديث التقييم"
                    : "Save Changes"
                  : isAr
                    ? "نشر التقييم"
                    : "Post Review"}
            </Button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <div
          aria-busy="true"
          aria-label={isAr ? "جاري تحميل التقييمات" : "Loading reviews"}
          className="flex flex-col gap-2"
        >
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="flex flex-col gap-2 rounded-[24px] bg-surface-tint/75 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Skeleton className="size-7 rounded-full" />
                  <div className="flex flex-col gap-1">
                    <Skeleton className="h-3 w-24 rounded" />
                    <Skeleton className="h-2.5 w-14 rounded" />
                  </div>
                </div>
                <Skeleton className="h-3 w-16 rounded" />
              </div>
              <Skeleton className="h-3.5 w-full rounded" />
              <Skeleton className="h-3.5 w-3/4 rounded" />
            </div>
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <p className="rounded-[24px] bg-surface-tint/70 px-4 py-3 text-xs text-muted-foreground">
          {isAr
            ? "مفيش تقييمات للطبق ده لسه, اطلب الطبق من حسابك عشان تكون أول واحد يشارك رأيه."
            : "No reviews yet for this dish, order it while signed in to be the first to rate it."}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {reviews.slice(0, visibleLimit).map((review) => {
            const displayAuthor =
              isAr && review.authorNameAr
                ? review.authorNameAr
                : review.authorName;
            const displayComment =
              isAr && review.commentAr ? review.commentAr : review.comment;
            return (
              <div
                key={review.id}
                className="flex flex-col gap-1.5 rounded-[24px] bg-surface-tint/75 p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <AvatarDot
                      avatarId={review.authorAvatarId}
                      name={displayAuthor}
                      mode={review.authorAvatarStyle ?? "face"}
                      imageUrl={review.authorAvatarImageUrl}
                      size="xs"
                      ringless
                    />
                    <div className="flex min-w-0 flex-col">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          title={displayAuthor}
                          className="max-w-[140px] truncate font-bold text-foreground"
                        >
                          {displayAuthor}
                        </span>
                        {review.verifiedOrder ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-status-ready">
                            <AppIcon icon={CheckmarkCircle02Icon} size={12} />
                            <span>{isAr ? "طلب موثّق" : "Verified"}</span>
                          </span>
                        ) : null}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatReviewDate(review.createdAtMs, isAr)}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      aria-label={`${review.rating} / 5`}
                      className="inline-flex items-center gap-0.5 text-primary-ink"
                    >
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <AppIcon
                          key={idx}
                          icon={StarIcon}
                          size={11}
                          className={
                            idx < review.rating
                              ? "fill-primary text-primary-ink"
                              : "text-muted-foreground/30"
                          }
                        />
                      ))}
                    </span>
                    {review.isMine ? (
                      <button
                        type="button"
                        aria-label={isAr ? "حذف تقييمك" : "Delete your review"}
                        onClick={() => {
                          void handleDelete(review.id);
                        }}
                        className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <AppIcon icon={Delete02Icon} size={12} />
                      </button>
                    ) : null}
                  </div>
                </div>
                <p
                  dir="auto"
                  className="[overflow-wrap:anywhere] leading-relaxed text-foreground/90"
                >
                  {isAr ? `«${displayComment}»` : `“${displayComment}”`}
                </p>
              </div>
            );
          })}
          {reviews.length > visibleLimit ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setVisibleLimit((prev) => prev + 20)}
              className="mt-1 w-full rounded-full text-xs font-bold"
            >
              {isAr
                ? `عرض المزيد (${reviews.length - visibleLimit} تقييم متبقي)`
                : `Show more (${reviews.length - visibleLimit} remaining)`}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
