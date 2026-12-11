/** Swipeable bottom/side drawer sheet primitive. */
"use client"

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react"
import { cn } from "@/lib/utils"

import { closeOnBackdropClick, MODAL_CLASS, useModalElement } from "@/components/ui/modal"
import { renderSlot } from "@/components/ui/render-slot"
import { useControllableState } from "@/components/ui/use-controllable-state"

type DrawerContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  hasSnapPoints: boolean
  modal: boolean
  showSwipeHandle: boolean
  swipeDirection: "down" | "up" | "left" | "right"
  titleId: string
  descriptionId: string
  hasTitle: boolean
  setHasTitle: (present: boolean) => void
  hasDescription: boolean
  setHasDescription: (present: boolean) => void
}

const DrawerContext = createContext<DrawerContextValue | null>(null)

function useDrawer() {
  const context = useContext(DrawerContext)

  if (!context) {
    throw new Error("useDrawer must be used within a Drawer.")
  }

  return context
}

type DrawerProps = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  modal?: boolean
  snapPoints?: number[]
  swipeDirection?: "down" | "up" | "left" | "right"
  showSwipeHandle?: boolean
  children?: ReactNode
}

function Drawer({
  open,
  defaultOpen = false,
  onOpenChange,
  modal = true,
  showSwipeHandle = false,
  snapPoints,
  swipeDirection = "down",
  children,
}: DrawerProps) {
  const baseId = useId()
  const [isOpen, setIsOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  })
  const [hasTitle, setHasTitle] = useState(false)
  const [hasDescription, setHasDescription] = useState(false)
  const hasSnapPoints = snapPoints != null && snapPoints.length > 0

  return (
    <DrawerContext.Provider
      value={{
        open: isOpen,
        setOpen: setIsOpen,
        hasSnapPoints,
        modal,
        showSwipeHandle,
        swipeDirection,
        titleId: `${baseId}-title`,
        descriptionId: `${baseId}-description`,
        hasTitle,
        setHasTitle,
        hasDescription,
        setHasDescription,
      }}
    >
      {children}
    </DrawerContext.Provider>
  )
}

type DrawerTriggerProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function DrawerTrigger({ render, type, onClick, ...props }: DrawerTriggerProps) {
  const { open, setOpen } = useDrawer()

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
      "data-slot": "drawer-trigger",
      "data-popup-open": open ? "" : undefined,
    },
    render,
  )
}

type DrawerCloseProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function DrawerClose({ render, type, onClick, ...props }: DrawerCloseProps) {
  const { setOpen } = useDrawer()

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
      "data-slot": "drawer-close",
    },
    render,
  )
}

function DrawerPortal({ children }: { children?: ReactNode }) {
  return <>{children}</>
}

function DrawerOverlay({
  className,
  onClick,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  const context = useContext(DrawerContext)

  return (
    <div
      data-slot="drawer-overlay"
      data-state={context?.open ? "open" : "closed"}
      data-open={context?.open ? "" : undefined}
      data-closed={context?.open ? undefined : ""}
      className={cn(
        "fixed inset-0 z-50 h-dvh w-screen overscroll-contain bg-black/35 opacity-[max(var(--drawer-overlay-min-opacity,0),calc(1-var(--drawer-swipe-progress)))] select-none data-ending-style:pointer-events-none data-snap-points:[--drawer-overlay-min-opacity:0.5] supports-backdrop-filter:backdrop-blur-sm",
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

function DrawerSwipeHandle({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="drawer-swipe-handle"
      aria-hidden="true"
      className={cn(
        "relative z-10 flex shrink-0 cursor-grab group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-[swipe-axis=x]/drawer-popup:h-full group-data-[swipe-axis=x]/drawer-popup:w-3 group-data-[swipe-axis=x]/drawer-popup:items-center group-data-[swipe-axis=y]/drawer-popup:h-3 group-data-[swipe-axis=y]/drawer-popup:w-full group-data-[swipe-axis=y]/drawer-popup:justify-center group-data-[swipe-direction=down]/drawer-popup:items-end group-data-[swipe-direction=left]/drawer-popup:order-last group-data-[swipe-direction=left]/drawer-popup:justify-start group-data-[swipe-direction=right]/drawer-popup:justify-end group-data-[swipe-direction=up]/drawer-popup:order-last group-data-[swipe-direction=up]/drawer-popup:items-start after:block after:shrink-0 after:rounded-full after:bg-muted group-data-[swipe-axis=x]/drawer-popup:after:h-[100px] group-data-[swipe-axis=x]/drawer-popup:after:w-1.5 group-data-[swipe-axis=y]/drawer-popup:after:h-1.5 group-data-[swipe-axis=y]/drawer-popup:after:w-[100px] active:cursor-grabbing",
        className
      )}
      {...props}
    />
  )
}

type DrawerContentProps = React.ComponentPropsWithoutRef<"div">

type DrawerSwipeDirection = "down" | "up" | "left" | "right"

type DrawerDragState = {
  pointerId: number
  startX: number
  startY: number
  deltaX: number
  deltaY: number
  lastDistance: number
  lastTime: number
  velocity: number
  pending: boolean
}

const SWIPE_IGNORE_SELECTOR =
  "input,textarea,select,button,a,label,[role='button'],[contenteditable='true']"

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function isInteractiveTarget(target: EventTarget | null) {
  return target instanceof Element && target.closest(SWIPE_IGNORE_SELECTOR) != null
}

function getScrollableState(
  target: EventTarget | null,
  boundary: HTMLElement,
  axis: "x" | "y",
  direction: DrawerSwipeDirection,
): "none" | "at-edge" | "blocked" {
  let node = target instanceof Element ? target : null

  while (node && node !== boundary) {
    const style = window.getComputedStyle(node)
    if (axis === "y") {
      const overflow = style.overflowY
      const scrollable =
        (overflow === "auto" || overflow === "scroll") &&
        node.scrollHeight > node.clientHeight + 1
      if (scrollable) {
        const max = node.scrollHeight - node.clientHeight
        const atDismissEdge =
          direction === "down"
            ? node.scrollTop <= 0
            : node.scrollTop >= max - 1
        return atDismissEdge ? "at-edge" : "blocked"
      }
    } else {
      const overflow = style.overflowX
      const scrollable =
        (overflow === "auto" || overflow === "scroll") &&
        node.scrollWidth > node.clientWidth + 1
      if (scrollable) {
        const max = node.scrollWidth - node.clientWidth
        const atDismissEdge =
          direction === "left"
            ? node.scrollLeft <= 0
            : node.scrollLeft >= max - 1
        return atDismissEdge ? "at-edge" : "blocked"
      }
    }
    node = node.parentElement
  }

  return "none"
}

function DrawerContent({
  className,
  children,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  ...props
}: DrawerContentProps) {
  const {
    open,
    setOpen,
    hasSnapPoints,
    modal,
    showSwipeHandle,
    swipeDirection,
    titleId,
    descriptionId,
    hasTitle,
    hasDescription,
  } = useDrawer()
  const dialogRef = useModalElement(open, () => setOpen(false))
  const swipeAxis = swipeDirection === "down" || swipeDirection === "up" ? "y" : "x"
  const popupRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DrawerDragState | null>(null)
  const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [swiping, setSwiping] = useState(false)

  const clearReleaseTimer = () => {
    if (releaseTimerRef.current !== null) {
      clearTimeout(releaseTimerRef.current)
      releaseTimerRef.current = null
    }
  }

  const resetSwipeStyles = () => {
    clearReleaseTimer()
    const popup = popupRef.current
    if (popup) {
      popup.style.setProperty("--drawer-swipe-movement-x", "0px")
      popup.style.setProperty("--drawer-swipe-movement-y", "0px")
      popup.style.setProperty("--drawer-swipe-progress", "0")
      popup.style.removeProperty("transition")
    }
    dialogRef.current?.style.setProperty("--drawer-swipe-progress", "0")
  }

  useEffect(() => {
    if (!open) {
      dragRef.current = null
      setSwiping(false)
      resetSwipeStyles()
    }
  }, [open])

  useEffect(() => {
    return () => {
      clearReleaseTimer()
    }
  }, [])

  useEffect(() => {
    const popup = popupRef.current
    if (!popup) {
      return
    }
    const handleTouchMove = (event: TouchEvent) => {
      const drag = dragRef.current
      if (!drag) {
        return
      }
      if (drag.pending) {
        const along = swipeAxis === "y" ? drag.deltaY : drag.deltaX
        const dismissSign =
          swipeDirection === "down" || swipeDirection === "right" ? 1 : -1
        if (along * dismissSign <= 4) {
          return
        }
        drag.pending = false
        setSwiping(true)
      }
      event.preventDefault()
    }
    popup.addEventListener("touchmove", handleTouchMove, { passive: false })
    return () => {
      popup.removeEventListener("touchmove", handleTouchMove)
    }
  }, [swipeAxis, swipeDirection])

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return
    }
    const popup = popupRef.current
    if (!popup || !open || dragRef.current) {
      return
    }
    if (isInteractiveTarget(event.target)) {
      return
    }
    const scrollState = getScrollableState(
      event.target,
      popup,
      swipeAxis,
      swipeDirection,
    )
    if (scrollState === "blocked") {
      return
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      deltaX: 0,
      deltaY: 0,
      lastDistance: 0,
      lastTime: event.timeStamp,
      velocity: 0,
      pending: scrollState === "at-edge",
    }
    if (scrollState === "none") {
      popup.setAttribute("data-swiping", "")
      setSwiping(true)
      try {
        popup.setPointerCapture(event.pointerId)
      } catch {
      }
    }
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    const popup = popupRef.current
    if (!drag || !popup || drag.pointerId !== event.pointerId) {
      return
    }

    const deltaX = event.clientX - drag.startX
    const deltaY = event.clientY - drag.startY
    drag.deltaX = deltaX
    drag.deltaY = deltaY

    const along = swipeAxis === "y" ? deltaY : deltaX
    if (along === 0) {
      return
    }

    const dismissSign =
      swipeDirection === "down" || swipeDirection === "right" ? 1 : -1
    const directed = along * dismissSign

    if (drag.pending) {
      if (directed <= 0) {
        dragRef.current = null
        return
      }
      if (directed < 6) {
        return
      }
      drag.pending = false
      setSwiping(true)
      try {
        popup.setPointerCapture(event.pointerId)
      } catch {
      }
    }

    event.preventDefault()
    const movement =
      directed >= 0
        ? along
        : along > 0
          ? Math.sqrt(along)
          : -Math.sqrt(Math.abs(along))

    const dt = Math.max(event.timeStamp - drag.lastTime, 1)
    drag.velocity = (movement - drag.lastDistance) / dt
    drag.lastDistance = movement
    drag.lastTime = event.timeStamp

    const size = swipeAxis === "y" ? popup.offsetHeight : popup.offsetWidth
    const progress = size > 0 ? clamp(directed / size, 0, 1) : 0

    if (swipeAxis === "y") {
      popup.style.setProperty("--drawer-swipe-movement-y", `${movement}px`)
      popup.style.setProperty("--drawer-swipe-movement-x", "0px")
    } else {
      popup.style.setProperty("--drawer-swipe-movement-x", `${movement}px`)
      popup.style.setProperty("--drawer-swipe-movement-y", "0px")
    }
    popup.style.setProperty("--drawer-swipe-progress", `${progress}`)
    dialogRef.current?.style.setProperty("--drawer-swipe-progress", `${progress}`)
  }

  const finishSwipe = (
    event: React.PointerEvent<HTMLDivElement>,
    cancelled: boolean,
  ) => {
    const drag = dragRef.current
    const popup = popupRef.current
    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }
    dragRef.current = null
    if (popup) {
      try {
        popup.releasePointerCapture(event.pointerId)
      } catch {
      }
    }
    setSwiping(false)

    if (drag.pending) {
      return
    }

    if (!popup) {
      resetSwipeStyles()
      return
    }

    const along = swipeAxis === "y" ? drag.deltaY : drag.deltaX
    const dismissSign =
      swipeDirection === "down" || swipeDirection === "right" ? 1 : -1
    const directed = along * dismissSign
    const size = swipeAxis === "y" ? popup.offsetHeight : popup.offsetWidth
    const threshold = Math.max(size * 0.3, 24)
    const fastFlick = drag.velocity > 0.5 && directed > 16

    if (!cancelled && (directed > threshold || fastFlick)) {
      resetSwipeStyles()
      setOpen(false)
      return
    }

    popup.style.setProperty("transition", "transform 200ms ease")
    popup.style.setProperty("--drawer-swipe-movement-x", "0px")
    popup.style.setProperty("--drawer-swipe-movement-y", "0px")
    dialogRef.current?.style.setProperty("--drawer-swipe-progress", "0")
    clearReleaseTimer()
    releaseTimerRef.current = setTimeout(() => {
      releaseTimerRef.current = null
      const node = popupRef.current
      if (node) {
        node.style.removeProperty("transition")
        node.style.setProperty("--drawer-swipe-movement-x", "0px")
        node.style.setProperty("--drawer-swipe-movement-y", "0px")
        node.style.setProperty("--drawer-swipe-progress", "0")
      }
      dialogRef.current?.style.setProperty("--drawer-swipe-progress", "0")
    }, 220)
  }

  const popupStyle = {
    "--nested-drawers": "0",
    "--drawer-swipe-progress": "0",
    "--drawer-swipe-movement-x": "0px",
    "--drawer-swipe-movement-y": "0px",
    width: swipeAxis === "y" ? "calc(100% - 2rem)" : "75%",
  } as CSSProperties

  return (
    <DrawerPortal>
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
        {modal === true && (
          <DrawerOverlay data-snap-points={hasSnapPoints ? "" : undefined} />
        )}
        <div
          data-slot="drawer-viewport"
          data-modal={modal}
          data-state={open ? "open" : "closed"}
          data-open={open ? "" : undefined}
          data-closed={open ? undefined : ""}
          className="pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto"
          onClick={closeOnBackdropClick(setOpen)}
        >
          <div
            ref={popupRef}
            data-slot="drawer-popup"
            data-swipe-axis={swipeAxis}
            data-swipe-direction={swipeDirection}
            data-swiping={swiping ? "" : undefined}
            data-snap-points={hasSnapPoints ? "" : undefined}
            style={popupStyle}
            className={cn(
              "group/drawer-popup pointer-events-auto fixed z-50 flex h-(--drawer-content-height) max-h-(--drawer-content-max-height,none) min-h-0 w-(--drawer-content-width,auto) transform-[translate3d(var(--translate-x,0px),var(--translate-y,0px),0)_scale(var(--stack-scale))] flex-col overflow-visible rounded-[32px] text-sm text-popover-foreground outline-none select-none [--drawer-bleed-background:transparent] [--drawer-inset:--spacing(4)] [--drawer-stacked-shadow:0_-20px_25px_-5px_rgb(0_0_0/0.1),0_-8px_10px_-6px_rgb(0_0_0/0.1)] data-[swipe-direction=down]:data-nested-drawer-open:shadow-(--drawer-stacked-shadow)",
              "data-nested-drawer-open:overflow-hidden data-nested-drawer-open:brightness-95",
              "[--drawer-content-height:var(--drawer-height,auto)] data-[swipe-axis=x]:[--drawer-content-width:75%] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-2rem)] data-[swipe-axis=y]:data-snap-points:[--drawer-content-height:100dvh] data-[swipe-axis=x]:sm:[--drawer-content-width:24rem]",
              "[--bleed:3rem] [--peek:1rem] [--stack-height:var(--drawer-frontmost-height,var(--drawer-height,0px))] [--stack-peek-offset:max(0px,calc((var(--nested-drawers)-var(--stack-progress))*var(--peek)))] [--stack-progress:clamp(0,var(--drawer-swipe-progress),1)] [--stack-scale-base:max(0,calc(1-(var(--nested-drawers)*var(--stack-step))))] [--stack-scale:clamp(0,calc(var(--stack-scale-base)+(var(--stack-step)*var(--stack-progress))),1)] [--stack-shrink:calc(1-var(--stack-scale))] [--stack-step:0.05]",
              "data-[swipe-axis=y]:inset-x-4 data-[swipe-axis=y]:mx-auto data-[swipe-axis=y]:w-[calc(100%-2rem)] data-[swipe-axis=y]:max-w-[420px] data-[swipe-axis=y]:data-nested-drawer-open:h-(--stack-height)",
              "data-[swipe-axis=x]:inset-y-0 data-[swipe-axis=x]:flex-row",
              "data-[swipe-direction=down]:bottom-4 data-[swipe-direction=down]:origin-bottom data-[swipe-direction=down]:[--translate-y:calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)-var(--stack-peek-offset)-(var(--stack-shrink)*var(--stack-height)))]",
              "data-[swipe-direction=up]:top-4 data-[swipe-direction=up]:origin-top data-[swipe-direction=up]:[--translate-y:calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)+var(--stack-peek-offset)+(var(--stack-shrink)*var(--stack-height)))]",
              "data-[swipe-direction=left]:start-0 data-[swipe-direction=left]:origin-start data-[swipe-direction=left]:[--translate-x:calc(var(--drawer-swipe-movement-x)+var(--stack-peek-offset)+(var(--stack-shrink)*100%))]",
              "data-[swipe-direction=right]:end-0 data-[swipe-direction=right]:origin-end data-[swipe-direction=right]:[--translate-x:calc(var(--drawer-swipe-movement-x)-var(--stack-peek-offset)-(var(--stack-shrink)*100%))]",
              className
            )}
            onClick={onClick}
            onPointerDown={(event) => {
              onPointerDown?.(event)
              handlePointerDown(event)
            }}
            onPointerMove={(event) => {
              onPointerMove?.(event)
              handlePointerMove(event)
            }}
            onPointerUp={(event) => {
              onPointerUp?.(event)
              finishSwipe(event, false)
            }}
            onPointerCancel={(event) => {
              onPointerCancel?.(event)
              finishSwipe(event, true)
            }}
            {...props}
          >
            {showSwipeHandle && <DrawerSwipeHandle />}
            <div
              data-slot="drawer-content"
              className="relative flex min-h-0 flex-1 flex-col rounded-[inherit] border border-border/80 bg-popover shadow-2xl select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-swiping/drawer-popup:select-none"
            >
              {swipeAxis === "y" ? (
                <div className="min-h-0 overflow-visible">
                  <div className="flex max-h-[84dvh] flex-col">{children}</div>
                </div>
              ) : (
                children
              )}
            </div>
          </div>
        </div>
      </dialog>
    </DrawerPortal>
  )
}

function DrawerHeader({ className, ...props }: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="drawer-header"
      className={cn(
        "flex shrink-0 flex-col gap-0.5 p-4 pb-0 text-start md:gap-1.5",
        className
      )}
      {...props}
    />
  )
}

function DrawerFooter({ className, ...props }: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="drawer-footer"
      className={cn("mt-auto flex shrink-0 flex-col gap-2 p-4 pt-0", className)}
      {...props}
    />
  )
}

function DrawerTitle({ className, ...props }: React.ComponentPropsWithoutRef<"h2">) {
  const { titleId, setHasTitle } = useDrawer()

  useEffect(() => {
    setHasTitle(true)
    return () => setHasTitle(false)
  }, [setHasTitle])

  return (
    <h2
      id={titleId}
      data-slot="drawer-title"
      className={cn(
        "font-heading text-base font-normal text-foreground",
        className
      )}
      {...props}
    />
  )
}

function DrawerDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"p">) {
  const { descriptionId, setHasDescription } = useDrawer()

  useEffect(() => {
    setHasDescription(true)
    return () => setHasDescription(false)
  }, [setHasDescription])

  return (
    <p
      id={descriptionId}
      data-slot="drawer-description"
      className={cn("text-sm text-balance text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Drawer,
  DrawerPortal,
  DrawerOverlay,
  DrawerSwipeHandle,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
}
