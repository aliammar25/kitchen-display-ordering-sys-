/** Modal. */
import { useEffect, useRef, type MouseEvent } from "react"

export const MODAL_CLASS =
  "fixed inset-0 z-50 m-0 h-dvh max-h-none w-screen max-w-none overflow-visible border-0 bg-transparent p-0 text-inherit backdrop:bg-transparent"

let scrollLockCount = 0
let previousOverflow = ""

function lockPageScroll() {
  if (typeof document === "undefined") {
    return
  }
  scrollLockCount += 1
  if (scrollLockCount === 1) {
    previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"
  }
}

function unlockPageScroll() {
  if (typeof document === "undefined") {
    return
  }
  scrollLockCount = Math.max(0, scrollLockCount - 1)
  if (scrollLockCount === 0) {
    document.documentElement.style.overflow = previousOverflow
    previousOverflow = ""
  }
}

export function useModalElement(open: boolean, onClosed?: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  const onClosedRef = useRef(onClosed)
  onClosedRef.current = onClosed

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) {
      return
    }
    if (!open) {
      if (dialog.open) {
        dialog.close()
      }
      return
    }
    if (!dialog.open) {
      try {
        dialog.showModal()
      } catch {
        dialog.setAttribute("open", "")
      }
    }
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    lockPageScroll()
    const handleNativeClose = () => {
      onClosedRef.current?.()
    }
    dialog.addEventListener("close", handleNativeClose)
    return () => {
      dialog.removeEventListener("close", handleNativeClose)
      unlockPageScroll()
      const active = document.activeElement
      const focusInsideDialog =
        active instanceof Node && dialog.contains(active)
      if (
        previouslyFocused &&
        previouslyFocused.isConnected &&
        (active === document.body || focusInsideDialog)
      ) {
        previouslyFocused.focus()
      }
    }
  }, [open])

  return ref
}

export function closeOnBackdropClick(setOpen: (open: boolean) => void) {
  return (event: MouseEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) {
      setOpen(false)
    }
  }
}
