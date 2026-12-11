/** Accessible checkbox control primitive. */
"use client"

import { forwardRef, useId, type ChangeEvent } from "react"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react"
import { Tick02Icon } from "@hugeicons/core-free-icons"

import { useControllableState } from "@/components/ui/use-controllable-state"

type CheckboxProps = Omit<React.ComponentPropsWithoutRef<"input">, "type" | "onChange"> & {
  onCheckedChange?: (checked: boolean) => void
}

const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { className, checked, defaultChecked, onCheckedChange, id, disabled, ...props },
  forwardedRef,
) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const [isChecked, setIsChecked] = useControllableState({
    value: checked,
    defaultValue: defaultChecked ?? false,
    onChange: onCheckedChange,
  })

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setIsChecked(event.currentTarget.checked)
  }

  return (
    <span
      data-slot="checkbox"
      data-state={isChecked ? "checked" : "unchecked"}
      data-checked={isChecked ? "" : undefined}
      data-unchecked={isChecked ? undefined : ""}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-[5px] border border-transparent bg-input/90 transition-shadow outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-transparent after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground group-has-[:focus-visible]/field-label:data-checked:border-primary dark:data-checked:bg-primary has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/30 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
        className
      )}
    >
      <input
        {...props}
        ref={(node) => {
          if (typeof forwardedRef === "function") {
            forwardedRef(node)
          } else if (forwardedRef) {
            forwardedRef.current = node
          }
        }}
        id={inputId}
        type="checkbox"
        checked={isChecked}
        disabled={disabled}
        onChange={handleChange}
        className="absolute inset-0 z-10 size-full cursor-pointer appearance-none rounded-[5px] opacity-0 disabled:cursor-not-allowed"
      />
      {isChecked ? (
        <span
          data-slot="checkbox-indicator"
          className="pointer-events-none grid place-content-center text-current transition-none [&>svg]:size-3.5"
        >
          <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} />
        </span>
      ) : null}
    </span>
  )
})

export { Checkbox }
