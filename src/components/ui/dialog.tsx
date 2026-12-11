/** Accessible modal dialog primitive. */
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

type DialogContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  titleId: string
  descriptionId: string
  hasTitle: boolean
  setHasTitle: (present: boolean) => void
  hasDescription: boolean
  setHasDescription: (present: boolean) => void
}

const DialogContext = createContext<DialogContextValue | null>(null)

function useDialogContext() {
  const context = useContext(DialogContext)
  if (!context) {
    throw new Error("Dialog parts must be used within a Dialog.")
  }
  return context
}

type DialogProps = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children?: ReactNode
}

function Dialog({
  open,
  defaultOpen = false,
  onOpenChange,
  children,
}: DialogProps) {
  const baseId = useId()
  const [isOpen, setIsOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })
  const [hasTitle, setHasTitle] = useState(false)
  const [hasDescription, setHasDescription] = useState(false)

  return (
    <DialogContext.Provider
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
    </DialogContext.Provider>
  )
}

type DialogTriggerProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function DialogTrigger({ render, type, onClick, ...props }: DialogTriggerProps) {
  const { open, setOpen } = useDialogContext()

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
      "data-slot": "dialog-trigger",
      "data-popup-open": open ? "" : undefined,
    },
    render,
  )
}

function DialogPortal({ children }: { children?: ReactNode }) {
  return <>{children}</>
}

type DialogCloseProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function DialogClose({ render, type, onClick, ...props }: DialogCloseProps) {
  const { setOpen } = useDialogContext()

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
      "data-slot": "dialog-close",
    },
    render,
  )
}

type DialogOverlayProps = React.ComponentPropsWithoutRef<"div">

function DialogOverlay({ className, onClick, ...props }: DialogOverlayProps) {
  const context = useContext(DialogContext)

  return (
    <div
      data-slot="dialog-overlay"
      data-state={context?.open ? "open" : "closed"}
      data-open={context?.open ? "" : undefined}
      data-closed={context?.open ? undefined : ""}
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/30 supports-backdrop-filter:backdrop-blur-sm",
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

type DialogContentProps = React.ComponentPropsWithoutRef<"div"> & {
  showCloseButton?: boolean
  closeLabel?: string
  render?: ReactElement
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeLabel,
  render,
  onClick,
  ...props
}: DialogContentProps) {
  const { open, setOpen, titleId, descriptionId, hasTitle, hasDescription } =
    useDialogContext()
  const isAr = useAppAppearance().locale === "ar"
  const resolvedCloseLabel = closeLabel ?? (isAr ? "إغلاق" : "Close")
  const dialogRef = useModalElement(open, () => setOpen(false))

  const content = (
    <div
      data-slot="dialog-content"
      data-state={open ? "open" : "closed"}
      data-open={open ? "" : undefined}
      data-closed={open ? undefined : ""}
      className={cn(
        "fixed top-1/2 start-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 rtl:translate-x-1/2 -translate-y-1/2 gap-6 rounded-4xl bg-popover p-6 text-sm text-popover-foreground shadow-xl ring-1 ring-foreground/5 outline-none sm:max-w-md dark:ring-foreground/10",
        className
      )}
      onClick={onClick}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogClose
          data-slot="dialog-close"
          render={
            <Button
              variant="ghost"
              className="absolute top-4 end-4 bg-secondary"
              size="icon-sm"
            />
          }
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
          <span className="sr-only">{resolvedCloseLabel}</span>
        </DialogClose>
      )}
    </div>
  )

  return (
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
      <DialogOverlay />
      {render ? renderSlot("div", { children: content }, render) : content}
    </dialog>
  )
}

function DialogHeader({ className, ...props }: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & {
  showCloseButton?: boolean
}) {
  const isAr = useAppAppearance().locale === "ar"
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogClose render={<Button variant="outline" />}>{isAr ? "إغلاق" : "Close"}</DialogClose>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"h2">) {
  const { titleId, setHasTitle } = useDialogContext()

  useEffect(() => {
    setHasTitle(true)
    return () => setHasTitle(false)
  }, [setHasTitle])

  return (
    <h2
      id={titleId}
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-normal",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"p">) {
  const { descriptionId, setHasDescription } = useDialogContext()

  useEffect(() => {
    setHasDescription(true)
    return () => setHasDescription(false)
  }, [setHasDescription])

  return (
    <p
      id={descriptionId}
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
