/** Accessible dropdown select primitive. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  UnfoldMoreIcon,
  Tick02Icon,
  ArrowUp01Icon,
  ArrowDown01Icon,
} from "@hugeicons/core-free-icons"

import {
  computeFloatingPosition,
  useDismiss,
  useEscape,
  type FloatingAlign,
  type FloatingPosition,
  type FloatingSide,
} from "@/components/ui/floating"
import { useControllableState } from "@/components/ui/use-controllable-state"

type SelectContextValue = {
  value: string
  setValue: (value: string) => void
  open: boolean
  setOpen: (open: boolean) => void
  disabled: boolean
  triggerRef: RefObject<HTMLButtonElement | null>
  listRef: RefObject<HTMLDivElement | null>
  contentId: string
  closeAndFocus: () => void
  typeaheadRef: { current: SelectTypeaheadState }
}

type SelectTypeaheadState = {
  buffer: string
  timer: ReturnType<typeof setTimeout> | null
}

const TYPEAHEAD_RESET_MS = 500

function getSelectItemLabel(item: Element) {
  const text = item.querySelector('[data-slot="select-item-text"]')
  return (text?.textContent ?? item.textContent ?? "").trim()
}

function selectTypeaheadMatch(
  items: HTMLElement[],
  query: string,
  startIndex: number,
) {
  if (items.length === 0 || query === "") {
    return -1
  }
  const normalizedStart =
    ((startIndex % items.length) + items.length) % items.length
  const lowerQuery = query.toLowerCase()
  for (let offset = 0; offset < items.length; offset += 1) {
    const index = (normalizedStart + offset) % items.length
    const item = items[index]
    if (!item) {
      continue
    }
    const label = getSelectItemLabel(item)
    if (label.toLowerCase().startsWith(lowerQuery)) {
      return index
    }
  }
  return -1
}

function pushSelectTypeahead(state: SelectTypeaheadState, key: string) {
  if (state.timer !== null) {
    clearTimeout(state.timer)
  }
  state.buffer += key
  state.timer = setTimeout(() => {
    state.buffer = ""
    state.timer = null
  }, TYPEAHEAD_RESET_MS)
  return state.buffer
}

function getSelectItems(list: HTMLElement | null) {
  if (!list) {
    return []
  }
  return Array.from(
    list.querySelectorAll<HTMLElement>(
      '[data-slot="select-item"]:not([aria-disabled="true"])',
    ),
  )
}

const SelectContext = createContext<SelectContextValue | null>(null)

function useSelectContext() {
  const context = useContext(SelectContext)
  if (!context) {
    throw new Error("Select parts must be used within a Select.")
  }
  return context
}

type SelectProps = {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  disabled?: boolean
  name?: string
  required?: boolean
  children?: ReactNode
}

function Select({
  value,
  defaultValue = "",
  onValueChange,
  open,
  defaultOpen = false,
  onOpenChange,
  disabled = false,
  name,
  required,
  children,
}: SelectProps) {
  const baseId = useId()
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const typeaheadRef = useRef<SelectTypeaheadState>({
    buffer: "",
    timer: null,
  })
  const [currentValue, setCurrentValue] = useControllableState({
    value,
    defaultValue,
    onChange: onValueChange,
  })
  const [isOpen, setIsOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })

  const closeAndFocus = useCallback(() => {
    setIsOpen(false)
    triggerRef.current?.focus()
  }, [setIsOpen])

  return (
    <SelectContext.Provider
      value={{
        value: currentValue,
        setValue: setCurrentValue,
        open: isOpen,
        setOpen: setIsOpen,
        disabled,
        triggerRef,
        listRef,
        contentId: `${baseId}-content`,
        closeAndFocus,
        typeaheadRef,
      }}
    >
      {name ? (
        <input type="hidden" name={name} value={currentValue} required={required} />
      ) : null}
      {children}
    </SelectContext.Provider>
  )
}

type SelectTriggerProps = Omit<React.ComponentPropsWithoutRef<"button">, "value"> & {
  size?: "sm" | "default"
}

function SelectTrigger({
  className,
  size = "default",
  children,
  onClick,
  onKeyDown,
  ...props
}: SelectTriggerProps) {
  const { value, open, setOpen, disabled, triggerRef, contentId, typeaheadRef } =
    useSelectContext()
  const hasValue = value !== ""

  const focusFirstItem = () => {
    window.setTimeout(() => {
      const list = document.getElementById(contentId)
      const selected = list?.querySelector<HTMLElement>(
        '[data-slot="select-item"][data-selected]',
      )
      const first =
        selected ??
        list?.querySelector<HTMLElement>(
          '[data-slot="select-item"]:not([aria-disabled="true"])',
        )
      first?.focus()
    }, 0)
  }

  const focusTypeaheadMatch = (query: string) => {
    const items = getSelectItems(document.getElementById(contentId))
    if (items.length === 0) {
      return
    }
    const activeIndex = items.indexOf(document.activeElement as HTMLElement)
    const match = selectTypeaheadMatch(items, query, activeIndex + 1)
    if (match >= 0) {
      items[match]?.focus()
    }
  }

  return (
    <button
      {...props}
      ref={triggerRef}
      type="button"
      id={props.id}
      disabled={disabled}
      data-slot="select-trigger"
      data-size={size}
      data-state={open ? "open" : "closed"}
      data-popup-open={open ? "" : undefined}
      data-placeholder={hasValue ? undefined : ""}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? contentId : undefined}
      className={cn(
        "flex w-fit items-center justify-between gap-1.5 rounded-3xl border border-transparent bg-input/50 px-3 py-2 text-sm whitespace-nowrap transition-[color,box-shadow,background-color] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      onClick={(event) => {
        onClick?.(event)
        if (disabled) {
          return
        }
        if (open) {
          setOpen(false)
        } else {
          setOpen(true)
          focusFirstItem()
        }
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.defaultPrevented || disabled) {
          return
        }
        if (
          event.key.length === 1 &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey
        ) {
          event.preventDefault()
          const buffer = pushSelectTypeahead(typeaheadRef.current, event.key)
          if (!open) {
            setOpen(true)
          }
          window.setTimeout(() => focusTypeaheadMatch(buffer), 0)
          return
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault()
          if (!open) {
            setOpen(true)
          }
          focusFirstItem()
        }
        if (event.key === "Escape" && open) {
          event.preventDefault()
          setOpen(false)
        }
      }}
    >
      {children}
      <HugeiconsIcon
        icon={UnfoldMoreIcon}
        strokeWidth={2}
        className="pointer-events-none size-4 text-muted-foreground"
      />
    </button>
  )
}

function SelectValue({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"span">) {
  return (
    <span
      data-slot="select-value"
      className={cn("flex flex-1 text-start", className)}
      {...props}
    />
  )
}

type SelectContentProps = React.ComponentPropsWithoutRef<"div"> & {
  side?: FloatingSide
  sideOffset?: number
  align?: FloatingAlign
  alignOffset?: number
  alignItemWithTrigger?: boolean
  render?: ReactElement
}

function SelectContent({
  className,
  children,
  side = "bottom",
  sideOffset = 6,
  align = "start",
  alignOffset = 0,
  alignItemWithTrigger = false,
  onKeyDown,
  render: _render,
  ...props
}: SelectContentProps) {
  const { open, setOpen, triggerRef, listRef, contentId, closeAndFocus, typeaheadRef } =
    useSelectContext()
  const contentRef = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<FloatingPosition | null>(null)
  const [anchorWidth, setAnchorWidth] = useState<number | undefined>(undefined)

  const dismiss = useCallback(() => {
    setOpen(false)
  }, [setOpen])

  useDismiss(open, [triggerRef, contentRef], dismiss)
  useEscape(open, closeAndFocus)

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }

    const update = () => {
      const trigger = triggerRef.current
      if (!trigger) {
        return
      }
      const rect = trigger.getBoundingClientRect()
      setAnchorWidth(rect.width)
      setPosition(
        computeFloatingPosition(rect, {
          side,
          align,
          sideOffset,
          alignOffset,
          matchWidth: true,
        }),
      )
    }

    update()
    window.addEventListener("resize", update)
    window.addEventListener("scroll", update, true)
    return () => {
      window.removeEventListener("resize", update)
      window.removeEventListener("scroll", update, true)
    }
  }, [open, side, align, sideOffset, alignOffset, triggerRef])

  useEffect(() => {
    if (!open) {
      return
    }
    const list = contentRef.current
    if (!list) {
      return
    }
    const selected = list.querySelector<HTMLElement>(
      '[data-slot="select-item"][data-selected]',
    )
    const first =
      selected ??
      list.querySelector<HTMLElement>(
        '[data-slot="select-item"]:not([aria-disabled="true"])',
      )
    ;(first ?? list).focus({ preventScroll: true })
  }, [open])

  if (!open) {
    return null
  }

  const style: CSSProperties = {
    ...position?.style,
    ...(anchorWidth ? { "--anchor-width": `${anchorWidth}px` } : null),
    ...(position
      ? {
          "--available-height": `${position.maxHeight}px`,
          "--transform-origin": position.transformOrigin,
        }
      : null),
  }

  const focusItems = () => {
    const list = contentRef.current
    if (!list) {
      return []
    }
    return Array.from(
      list.querySelectorAll<HTMLElement>(
        '[data-slot="select-item"]:not([aria-disabled="true"])',
      ),
    )
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) {
      return
    }
    if (event.key === "Tab") {
      setOpen(false)
      return
    }
    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !(event.key === " " && typeaheadRef.current.buffer === "")
    ) {
      event.preventDefault()
      const buffer = pushSelectTypeahead(typeaheadRef.current, event.key)
      const items = focusItems()
      const activeIndex = items.indexOf(document.activeElement as HTMLElement)
      const match = selectTypeaheadMatch(items, buffer, activeIndex + 1)
      if (match >= 0) {
        items[match]?.focus()
      }
      return
    }
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      const active = document.activeElement as HTMLElement | null
      if (active?.dataset.slot === "select-item") {
        event.preventDefault()
        active.click()
      }
      return
    }
    const items = focusItems()
    if (items.length === 0) {
      return
    }
    const activeIndex = items.indexOf(document.activeElement as HTMLElement)
    let nextIndex: number | null = null
    if (event.key === "ArrowDown") {
      nextIndex = activeIndex < 0 ? 0 : (activeIndex + 1) % items.length
    } else if (event.key === "ArrowUp") {
      nextIndex =
        activeIndex < 0
          ? items.length - 1
          : (activeIndex - 1 + items.length) % items.length
    } else if (event.key === "Home") {
      nextIndex = 0
    } else if (event.key === "End") {
      nextIndex = items.length - 1
    }
    if (nextIndex !== null) {
      event.preventDefault()
      items[nextIndex]?.focus()
    }
  }

  const content = (
    <div
      ref={(node) => {
        contentRef.current = node
        listRef.current = node
      }}
      id={contentId}
      role="listbox"
      tabIndex={-1}
      data-slot="select-content"
      data-state="open"
      data-open=""
      data-align-trigger={alignItemWithTrigger}
      style={style}
      className={cn(
        "isolate z-50 max-h-[min(18rem,var(--available-height))] min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover/95 text-popover-foreground shadow-lg ring-1 ring-foreground/5 dark:ring-foreground/10 relative before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:backdrop-blur-2xl before:backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-foreground/10 **:data-[slot$=-item]:data-highlighted:bg-foreground/10 **:data-[slot$=-separator]:bg-foreground/5 **:data-[slot$=-trigger]:focus:bg-foreground/10 **:data-[slot$=-trigger]:aria-expanded:bg-foreground/10! **:data-[variant=destructive]:focus:bg-foreground/10! **:data-[variant=destructive]:text-accent-foreground! **:data-[variant=destructive]:**:text-accent-foreground!",
        className,
      )}
      onKeyDown={handleKeyDown}
      {...props}
    >
      {children}
    </div>
  )

  return createPortal(
    <div
      data-slot="select-positioner"
      className="isolate z-50"
      style={{ position: "fixed", zIndex: 50 }}
    >
      {content}
    </div>,
    document.body,
  )
}

function SelectGroup({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="select-group"
      className={cn("scroll-my-1.5 p-1.5", className)}
      {...props}
    />
  )
}

function SelectLabel({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="select-label"
      className={cn("px-3 py-2.5 text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

type SelectItemProps = Omit<React.ComponentPropsWithoutRef<"div">, "onSelect"> & {
  value: string
  disabled?: boolean
}

function SelectItem({
  className,
  children,
  value,
  disabled = false,
  onClick,
  onFocus,
  onBlur,
  ...props
}: SelectItemProps) {
  const { value: selectedValue, setValue, closeAndFocus } = useSelectContext()
  const [highlighted, setHighlighted] = useState(false)
  const selected = selectedValue === value

  return (
    <div
      role="option"
      tabIndex={-1}
      data-slot="select-item"
      data-value={value}
      data-state={selected ? "selected" : "unselected"}
      data-selected={selected ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      data-highlighted={highlighted ? "" : undefined}
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      className={cn(
        "relative flex w-full cursor-default items-center gap-2.5 rounded-2xl py-2 pe-8 ps-3 text-sm font-normal outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className,
      )}
      onClick={(event) => {
        onClick?.(event)
        if (!disabled) {
          setValue(value)
          closeAndFocus()
        }
      }}
      onFocus={(event) => {
        setHighlighted(true)
        onFocus?.(event)
      }}
      onBlur={(event) => {
        setHighlighted(false)
        onBlur?.(event)
      }}
      onMouseEnter={() => setHighlighted(true)}
      onMouseLeave={() => setHighlighted(false)}
      {...props}
    >
      <span
        data-slot="select-item-text"
        className="flex flex-1 shrink-0 gap-2 whitespace-nowrap"
      >
        {children}
      </span>
      {selected ? (
        <span
          data-slot="select-item-indicator"
          className="pointer-events-none absolute end-2 flex size-4 items-center justify-center"
        >
          <HugeiconsIcon
            icon={Tick02Icon}
            strokeWidth={2}
            className="pointer-events-none"
          />
        </span>
      ) : null}
    </div>
  )
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      role="separator"
      data-slot="select-separator"
      className={cn(
        "pointer-events-none -mx-1.5 my-1.5 h-px bg-border",
        className,
      )}
      {...props}
    />
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"button">) {
  const { listRef } = useSelectContext()

  return (
    <button
      {...props}
      type="button"
      aria-hidden="true"
      tabIndex={-1}
      data-slot="select-scroll-up-button"
      className={cn(
        "sticky top-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      onClick={() => listRef.current?.scrollBy({ top: -120 })}
    >
      <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} />
    </button>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"button">) {
  const { listRef } = useSelectContext()

  return (
    <button
      {...props}
      type="button"
      aria-hidden="true"
      tabIndex={-1}
      data-slot="select-scroll-down-button"
      className={cn(
        "sticky bottom-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      onClick={() => listRef.current?.scrollBy({ top: 120 })}
    >
      <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
    </button>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
