/** Primary button primitive and variant class generator. */
import { forwardRef, type ReactElement } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

import { renderSlot } from "@/components/ui/render-slot"

const rawButtonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-4xl border border-transparent bg-clip-padding text-sm font-normal whitespace-nowrap transition-[translate,scale,background-color,color,border-color,box-shadow] duration-150 ease-[var(--ease-enter)] outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 active:not-disabled:not-aria-[haspopup]:translate-y-[1px] active:not-disabled:not-aria-[haspopup]:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-primary-hover/35 bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(0,0,0,0.14),0_1px_2px_rgba(24,24,27,0.16),0_4px_10px_-4px_rgba(24,24,27,0.22)] hover:bg-primary-hover hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.26),inset_0_-1px_0_rgba(0,0,0,0.16),0_2px_4px_rgba(24,24,27,0.18),0_6px_14px_-5px_rgba(24,24,27,0.24)] active:not-disabled:shadow-[inset_0_1px_0_rgba(255,255,255,0.1),inset_0_1px_2px_rgba(0,0,0,0.16),0_0_0_rgba(24,24,27,0),0_1px_2px_-1px_rgba(24,24,27,0.12)]",
        outline:
          "border-border bg-background shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_1px_2px_rgba(24,24,27,0.04)] hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:bg-transparent dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_1px_2px_rgba(0,0,0,0.2)] dark:hover:bg-input/30",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-9 gap-1.5 px-3 has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5",
        xs: "h-6 gap-1 px-2.5 text-xs has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1 px-3 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        lg: "h-10 gap-1.5 px-4 has-data-[icon=inline-end]:pe-3 has-data-[icon=inline-start]:ps-3",
        icon: "size-9",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function buttonVariants(props?: Parameters<typeof rawButtonVariants>[0]) {
  return cn(rawButtonVariants(props))
}

type ButtonProps = React.ComponentPropsWithoutRef<"button"> &
  VariantProps<typeof rawButtonVariants> & {
    render?: ReactElement
  }

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "default", size = "default", render, type, ...props },
  ref,
) {
  const classes = cn(rawButtonVariants({ variant, size, className }))

  if (render) {
    return renderSlot(
      "button",
      { ...props, ref, type, "data-slot": "button", className: classes },
      render,
    )
  }

  return (
    <button
      ref={ref}
      type={type ?? "button"}
      data-slot="button"
      className={classes}
      {...props}
    />
  )
})

export { Button, buttonVariants }
export type { ButtonProps }
