/** Anchored floating popover primitive. */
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

import {
  computeFloatingPosition,
  resolveAnchor,
  useDismiss,
  useEscape,
  type FloatingAlign,
  type FloatingPosition,
  type FloatingSide,
} from "@/components/ui/floating"
import { renderSlot } from "@/components/ui/render-slot"
import { useControllableState } from "@/components/ui/use-controllable-state"

type PopoverContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  triggerRef: RefObject<HTMLElement | null>
  contentId: string
  titleId: string
  descriptionId: string
  hasTitle: boolean
  setHasTitle: (present: boolean) => void
  hasDescription: boolean
  setHasDescription: (present: boolean) => void
}

const PopoverContext = createContext<PopoverContextValue | null>(null)

function usePopoverContext() {
  const context = useContext(PopoverContext)
  if (!context) {
    throw new Error("Popover parts must be used within a Popover.")
  }
  return context
}

type PopoverProps = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children?: ReactNode
}

function Popover({ open, defaultOpen = false, onOpenChange, children }: PopoverProps) {
  const baseId = useId()
  const triggerRef = useRef<HTMLElement | null>(null)
  const [isOpen, setIsOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })
  const [hasTitle, setHasTitle] = useState(false)
  const [hasDescription, setHasDescription] = useState(false)

  return (
    <PopoverContext.Provider
      value={{
        open: isOpen,
        setOpen: setIsOpen,
        triggerRef,
        contentId: `${baseId}-content`,
        titleId: `${baseId}-title`,
        descriptionId: `${baseId}-description`,
        hasTitle,
        setHasTitle,
        hasDescription,
        setHasDescription,
      }}
    >
      {children}
    </PopoverContext.Provider>
  )
}

type PopoverTriggerProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function PopoverTrigger({ render, type, onClick, ...props }: PopoverTriggerProps) {
  const { open, setOpen, triggerRef, contentId } = usePopoverContext()

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setOpen(!open)
    onClick?.(event)
  }

  return renderSlot(
    "button",
    {
      ...props,
      ref: triggerRef,
      type: type ?? "button",
      onClick: handleClick,
      "aria-haspopup": "dialog",
      "aria-expanded": open,
      "aria-controls": open ? contentId : undefined,
      "data-slot": "popover-trigger",
      "data-popup-open": open ? "" : undefined,
    },
    render,
  )
}

type PopoverContentProps = React.ComponentPropsWithoutRef<"div"> & {
  align?: FloatingAlign
  alignOffset?: number
  anchor?: Element | RefObject<Element | null> | null
  side?: FloatingSide
  sideOffset?: number
  render?: ReactElement
}

function PopoverContent({
  className,
  align = "center",
  alignOffset = 0,
  anchor,
  side = "bottom",
  sideOffset = 4,
  render,
  children,
  ...props
}: PopoverContentProps) {
  const {
    open,
    setOpen,
    triggerRef,
    contentId,
    titleId,
    descriptionId,
    hasTitle,
    hasDescription,
  } = usePopoverContext()
  const contentRef = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<FloatingPosition | null>(null)

  const close = useCallback(() => {
    setOpen(false)
    triggerRef.current?.focus()
  }, [setOpen, triggerRef])

  useDismiss(open, [triggerRef, contentRef], close)
  useEscape(open, close)

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }

    const update = () => {
      const anchorElement =
        resolveAnchor(anchor) ?? triggerRef.current
      if (!anchorElement) {
        return
      }
      setPosition(
        computeFloatingPosition(anchorElement.getBoundingClientRect(), {
          side,
          align,
          sideOffset,
          alignOffset,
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
  }, [open, anchor, side, align, sideOffset, alignOffset, triggerRef])

  useEffect(() => {
    if (!open) {
      return
    }
    const content = contentRef.current
    if (!content) {
      return
    }
    const focusable = content.querySelector<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    ;(focusable ?? content).focus({ preventScroll: true })
  }, [open])

  if (!open) {
    return null
  }

  const style: CSSProperties = {
    ...position?.style,
    ...(position
      ? ({ "--transform-origin": position.transformOrigin } as CSSProperties)
      : null),
  }

  const content = (
    <div
      ref={contentRef}
      id={contentId}
      role="dialog"
      aria-labelledby={hasTitle ? titleId : undefined}
      aria-describedby={hasDescription ? descriptionId : undefined}
      tabIndex={-1}
      data-slot="popover-content"
      data-state="open"
      data-open=""
      data-side={side}
      data-align={align}
      style={style}
      className={cn(
        "isolate z-50 flex w-72 origin-(--transform-origin) flex-col gap-4 overscroll-contain rounded-3xl bg-popover p-4 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/5 outline-hidden duration-150 dark:ring-foreground/10",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )

  return createPortal(
    render ? renderSlot("div", { children: content }, render) : content,
    document.body,
  )
}

function PopoverHeader({ className, ...props }: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="popover-header"
      className={cn("flex flex-col gap-1 text-sm", className)}
      {...props}
    />
  )
}

function PopoverTitle({ className, ...props }: React.ComponentPropsWithoutRef<"h2">) {
  const { titleId, setHasTitle } = usePopoverContext()

  useEffect(() => {
    setHasTitle(true)
    return () => setHasTitle(false)
  }, [setHasTitle])

  return (
    <h2
      id={titleId}
      data-slot="popover-title"
      className={cn("text-base font-normal", className)}
      {...props}
    />
  )
}

function PopoverDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"p">) {
  const { descriptionId, setHasDescription } = usePopoverContext()

  useEffect(() => {
    setHasDescription(true)
    return () => setHasDescription(false)
  }, [setHasDescription])

  return (
    <p
      id={descriptionId}
      data-slot="popover-description"
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
}
