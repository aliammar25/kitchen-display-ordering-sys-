/** Krave `K` monogram: the first letter of the wordmark, drawn on its own. */
import { K_GLYPH_PATH, LOGO_ORANGE } from "@/components/brand/wordmark-paths";
import { cn } from "@/lib/utils";

export type KraveMarkVariant = "badge" | "ember" | "mono" | "stamp";

interface KraveMarkProps {
  readonly variant?: KraveMarkVariant;
  readonly className?: string;
}

export function KraveMark({ variant = "badge", className }: KraveMarkProps) {
  const fill =
    variant === "mono" || variant === "stamp" ? "currentColor" : LOGO_ORANGE;

  return (
    <svg
      aria-hidden="true"
      viewBox="-97 4 700 700"
      className={cn("size-8 shrink-0 select-none", className)}
    >
      <path d={K_GLYPH_PATH} fill={fill} />
    </svg>
  );
}
