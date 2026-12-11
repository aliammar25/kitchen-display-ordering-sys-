/** Direction. */
"use client"

import { createContext, useContext, type ReactNode } from "react"

export type TextDirection = "ltr" | "rtl"

const DirectionContext = createContext<TextDirection>("ltr")

function DirectionProvider({
  direction = "ltr",
  children,
}: {
  direction?: TextDirection
  children?: ReactNode
}) {
  return (
    <DirectionContext.Provider value={direction}>
      {children}
    </DirectionContext.Provider>
  )
}

function useDirection() {
  return useContext(DirectionContext)
}

export { DirectionProvider, useDirection }
