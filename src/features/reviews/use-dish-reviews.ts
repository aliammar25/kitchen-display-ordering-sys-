/** Hook fetching live dish reviews and eligibility state through the backend adapter. */
import { useKraveStore } from "@/app/store/store-context";
import { useDishReviewsBackend, type DishReviewDoc } from "@/data/api";

export function useDishReviewsForDish(dishId: string) {
  const { authSessionToken } = useKraveStore();
  const { data, submitReview, deleteOwnReview } = useDishReviewsBackend(
    dishId,
    authSessionToken ?? undefined,
  );

  return {
    loading: data === undefined,
    averageRating: data?.averageRating ?? 0,
    totalCount: data?.totalCount ?? 0,
    canReview: data?.canReview ?? false,
    reviews: (data?.reviews ?? []) as ReadonlyArray<DishReviewDoc>,
    submitReview,
    deleteOwnReview,
  };
}
