/** Global toast notification manager and viewport (<Toaster />). */
"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { useAppAppearance } from "@/app/locale-context"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import { renderSlot } from "@/components/ui/render-slot"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
  Alert02Icon,
  MultiplicationSignCircleIcon,
  Loading03Icon,
} from "@hugeicons/core-free-icons"

type ToastOptions = {
  id?: string
  title?: ReactNode
  description?: ReactNode
  type?: string
  timeout?: number
  priority?: "low" | "high"
  onClose?: () => void
  onRemove?: () => void
  actionProps?: React.ComponentPropsWithoutRef<"button">
}

type ToastObject = ToastOptions & { id: string }

type ToastUpdate = ToastOptions | ((previous: ToastObject) => ToastOptions)

type ToastTimer = {
  handle?: ReturnType<typeof setTimeout>
  delay: number
  remaining: number
  start: number
}

class ToastStore {
  private items: ToastObject[] = []
  private listeners = new Set<() => void>()
  private timers = new Map<string, ToastTimer>()
  private paused = false
  private counter = 0

  defaultTimeout = 5000
  defaultLimit = 3

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = () => this.items

  private emit() {
    for (const listener of this.listeners) {
      listener()
    }
  }

  private startTimer(id: string, entry: ToastTimer) {
    entry.start = Date.now()
    entry.handle = setTimeout(() => {
      this.timers.delete(id)
      this.close(id)
    }, entry.remaining)
  }

  private clearTimer(id: string) {
    const entry = this.timers.get(id)
    if (entry !== undefined) {
      if (entry.handle !== undefined) {
        clearTimeout(entry.handle)
      }
      this.timers.delete(id)
    }
  }

  private schedule(toast: ToastObject) {
    const timeout = toast.timeout ?? this.defaultTimeout
    if (timeout > 0) {
      const entry: ToastTimer = {
        delay: timeout,
        remaining: timeout,
        start: Date.now(),
      }
      this.timers.set(toast.id, entry)
      if (!this.paused) {
        this.startTimer(toast.id, entry)
      }
    }
  }

  pauseTimers = () => {
    if (this.paused) {
      return
    }
    this.paused = true
    for (const entry of this.timers.values()) {
      if (entry.handle !== undefined) {
        clearTimeout(entry.handle)
        entry.handle = undefined
        entry.remaining = Math.max(
          entry.remaining - (Date.now() - entry.start),
          0,
        )
      }
    }
  }

  resumeTimers = () => {
    if (!this.paused) {
      return
    }
    this.paused = false
    for (const [id, entry] of this.timers) {
      entry.remaining = entry.remaining > 0 ? entry.remaining : entry.delay
      this.startTimer(id, entry)
    }
  }

  private enforceLimit() {
    const limit = Math.max(1, this.defaultLimit)
    while (this.items.length > limit) {
      const removed = this.items[this.items.length - 1]
      if (!removed) {
        break
      }
      this.clearTimer(removed.id)
      this.items = this.items.filter((item) => item.id !== removed.id)
      removed.onClose?.()
      removed.onRemove?.()
    }
  }

  add = (options: ToastOptions) => {
    const id = options.id ?? `toast-${++this.counter}`
    const next: ToastObject = { ...options, id }
    const existing = this.items.some((item) => item.id === id)

    if (existing) {
      this.items = this.items.map((item) => (item.id === id ? next : item))
    } else {
      this.items = [next, ...this.items]
    }

    this.clearTimer(id)
    this.schedule(next)
    this.enforceLimit()
    this.emit()
    return id
  }

  close = (toastId?: string) => {
    const targets = toastId
      ? this.items.filter((item) => item.id === toastId)
      : this.items

    for (const target of targets) {
      this.clearTimer(target.id)
      target.onClose?.()
      target.onRemove?.()
    }

    this.items = toastId
      ? this.items.filter((item) => item.id !== toastId)
      : []
    this.emit()
  }

  update = (toastId: string, update: ToastUpdate) => {
    const previous = this.items.find((item) => item.id === toastId)
    if (!previous) {
      return
    }
    const nextOptions =
      typeof update === "function" ? update(previous) : update
    const next: ToastObject = { ...previous, ...nextOptions, id: toastId }
    this.items = this.items.map((item) => (item.id === toastId ? next : item))
    this.clearTimer(toastId)
    this.schedule(next)
    this.emit()
  }

  promise = async <Value,>(
    promise: Promise<Value>,
    options: {
      loading: string | ToastOptions
      success:
        | string
        | ToastOptions
        | ((result: Value) => string | ToastOptions)
      error: string | ToastOptions | ((error: unknown) => string | ToastOptions)
    },
  ) => {
    const normalise = (value: string | ToastOptions): ToastOptions =>
      typeof value === "string" ? { title: value } : value

    const id = this.add({
      ...normalise(options.loading),
      type: "loading",
      timeout: 0,
    })

    try {
      const result = await promise
      const success =
        typeof options.success === "function"
          ? options.success(result)
          : options.success
      this.update(id, { ...normalise(success), type: "success" })
      return result
    } catch (error) {
      const failure =
        typeof options.error === "function"
          ? options.error(error)
          : options.error
      this.update(id, { ...normalise(failure), type: "error" })
      throw error
    }
  }
}

type ToastManager = ToastStore

function createToastManager() {
  return new ToastStore()
}

const ToastManagerContext = createContext<ToastManager | null>(null)
const toast = createToastManager()

function useToastManager() {
  const context = useContext(ToastManagerContext)
  const manager = context ?? toast
  const toasts = useSyncExternalStore(
    manager.subscribe,
    manager.getSnapshot,
    manager.getSnapshot,
  )

  return {
    toasts,
    add: manager.add,
    close: manager.close,
    update: manager.update,
    promise: manager.promise,
    pauseTimers: manager.pauseTimers,
    resumeTimers: manager.resumeTimers,
    limit: manager.defaultLimit,
  }
}

type ToastProviderProps = {
  children?: ReactNode
  timeout?: number
  limit?: number
  toastManager?: ToastManager
}

function ToastProvider({
  children,
  timeout,
  limit,
  toastManager = toast,
}: ToastProviderProps) {
  useEffect(() => {
    if (timeout !== undefined) {
      toastManager.defaultTimeout = timeout
    }
    if (limit !== undefined) {
      toastManager.defaultLimit = limit
    }
  }, [timeout, limit, toastManager])

  return (
    <ToastManagerContext.Provider value={toastManager}>
      {children}
    </ToastManagerContext.Provider>
  )
}

function ToastPortal({ children }: { children?: ReactNode }) {
  if (typeof document === "undefined") {
    return null
  }
  return createPortal(
    <div data-slot="toast-portal">{children}</div>,
    document.body,
  )
}

type ToastViewportContextValue = {
  expanded: boolean
  setFrontmostHeight: (height: number) => void
}

const ToastViewportContext = createContext<ToastViewportContextValue>({
  expanded: false,
  setFrontmostHeight: () => {},
})

function useToastViewport() {
  return useContext(ToastViewportContext)
}

function ToastViewport({
  className,
  onMouseEnter,
  onMouseLeave,
  onMouseMove,
  onFocus,
  onBlur,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  const { pauseTimers, resumeTimers } = useToastManager()
  const isAr = useAppAppearance().locale === "ar"
  const [hovering, setHovering] = useState(false)
  const [focused, setFocused] = useState(false)
  const [frontmostHeight, setFrontmostHeight] = useState(0)
  const expanded = hovering || focused

  const handleFrontmostHeight = useCallback((height: number) => {
    setFrontmostHeight(height)
  }, [])

  const style = {
    ...props.style,
    ...(frontmostHeight > 0
      ? { "--toast-frontmost-height": `${frontmostHeight}px` }
      : null),
  } as CSSProperties

  return (
    <ToastViewportContext.Provider
      value={{ expanded, setFrontmostHeight: handleFrontmostHeight }}
    >
      <div
        {...props}
        data-slot="toast-viewport"
        data-expanded={expanded ? "" : undefined}
        aria-live="polite"
        aria-atomic="false"
        role="region"
        aria-label={isAr ? "الإشعارات" : "Notifications"}
        tabIndex={-1}
        style={style}
        className={cn(
          "pointer-events-none fixed inset-x-4 top-[calc(4.75rem+env(safe-area-inset-top,0px))] z-50 mx-auto w-auto max-w-sm overscroll-contain outline-none sm:top-auto sm:end-4 sm:start-auto sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:mx-0 sm:w-full",
          className
        )}
        onMouseEnter={(event) => {
          onMouseEnter?.(event)
          pauseTimers()
          setHovering(true)
        }}
        onMouseMove={(event) => {
          onMouseMove?.(event)
          pauseTimers()
          setHovering(true)
        }}
        onMouseLeave={(event) => {
          onMouseLeave?.(event)
          setHovering(false)
          if (!focused) {
            resumeTimers()
          }
        }}
        onFocus={(event) => {
          onFocus?.(event)
          setFocused(true)
          pauseTimers()
        }}
        onBlur={(event) => {
          onBlur?.(event)
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          ) {
            return
          }
          setFocused(false)
          if (!hovering) {
            resumeTimers()
          }
        }}
        onPointerDown={(event) => {
          onPointerDown?.(event)
          if (event.pointerType === "touch") {
            pauseTimers()
          }
        }}
        onPointerUp={(event) => {
          onPointerUp?.(event)
          if (event.pointerType === "touch" && !focused) {
            resumeTimers()
          }
        }}
        onPointerCancel={(event) => {
          onPointerCancel?.(event)
          if (event.pointerType === "touch" && !focused) {
            resumeTimers()
          }
        }}
      />
    </ToastViewportContext.Provider>
  )
}

type ToastItemContextValue = {
  toast: ToastObject
  index: number
  expanded: boolean
}

const ToastItemContext = createContext<ToastItemContextValue | null>(null)

function useToastItem() {
  const context = useContext(ToastItemContext)
  if (!context) {
    throw new Error("Toast parts must be used within a Toast.")
  }
  return context
}

type ToastSwipeDirection = "up" | "down" | "left" | "right"

type ToastDragState = {
  pointerId: number
  startX: number
  startY: number
  deltaX: number
  deltaY: number
  axis: "x" | "y" | null
  direction: ToastSwipeDirection | null
  lastDistance: number
  lastTime: number
  velocity: number
}

const TOAST_SWIPE_THRESHOLD = 40
const TOAST_SWIPE_DIRECTIONS: ToastSwipeDirection[] = ["down", "right"]
const TOAST_SWIPE_IGNORE_SELECTOR =
  "button,a,input,textarea,select,[role='button'],[contenteditable='true']"

function isToastInteractiveTarget(target: EventTarget | null) {
  return target instanceof Element && target.closest(TOAST_SWIPE_IGNORE_SELECTOR) != null
}

type ToastProps = React.ComponentPropsWithoutRef<"div"> & {
  toast: ToastObject
  index?: number
  offsetY?: number
  limited?: boolean
  onHeightChange?: (id: string, height: number) => void
}

function Toast({
  className,
  toast: toastItem,
  index = 0,
  offsetY = 0,
  limited = false,
  onHeightChange,
  style,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onKeyDown,
  ...props
}: ToastProps) {
  const { expanded } = useToastViewport()
  const { close, pauseTimers, resumeTimers } = useToastManager()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<ToastDragState | null>(null)
  const [measuredHeight, setMeasuredHeight] = useState(0)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [swiping, setSwiping] = useState(false)
  const [swipeDirection, setSwipeDirection] = useState<
    ToastSwipeDirection | undefined
  >(undefined)

  useLayoutEffect(() => {
    const element = rootRef.current
    if (!element) {
      return
    }
    const measure = () => {
      const previous = element.style.height
      element.style.height = "auto"
      const height = element.offsetHeight
      element.style.height = previous
      setMeasuredHeight(height)
      onHeightChange?.(toastItem.id, height)
    }
    measure()
    if (typeof ResizeObserver !== "function") {
      return
    }
    const observer = new ResizeObserver(() => measure())
    observer.observe(element)
    return () => observer.disconnect()
  }, [toastItem.id, onHeightChange])

  useEffect(() => {
    const element = rootRef.current
    if (!element) {
      return
    }
    const handleTouchMove = (event: TouchEvent) => {
      const drag = dragRef.current
      if (!drag) {
        return
      }
      if (Math.abs(drag.deltaX) + Math.abs(drag.deltaY) > 4) {
        event.preventDefault()
      }
    }
    element.addEventListener("touchmove", handleTouchMove, { passive: false })
    return () => {
      element.removeEventListener("touchmove", handleTouchMove)
    }
  }, [])

  const finishSwipe = (
    event: React.PointerEvent<HTMLDivElement>,
    cancelled: boolean,
  ) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }
    dragRef.current = null
    try {
      rootRef.current?.releasePointerCapture(event.pointerId)
    } catch {
    }
    setSwiping(false)
    setSwipeDirection(undefined)

    const displacement =
      drag.direction === "down"
        ? drag.deltaY
        : drag.direction === "up"
          ? -drag.deltaY
          : drag.direction === "right"
            ? drag.deltaX
            : drag.direction === "left"
              ? -drag.deltaX
              : 0

    setOffset({ x: 0, y: 0 })

    if (
      !cancelled &&
      drag.direction &&
      TOAST_SWIPE_DIRECTIONS.includes(drag.direction) &&
      (displacement > TOAST_SWIPE_THRESHOLD ||
        (drag.velocity > 0.5 && displacement > 10))
    ) {
      close(toastItem.id)
    }
  }

  const swipeStyle = {
    ...style,
    "--toast-index": index,
    "--toast-offset-y": `${offsetY}px`,
    "--toast-height": measuredHeight > 0 ? `${measuredHeight}px` : undefined,
    "--toast-swipe-movement-x": `${offset.x}px`,
    "--toast-swipe-movement-y": `${offset.y}px`,
  } as CSSProperties

  return (
    <ToastItemContext.Provider
      value={{ toast: toastItem, index, expanded }}
    >
      <div
        {...props}
        ref={rootRef}
        role={toastItem.priority === "high" ? "alert" : "status"}
        aria-live={toastItem.priority === "high" ? "assertive" : "polite"}
        aria-atomic="true"
        aria-hidden={limited ? true : undefined}
        tabIndex={0}
        data-slot="toast"
        data-type={toastItem.type}
        data-state="open"
        data-open=""
        data-index={index}
        data-expanded={expanded ? "" : undefined}
        data-limited={limited ? "" : undefined}
        data-swiping={swiping ? "" : undefined}
        data-swipe-direction={swipeDirection}
        style={swipeStyle}
        className={cn(
          "group/toast pointer-events-auto absolute end-0 top-0 z-[calc(1000-var(--toast-index))] w-full origin-top rounded-2xl border bg-popover text-popover-foreground shadow-lg will-change-transform outline-none select-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:top-auto sm:bottom-0 sm:origin-bottom",
          "[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]",
          "h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))]",
          "after:absolute after:top-full after:start-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
          "data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
          "data-limited:opacity-0",
          className
        )}
        onPointerDown={(event) => {
          onPointerDown?.(event)
          if (event.button !== 0 || dragRef.current) {
            return
          }
          if (isToastInteractiveTarget(event.target)) {
            return
          }
          if (event.pointerType === "touch") {
            pauseTimers()
          }
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            deltaX: 0,
            deltaY: 0,
            axis: null,
            direction: null,
            lastDistance: 0,
            lastTime: event.timeStamp,
            velocity: 0,
          }
          setSwiping(true)
          try {
            rootRef.current?.setPointerCapture(event.pointerId)
          } catch {
          }
        }}
        onPointerMove={(event) => {
          onPointerMove?.(event)
          const drag = dragRef.current
          if (!drag || drag.pointerId !== event.pointerId) {
            return
          }
          const deltaX = event.clientX - drag.startX
          const deltaY = event.clientY - drag.startY
          drag.deltaX = deltaX
          drag.deltaY = deltaY
          if (!drag.axis) {
            if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 8) {
              return
            }
            drag.axis = Math.abs(deltaX) > Math.abs(deltaY) ? "x" : "y"
          }

          let x = 0
          let y = 0
          const damp = (value: number) =>
            value > 0 ? value : -Math.sqrt(Math.abs(value))
          if (drag.axis === "x") {
            x = damp(deltaX)
          } else {
            y = damp(deltaY)
          }

          const direction: ToastSwipeDirection =
            drag.axis === "x"
              ? deltaX >= 0
                ? "right"
                : "left"
              : deltaY >= 0
                ? "down"
                : "up"
          drag.direction = direction
          if (Math.abs(x) + Math.abs(y) > 2) {
            setSwipeDirection(direction)
          }

          const dt = Math.max(event.timeStamp - drag.lastTime, 1)
          const distance = drag.axis === "x" ? x : y
          drag.velocity = (distance - drag.lastDistance) / dt
          drag.lastDistance = distance
          drag.lastTime = event.timeStamp

          setOffset({ x, y })
        }}
        onPointerUp={(event) => {
          onPointerUp?.(event)
          finishSwipe(event, false)
          if (event.pointerType === "touch") {
            resumeTimers()
          }
        }}
        onPointerCancel={(event) => {
          onPointerCancel?.(event)
          finishSwipe(event, true)
          if (event.pointerType === "touch") {
            resumeTimers()
          }
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.key === "Escape" && !event.defaultPrevented) {
            close(toastItem.id)
          }
        }}
      />
    </ToastItemContext.Provider>
  )
}

function ToastContent({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  const { index, expanded } = useToastItem()

  return (
    <div
      data-slot="toast-content"
      data-behind={index > 0 ? "" : undefined}
      data-expanded={expanded ? "" : undefined}
      className={cn(
        "flex h-full items-center gap-3 overflow-hidden p-4 data-behind:opacity-0 data-expanded:opacity-100",
        className
      )}
      {...props}
    />
  )
}

function ToastTitle({ className, children, ...props }: React.ComponentPropsWithoutRef<"h2">) {
  const { toast: toastItem } = useToastItem()
  const content = children ?? toastItem.title

  if (content === undefined || content === null) {
    return null
  }

  return (
    <h2
      data-slot="toast-title"
      className={cn("min-w-0 [overflow-wrap:anywhere] text-sm font-normal", className)}
      {...props}
    >
      {content}
    </h2>
  )
}

function ToastDescription({
  className,
  children,
  ...props
}: React.ComponentPropsWithoutRef<"p">) {
  const { toast: toastItem } = useToastItem()
  const content = children ?? toastItem.description

  if (content === undefined || content === null) {
    return null
  }

  return (
    <p
      data-slot="toast-description"
      className={cn("min-w-0 [overflow-wrap:anywhere] text-sm text-muted-foreground", className)}
      {...props}
    >
      {content}
    </p>
  )
}

type ToastActionProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function ToastAction({ className, render, type, children, ...props }: ToastActionProps) {
  const { toast: toastItem } = useToastItem()
  const actionProps = toastItem.actionProps

  if (children === undefined && !actionProps) {
    return null
  }

  return renderSlot(
    "button",
    {
      ...actionProps,
      ...props,
      type: type ?? "button",
      "data-slot": "toast-action",
      className: cn("shrink-0", className),
    },
    render,
  )
}

type ToastCloseProps = React.ComponentPropsWithoutRef<"button"> & {
  render?: ReactElement
}

function ToastClose({
  className,
  children,
  render = <Button variant="ghost" size="icon-sm" />,
  type,
  ...props
}: ToastCloseProps) {
  const { toast: toastItem } = useToastItem()
  const { close } = useToastManager()
  const content = children ?? (
    <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />
  )

  return renderSlot(
    "button",
    {
      ...props,
      children: content,
      type: type ?? "button",
      "aria-label": "Close toast",
      "data-slot": "toast-close",
      onClick: () => close(toastItem.id),
      className: cn(
        "relative shrink-0 text-muted-foreground after:absolute after:-inset-2 after:content-[''] hover:text-foreground",
        className
      ),
    },
    render,
  )
}

function ToastIcon({ type }: { type: string | undefined }) {
  let icon: ReactNode = null

  if (type === "success") {
    icon = (
      <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={2} aria-hidden="true" />
    )
  }

  if (type === "info") {
    icon = (
      <HugeiconsIcon icon={InformationCircleIcon} strokeWidth={2} aria-hidden="true" />
    )
  }

  if (type === "warning") {
    icon = (
      <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden="true" />
    )
  }

  if (type === "error") {
    icon = (
      <HugeiconsIcon icon={MultiplicationSignCircleIcon} strokeWidth={2} className="text-destructive" aria-hidden="true" />
    )
  }

  if (type === "loading") {
    icon = (
      <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="animate-spin" aria-hidden="true" />
    )
  }

  if (!icon) {
    return null
  }

  return (
    <span
      data-slot="toast-icon"
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  )
}

function ToastList() {
  const { toasts, limit } = useToastManager()
  const { setFrontmostHeight } = useToastViewport()
  const [heights, setHeights] = useState<Record<string, number>>({})

  const handleHeightChange = useCallback((id: string, height: number) => {
    setHeights((previous) =>
      previous[id] === height ? previous : { ...previous, [id]: height },
    )
  }, [])

  const frontmostId = toasts[0]?.id
  const frontmostHeight = frontmostId ? (heights[frontmostId] ?? 0) : 0

  useLayoutEffect(() => {
    setFrontmostHeight(frontmostHeight)
  }, [frontmostHeight, setFrontmostHeight])

  let offsetY = 0

  return toasts.map((toastItem, index) => {
    const itemOffset = offsetY
    offsetY += heights[toastItem.id] ?? 0

    return (
      <Toast
        key={toastItem.id}
        toast={toastItem}
        index={index}
        offsetY={itemOffset}
        limited={index >= limit}
        onHeightChange={handleHeightChange}
      >
        <ToastContent>
          <ToastIcon type={toastItem.type} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <ToastTitle />
            <ToastDescription />
          </div>
          <ToastAction />
          <ToastClose />
        </ToastContent>
      </Toast>
    )
  })
}

function Toaster({
  children,
  toastManager = toast,
  timeout,
  limit,
}: ToastProviderProps) {
  return (
    <ToastProvider toastManager={toastManager} timeout={timeout} limit={limit}>
      {children}
      <ToastPortal>
        <ToastViewport>
          <ToastList />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  )
}

export {
  Toaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  createToastManager,
  toast,
  useToastManager,
}
