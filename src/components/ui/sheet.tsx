/** Slide-over side sheet dialog primitive. */
"use client"

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from "react"
import { useAppAppearance } from "@/app/locale-context"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import { closeOnBackdropClick, MODAL_CLASS, useModalElement } from "@/components/ui/modal"
import { renderSlot } from "@/components/ui/render-slot"
import { useControllableState } from "@/components/ui/use-controllable-state"
import { HugeiconsIcon } from "@hugeicons/react"
import { Cancel01Icon } from "@hugeicons/core-free-icons"

type SheetContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  titleId: string
  descriptionId: string
  hasTitle: boolean
  setHasTitle: (present: boolean) => void
  hasDescription: boolean
  setHasDescription: (present: boolean) => void
}

const SheetContext = createContext<SheetContextValue | null>(null)

function useSheetContext() {
  const context = useContext(SheetContext)
  if (!context) {
    throw new Error("Sheet parts must be used within a Sheet.")
  }
  return context
}

type SheetProps = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children?: ReactNode
}

function Sheet({ open, defaultOpen = false, onOpenChange, children }: SheetProps) {
  const baseId = useId()
  const [isOpen, setIsOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })
  const [hasTitle, setHasTitle] = useState(false)
  const [hasDescription, setHasDescription] = useState(false)

  return (
    <SheetContext.Provider
      value={{
        open: isOpen,
        setOpen: setIsOpen,
        titleId: `${baseId}-title`,
        descriptionId: `${baseId}-description`,
        hasTitle,
        setHasTitle,
        hasDescription,
        setHasDescription,
      }}
    >
      {children}
    </SheetContext.Provider>
  )
}

type SheetTriggerProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function SheetTrigger({ render, type, onClick, ...props }: SheetTriggerProps) {
  const { open, setOpen } = useSheetContext()

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setOpen(!open)
    onClick?.(event)
  }

  return renderSlot(
    "button",
    {
      ...props,
      type: type ?? "button",
      onClick: handleClick,
      "data-slot": "sheet-trigger",
      "data-popup-open": open ? "" : undefined,
    },
    render,
  )
}

type SheetCloseProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function SheetClose({ render, type, onClick, ...props }: SheetCloseProps) {
  const { setOpen } = useSheetContext()

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event)
    setOpen(false)
  }

  return renderSlot(
    "button",
    {
      ...props,
      type: type ?? "button",
      onClick: handleClick,
      "data-slot": "sheet-close",
    },
    render,
  )
}

function SheetPortal({ children }: { children?: ReactNode }) {
  return <>{children}</>
}

function SheetOverlay({
  className,
  onClick,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  const context = useContext(SheetContext)

  return (
    <div
      data-slot="sheet-overlay"
      data-state={context?.open ? "open" : "closed"}
      data-open={context?.open ? "" : undefined}
      data-closed={context?.open ? undefined : ""}
      className={cn(
        "fixed inset-0 z-50 overscroll-contain bg-black/30 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-sm",
        className
      )}
      onClick={(event) => {
        onClick?.(event)
        if (context) {
          closeOnBackdropClick(context.setOpen)(event)
        }
      }}
      {...props}
    />
  )
}

type SheetContentProps = React.ComponentPropsWithoutRef<"div"> & {
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  onClick,
  ...props
}: SheetContentProps) {
  const { open, setOpen, titleId, descriptionId, hasTitle, hasDescription } =
    useSheetContext()
  const isAr = useAppAppearance().locale === "ar"
  const dialogRef = useModalElement(open, () => setOpen(false))

  return (
    <SheetPortal>
      <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby={hasTitle ? titleId : undefined}
        aria-describedby={hasDescription ? descriptionId : undefined}
        className={MODAL_CLASS}
        onCancel={(event) => {
          event.preventDefault()
          setOpen(false)
        }}
        onClick={closeOnBackdropClick(setOpen)}
      >
        <SheetOverlay />
        <div
          data-slot="sheet-content"
          data-side={side}
          data-state={open ? "open" : "closed"}
          data-open={open ? "" : undefined}
          data-closed={open ? undefined : ""}
          className={cn(
            "fixed z-50 flex flex-col bg-popover bg-clip-padding text-sm text-popover-foreground shadow-xl data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-e data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-s data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
            className
          )}
          onClick={onClick}
          {...props}
        >
          {children}
          {showCloseButton && (
            <SheetClose
              data-slot="sheet-close"
              render={
                <Button
                  variant="ghost"
                  className="absolute top-4 end-4 bg-secondary"
                  size="icon-sm"
                />
              }
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
              <span className="sr-only">{isAr ? "إغلاق" : "Close"}</span>
            </SheetClose>
          )}
        </div>
      </dialog>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-6", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-6", className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: React.ComponentPropsWithoutRef<"h2">) {
  const { titleId, setHasTitle } = useSheetContext()

  useEffect(() => {
    setHasTitle(true)
    return () => setHasTitle(false)
  }, [setHasTitle])

  return (
    <h2
      id={titleId}
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-normal text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"p">) {
  const { descriptionId, setHasDescription } = useSheetContext()

  useEffect(() => {
    setHasDescription(true)
    return () => setHasDescription(false)
  }, [setHasDescription])

  return (
    <p
      id={descriptionId}
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
