/** Pressable toggle button primitive. */
import { forwardRef, type ReactElement } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

import { renderSlot } from "@/components/ui/render-slot"
import { useControllableState } from "@/components/ui/use-controllable-state"

const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-1.5 rounded-full text-sm font-normal whitespace-nowrap transition-[background-color,color,border-color,scale] duration-150 ease-[var(--ease-out)] outline-none hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90 aria-pressed:hover:text-background dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border border-border bg-card hover:bg-muted",
      },
      size: {
        default:
          "h-9 min-w-9 px-3 has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5",
        sm: "h-8 min-w-8 px-3 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        lg: "h-10 min-w-10 px-4 has-data-[icon=inline-end]:pe-3 has-data-[icon=inline-start]:ps-3",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

type ToggleProps = Omit<React.ComponentPropsWithoutRef<"button">, "onChange"> &
  VariantProps<typeof toggleVariants> & {
    pressed?: boolean
    defaultPressed?: boolean
    onPressedChange?: (pressed: boolean) => void
    render?: ReactElement
  }

const Toggle = forwardRef<HTMLButtonElement, ToggleProps>(function Toggle(
  {
    className,
    variant = "default",
    size = "default",
    pressed,
    defaultPressed = false,
    onPressedChange,
    render,
    type,
    onClick,
    ...props
  },
  ref,
) {
  const [isPressed, setIsPressed] = useControllableState({
    value: pressed,
    defaultValue: defaultPressed,
    onChange: onPressedChange,
  })

  const classes = cn(toggleVariants({ variant, size, className }))
  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setIsPressed(!isPressed)
    onClick?.(event)
  }

  if (render) {
    return renderSlot(
      "button",
      {
        ...props,
        ref,
        type,
        onClick: handleClick,
        "aria-pressed": isPressed,
        "data-pressed": isPressed ? "" : undefined,
        "data-slot": "toggle",
        "data-state": isPressed ? "pressed" : "unpressed",
        className: classes,
      },
      render,
    )
  }

  return (
    <button
      ref={ref}
      type={type ?? "button"}
      aria-pressed={isPressed}
      data-pressed={isPressed ? "" : undefined}
      data-slot="toggle"
      data-state={isPressed ? "pressed" : "unpressed"}
      className={classes}
      onClick={handleClick}
      {...props}
    />
  )
})

export { Toggle, toggleVariants }
