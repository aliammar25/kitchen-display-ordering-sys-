/** Render slot. */
import {
  cloneElement,
  createElement,
  isValidElement,
  type CSSProperties,
  type ElementType,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react"
import { cn } from "@/lib/utils"

type Props = Record<string, unknown>

type SlotProps = Props & {
  className?: string
  style?: CSSProperties
  children?: ReactNode
  ref?: Ref<unknown>
}

function mergeRefs(...refs: Ref<unknown>[]) {
  return (node: unknown) => {
    for (const ref of refs) {
      if (typeof ref === "function") {
        ref(node)
      } else if (ref) {
        ;(ref as { current: unknown }).current = node
      }
    }
  }
}

function mergeSlotProps(base: SlotProps, incoming: SlotProps): SlotProps {
  const merged: SlotProps = { ...incoming, ...base }

  const baseClass = typeof base.className === "string" ? base.className : undefined
  const incomingClass =
    typeof incoming.className === "string" ? incoming.className : undefined
  if (baseClass || incomingClass) {
    merged.className = cn(incomingClass, baseClass)
  }

  if (base.style || incoming.style) {
    merged.style = { ...incoming.style, ...base.style }
  }

  for (const key of Object.keys(base)) {
    if (key === "className" || key === "style" || key === "children" || key === "ref") {
      continue
    }
    const baseValue = base[key]
    const incomingValue = incoming[key]
    if (
      key.startsWith("on") &&
      typeof baseValue === "function" &&
      typeof incomingValue === "function"
    ) {
      merged[key] = (...args: unknown[]) => {
        ;(incomingValue as (...args: unknown[]) => void)(...args)
        ;(baseValue as (...args: unknown[]) => void)(...args)
      }
    }
  }

  if (base.ref && incoming.ref) {
    merged.ref = mergeRefs(base.ref, incoming.ref)
  }

  if (base.children === undefined && incoming.children !== undefined) {
    merged.children = incoming.children
  }

  return merged
}

export function renderSlot<T extends ElementType>(
  tag: T,
  props: SlotProps,
  render?: ReactNode,
): ReactElement {
  if (isValidElement(render)) {
    const element = render as ReactElement<SlotProps>
    return cloneElement(element, mergeSlotProps(props, element.props))
  }
  return createElement(tag, props) as ReactElement
}

export type { SlotProps }
