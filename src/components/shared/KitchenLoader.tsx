/** Loading indicator shown while hydrating live order and checkout states. */
import { cn } from "@/lib/utils";

interface KitchenLoaderProps {
  readonly label?: string;
  readonly className?: string;
}

export function KitchenLoader({
  label = "Loading",
  className,
}: KitchenLoaderProps) {
  const barHeights: ReadonlyArray<string> = ["h-1/2", "h-full", "h-3/4", "h-1/2"];

  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        "inline-flex h-4 items-center gap-[3px] text-current",
        className,
      )}
    >
      {barHeights.map((height, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={cn("w-[2.5px] rounded-full bg-current opacity-70", height)}
        />
      ))}
    </span>
  );
}
