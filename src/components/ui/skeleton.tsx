/** Animated loading placeholder skeleton primitive. */
import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("krave-shimmer rounded-2xl", className)}
      {...props}
    />
  )
}

export { Skeleton }
