/** Thermal paper receipt container and Egyptian VAT-inclusive check summary rows. */
import type { ReactNode } from "react";
import type { CheckBreakdownPiasters } from "@/domain/contracts";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

interface CairoCheckSummaryRowsProps {
  readonly breakdown: CheckBreakdownPiasters;
  readonly locale: "en" | "ar";
  readonly totalLabel?: string;
  readonly hideTotalRow?: boolean;
  readonly className?: string;
}

export function CairoCheckSummaryRows({
  breakdown,
  locale,
  totalLabel,
  hideTotalRow = false,
  className,
}: CairoCheckSummaryRowsProps) {
  const isAr = locale === "ar";
  const resolvedTotalLabel =
    totalLabel ?? (isAr ? "إجمالي الفاتورة" : "Check Total");
  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 border-t border-dashed border-border py-3 text-xs",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 text-muted-foreground">
        <span>{isAr ? "قيمة الأطباق" : "Subtotal"}</span>
        <bdi dir="ltr" className="shrink-0 font-normal tabular-price">
          {formatEgp(breakdown.subtotalPiasters, locale)}
        </bdi>
      </div>
      {breakdown.servicePiasters > 0 ? (
        <div className="flex items-center justify-between gap-3 text-muted-foreground">
          <span>{isAr ? "الخدمة" : "Service"}</span>
          <bdi dir="ltr" className="shrink-0 font-normal tabular-price">
            {formatEgp(breakdown.servicePiasters, locale)}
          </bdi>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-3 text-muted-foreground">
        <span>
          {isAr ? "ضريبة القيمة المضافة (14% شاملة)" : "VAT (14% incl.)"}
        </span>
        <bdi dir="ltr" className="shrink-0 font-normal tabular-price">
          {formatEgp(breakdown.vatPiasters, locale)}
        </bdi>
      </div>
      {breakdown.tipPiasters > 0 ? (
        <div className="flex items-center justify-between gap-3 text-primary-ink">
          <span>
            {breakdown.tipPercent > 0
              ? isAr
                ? `إكرامية الفريق (${breakdown.tipPercent}%)`
                : `Team Tip (${breakdown.tipPercent}%)`
              : isAr
                ? "إكرامية الفريق"
                : "Team Tip"}
          </span>
          <bdi
            dir="ltr"
            className="shrink-0 font-bold tabular-price"
          >
            +{formatEgp(breakdown.tipPiasters, locale)}
          </bdi>
        </div>
      ) : null}
      {hideTotalRow ? null : (
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-dashed border-border pt-2.5 text-sm">
          <span className="font-bold text-foreground">
            {resolvedTotalLabel}
          </span>
          <bdi
            dir="ltr"
            className="shrink-0 text-lg font-bold text-foreground tabular-price"
          >
            {formatEgp(breakdown.totalPiasters, locale)}
          </bdi>
        </div>
      )}
    </div>
  );
}

interface PaperReceiptCardProps {
  readonly children: ReactNode;
  readonly className?: string;
}

const RECEIPT_TEETH_COUNT = 28;
const RECEIPT_TOOTH_WIDTH = 14;
const RECEIPT_TOTAL_WIDTH = RECEIPT_TEETH_COUNT * RECEIPT_TOOTH_WIDTH;
const RECEIPT_POLYGON_POINTS = (() => {
  const pts: Array<string> = [`0,0`, `${RECEIPT_TOTAL_WIDTH},0`];
  for (let i = RECEIPT_TEETH_COUNT; i >= 0; i -= 1) {
    const xRight = i * RECEIPT_TOOTH_WIDTH;
    if (i < RECEIPT_TEETH_COUNT) {
      pts.push(`${xRight + RECEIPT_TOOTH_WIDTH / 2},10`);
    }
    pts.push(`${xRight},0`);
  }
  return pts.join(" ");
})();

export function PaperReceiptCard({
  children,
  className,
}: PaperReceiptCardProps) {
  return (
    <div
      className={cn(
        "relative drop-shadow-[0_10px_26px_rgba(0,0,0,0.07)] dark:drop-shadow-[0_14px_30px_rgba(0,0,0,0.42)]",
        className,
      )}
    >
      <div className="rounded-t-3xl bg-card px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
        {children}
      </div>
      <div
        className="relative -mt-px h-[11px] w-full overflow-hidden"
        aria-hidden="true"
      >
        <svg
          viewBox={`0 0 ${RECEIPT_TOTAL_WIDTH} 11`}
          preserveAspectRatio="none"
          className="block h-full w-full"
        >
          <polygon points={RECEIPT_POLYGON_POINTS} className="fill-card" />
        </svg>
      </div>
    </div>
  );
}
