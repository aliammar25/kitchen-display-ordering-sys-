/** Wrap-proof filter rail. */
import { cn } from "@/lib/utils";

export interface FilterRailChip<Id extends string = string> {
  readonly id: Id;
  readonly label: string;
  readonly count?: number | undefined;
  readonly dotClassName?: string | undefined;
}

export function FilterRail<Id extends string = string>({
  chips,
  activeId,
  onSelect,
  ariaLabel,
  className,
}: {
  readonly chips: ReadonlyArray<FilterRailChip<Id>>;
  readonly activeId: Id;
  readonly onSelect: (id: Id) => void;
  readonly ariaLabel: string;
  readonly className?: string | undefined;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("relative min-w-0", className)}
    >
      <div className="no-scrollbar -mx-5 overflow-x-auto overscroll-x-contain px-5 pb-1 [mask-image:linear-gradient(to_right,black_calc(100%-1.75rem),transparent)] rtl:[mask-image:linear-gradient(to_left,black_calc(100%-1.75rem),transparent)] sm:mx-0 sm:px-0 sm:[mask-image:none]">
        <div className="flex w-max items-center gap-1.5">
          {chips.map((chip) => {
            const isActive = chip.id === activeId;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  onSelect(chip.id);
                }}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 active:scale-[0.97]",
                  isActive
                    ? "bg-foreground text-background"
                    : "bg-surface-tint text-foreground hover:bg-secondary",
                )}
              >
                {chip.dotClassName ? (
                  <span
                    aria-hidden="true"
                    className={cn("size-1.5 shrink-0 rounded-full", chip.dotClassName)}
                  />
                ) : null}
                <span>{chip.label}</span>
                {typeof chip.count === "number" ? (
                  <span className="min-w-[2ch] text-center tabular-price opacity-70">
                    {chip.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
