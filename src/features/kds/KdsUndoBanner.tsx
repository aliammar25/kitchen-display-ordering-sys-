/** Non-blocking bottom undo bar for a ticket bump on the kitchen pass. */
import type { KdsUndoBanner } from "@/features/kds/useKdsActions";

interface KdsUndoBannerProps {
  readonly banner: KdsUndoBanner | null;
  readonly isAr: boolean;
  readonly isUndoPending: boolean;
  readonly isUndoBlocked: boolean;
  readonly onUndo: () => void;
}

export function KdsUndoBannerView({
  banner,
  isAr,
  isUndoPending,
  isUndoBlocked,
  onUndo,
}: KdsUndoBannerProps) {
  if (!banner) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-40 flex justify-center">
      <div className="pointer-events-auto inline-flex items-center gap-3 rounded-full bg-zinc-900/95 px-4 py-2 text-xs font-bold text-white shadow-2xl backdrop-blur-md">
        <span>
          {isAr
            ? `تم تقديم #${banner.orderId} (${banner.tableTag})`
            : `Bumped #${banner.orderId} (${banner.tableTag})`}
        </span>
        <button
          type="button"
          disabled={isUndoBlocked}
          onClick={onUndo}
          className="rounded-full bg-primary px-3.5 py-1 text-xs font-bold text-white transition-colors hover:bg-primary-hover disabled:cursor-wait disabled:opacity-60"
        >
          {isUndoPending
            ? isAr
              ? "جارٍ التراجع…"
              : "Undoing…"
            : isUndoBlocked
              ? isAr
                ? "لحظة…"
                : "Please wait…"
              : isAr
                ? "تراجع (Z)"
                : "Undo (Z)"}
        </button>
      </div>
    </div>
  );
}
