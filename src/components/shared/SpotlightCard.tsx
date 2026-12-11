/** Positioned card surface container with subtle spotlight styling. */
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  readonly children: ReactNode;
}

export function SpotlightCard({
  children,
  className,
  ...props
}: SpotlightCardProps) {
  return (
    <div className={cn("spotlight-surface", className)} {...props}>
      {children}
    </div>
  );
}
