/** Category-aligned menu loading placeholder matching live section geometry. */
import { Skeleton } from "@/components/ui/skeleton";

export function MenuLoadingSkeleton({ isAr }: { readonly isAr: boolean }) {
  return (
    <section
      aria-busy="true"
      aria-label={isAr ? "جاري تحميل المنيو" : "Loading menu"}
      className="flex flex-col gap-5"
    >
      <div className="flex items-baseline justify-between gap-4">
        <Skeleton className="h-8 w-44 rounded-xl" />
        <Skeleton className="h-4 w-16 rounded-full" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, idx) => (
          <div
            key={`menu-skeleton-${idx}`}
            className="flex min-h-[124px] flex-row gap-3 rounded-[22px] bg-card p-2.5 shadow-card sm:min-h-[340px] sm:flex-col sm:gap-4 sm:rounded-[28px] sm:p-3"
          >
            <Skeleton className="size-[104px] shrink-0 rounded-[14px] sm:aspect-[4/3] sm:size-auto sm:w-full sm:rounded-[16px]" />
            <div className="flex flex-1 flex-col gap-2 py-1 sm:px-2">
              <Skeleton className="h-5 w-3/4 rounded-md" />
              <Skeleton className="h-3.5 w-full rounded-md" />
              <Skeleton className="mt-auto h-8 w-1/2 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
