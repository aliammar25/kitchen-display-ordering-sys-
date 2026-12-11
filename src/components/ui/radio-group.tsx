/** Accessible radio selection group primitive. */
import {
  createContext,
  useContext,
  useId,
  type ChangeEvent,
  type ReactNode,
} from "react"
import { cn } from "@/lib/utils"

import { useControllableState } from "@/components/ui/use-controllable-state"

type RadioGroupContextValue = {
  name: string
  value: string | undefined
  onValueChange: (value: string) => void
  disabled: boolean
  invalid: boolean
}

const RadioGroupContext = createContext<RadioGroupContextValue | null>(null)

type RadioGroupProps = Omit<React.ComponentPropsWithoutRef<"div">, "onChange"> & {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  name?: string
  required?: boolean
  children?: ReactNode
}

function RadioGroup({
  className,
  value,
  defaultValue = "",
  onValueChange,
  disabled = false,
  name,
  required = false,
  children,
  "aria-invalid": ariaInvalid,
  ...props
}: RadioGroupProps) {
  const generatedName = useId()
  const [currentValue, setCurrentValue] = useControllableState({
    value,
    defaultValue,
    onChange: onValueChange,
  })

  return (
    <RadioGroupContext.Provider
      value={{
        name: name ?? generatedName,
        value: currentValue,
        onValueChange: setCurrentValue,
        disabled,
        invalid: ariaInvalid === true || ariaInvalid === "true",
      }}
    >
      <div
        role="radiogroup"
        data-slot="radio-group"
        aria-invalid={ariaInvalid}
        aria-required={required || undefined}
        className={cn("grid w-full gap-3", className)}
        {...props}
      >
        {children}
      </div>
    </RadioGroupContext.Provider>
  )
}

type RadioGroupItemProps = Omit<React.ComponentPropsWithoutRef<"input">, "type" | "onChange"> & {
  value: string
}

function RadioGroupItem({
  className,
  value,
  id,
  disabled,
  children: _children,
  ...props
}: RadioGroupItemProps) {
  const group = useContext(RadioGroupContext)
  if (!group) {
    throw new Error("RadioGroupItem must be used within a RadioGroup.")
  }

  const isChecked = group.value === value
  const isDisabled = Boolean(disabled || group.disabled)

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.currentTarget.checked) {
      group.onValueChange(value)
    }
  }

  return (
    <span
      data-slot="radio-group-item"
      data-state={isChecked ? "checked" : "unchecked"}
      data-checked={isChecked ? "" : undefined}
      data-unchecked={isChecked ? undefined : ""}
      data-disabled={isDisabled ? "" : undefined}
      className={cn(
        "group/radio-group-item peer relative flex aspect-square size-4 shrink-0 rounded-full border border-transparent bg-input/90 outline-none group-has-[:focus-visible]/field-label:border-transparent group-has-[:focus-visible]/field-label:ring-0 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:bg-primary data-checked:text-primary-foreground dark:data-checked:bg-primary has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/30 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
        className
      )}
    >
      <input
        {...props}
        id={id}
        type="radio"
        name={group.name}
        value={value}
        checked={isChecked}
        disabled={isDisabled}
        aria-invalid={group.invalid || undefined}
        onChange={handleChange}
        className="absolute inset-0 z-10 size-full cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-not-allowed"
      />
      {isChecked ? (
        <span
          data-slot="radio-group-indicator"
          className="pointer-events-none flex size-4 items-center justify-center"
        >
          <span className="absolute top-1/2 start-1/2 size-2 -translate-x-1/2 rtl:translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-foreground dark:size-2.5" />
        </span>
      ) : null}
    </span>
  )
}

export { RadioGroup, RadioGroupItem }
