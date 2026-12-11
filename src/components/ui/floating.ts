/** Floating. */
import { useEffect, useRef, type CSSProperties, type RefObject } from "react"

export type FloatingSide = "top" | "right" | "bottom" | "left"
export type FloatingAlign = "start" | "center" | "end"

export type FloatingOptions = {
  side?: FloatingSide
  align?: FloatingAlign
  sideOffset?: number
  alignOffset?: number
  matchWidth?: boolean
}

export type FloatingPosition = {
  style: CSSProperties
  maxHeight: number
  transformOrigin: string
}

function isRtl() {
  return (
    typeof document !== "undefined" &&
    document.documentElement.dir === "rtl"
  )
}

export function computeFloatingPosition(
  anchor: DOMRect,
  {
    side = "bottom",
    align = "center",
    sideOffset = 4,
    alignOffset = 0,
    matchWidth = false,
  }: FloatingOptions = {},
): FloatingPosition {
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const rtl = isRtl()

  const below = viewportHeight - anchor.bottom - sideOffset
  const above = anchor.top - sideOffset
  let resolvedSide = side
  if (side === "bottom" && below < 140 && above > below) {
    resolvedSide = "top"
  } else if (side === "top" && above < 140 && below > above) {
    resolvedSide = "bottom"
  }

  const style: CSSProperties = {
    position: "fixed",
    zIndex: 50,
  }

  if (resolvedSide === "bottom") {
    style.top = anchor.bottom + sideOffset
  } else if (resolvedSide === "top") {
    style.bottom = viewportHeight - anchor.top + sideOffset
  } else if (resolvedSide === "left") {
    style.top = anchor.top
    style.right = viewportWidth - anchor.left + sideOffset
  } else {
    style.top = anchor.top
    style.left = anchor.right + sideOffset
  }

  if (resolvedSide === "top" || resolvedSide === "bottom") {
    if (align === "start") {
      if (rtl) {
        style.right = viewportWidth - anchor.right - alignOffset
      } else {
        style.left = anchor.left + alignOffset
      }
    } else if (align === "end") {
      if (rtl) {
        style.left = anchor.left - alignOffset
      } else {
        style.right = viewportWidth - anchor.right - alignOffset
      }
    } else {
      style.left = anchor.left + anchor.width / 2
      style.transform = "translateX(-50%)"
    }
  }

  if (matchWidth) {
    style.width = anchor.width
  }

  const maxHeight =
    resolvedSide === "top" ? Math.max(120, above - 8) : Math.max(120, below - 8)

  const originBlock = resolvedSide === "top" ? "bottom" : "top"
  const originInline =
    align === "start"
      ? rtl
        ? "right"
        : "left"
      : align === "end"
        ? rtl
          ? "left"
          : "right"
        : "center"

  return {
    style,
    maxHeight,
    transformOrigin: `${originBlock} ${originInline}`,
  }
}

export function resolveAnchor(
  anchor: Element | RefObject<Element | null> | null | undefined,
): Element | null {
  if (!anchor) {
    return null
  }
  if (typeof Element !== "undefined" && anchor instanceof Element) {
    return anchor
  }
  return (anchor as RefObject<Element | null>).current ?? null
}

export function useDismiss(
  open: boolean,
  refs: RefObject<HTMLElement | null>[],
  onDismiss: () => void,
) {
  const refsRef = useRef(refs)
  refsRef.current = refs

  useEffect(() => {
    if (!open) {
      return
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) {
        return
      }
      for (const ref of refsRef.current) {
        if (ref.current?.contains(target)) {
          return
        }
      }
      onDismiss()
    }
    document.addEventListener("pointerdown", onPointerDown, true)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true)
    }
  }, [open, onDismiss])
}

export function useEscape(open: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        onEscape()
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open, onEscape])
}
