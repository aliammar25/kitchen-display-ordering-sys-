/** Krave logotype. */
import type { AppLocale } from "@/app/locale-context";
import {
  EN_WORDMARK_PATHS,
  EN_WORDMARK_VIEWBOX,
  LOGO_ORANGE,
} from "@/components/brand/wordmark-paths";
import { cn } from "@/lib/utils";

const LOGO_WHITE = "#FFFFFF";

interface KraveWordmarkProps {
  readonly locale: AppLocale;
  readonly tone?: "brand" | "white";
  readonly className?: string;
}

export function KraveWordmark({
  locale,
  tone = "brand",
  className,
}: KraveWordmarkProps) {
  const fill = tone === "white" ? LOGO_WHITE : LOGO_ORANGE;
  const { x, y, w, h } = EN_WORDMARK_VIEWBOX;

  return (
    <svg
      role="img"
      aria-label={locale === "ar" ? "كريف" : "Krave"}
      viewBox={`${x} ${y} ${w} ${h}`}
      className={cn("h-8 w-auto shrink-0 select-none", className)}
    >
      <g fill={fill}>
        {EN_WORDMARK_PATHS.map((glyph) => (
          <path
            key={glyph.tx}
            d={glyph.d}
            transform={glyph.tx === 0 ? undefined : `translate(${glyph.tx} 0)`}
          />
        ))}
      </g>
    </svg>
  );
}
