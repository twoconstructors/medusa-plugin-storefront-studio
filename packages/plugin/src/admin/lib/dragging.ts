import {
  PointerSensor,
  type Activators,
  type ClientRect,
  type Modifier,
  type PointerSensorOptions,
  type SensorInstance,
  type SensorProps,
} from "@dnd-kit/core"
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent } from "react"

/** Whether something is dragged now. `Sortable` marks it. */
export const isDragging = (): boolean =>
  document.querySelector("[data-dragged]") !== null

/** The button that a drag began on, which has the focus and an id. */
export const buttonOf = ({ target }: Event): HTMLElement | null =>
  target instanceof Element ? target.closest("button") : null

/**
 * For a list whose rows are about to change their order and already look as if they had.
 * A browser scrolls to keep a row in sight that gets another place, so when it has
 * chosen one of these, all of them would jump. Ends once the new order is drawn.
 */
export function keepScroll(list: HTMLElement | null | undefined): void {
  list?.style.setProperty("overflow-anchor", "none")
  requestAnimationFrame(() =>
    requestAnimationFrame(() => list?.style.removeProperty("overflow-anchor"))
  )
}

/** Keeps what is dragged in its list, so that the form does not grow with it. */
export const insideList: Modifier = ({
  transform,
  draggingNodeRect: dragged,
  containerNodeRect: list,
}) =>
  dragged && list
    ? {
        ...transform,
        x: between(list.left - dragged.left, transform.x, list.right - dragged.right),
        y: between(list.top - dragged.top, transform.y, list.bottom - dragged.bottom),
      }
    : transform

const between = (least: number, value: number, most: number) =>
  Math.max(least, Math.min(value, most))

type Side = Pick<ClientRect, "top" | "bottom">

/**
 * The place in a column that what is dragged has reached: past each one of which
 * its front edge has crossed the middle. An open block is much higher than a closed
 * one, so the distance between their middles would say little.
 *
 * @param places Where each one was before the drag, from top to bottom.
 */
export function placeInColumn(
  places: (Side | undefined)[],
  from: number,
  dragged: Side
): number {
  const middle = (index: number) => {
    const place = places[index]
    return place ? (place.top + place.bottom) / 2 : NaN
  }
  let to = from
  while (dragged.bottom > middle(to + 1)) {
    to++
  }
  if (to > from) {
    return to
  }
  while (dragged.top < middle(to - 1)) {
    to--
  }
  return to
}

/** Without touch, for what is held for a moment first: a swipe over it scrolls. */
export class MouseOnlySensor extends PointerSensor {
  static activators: {
    eventName: "onPointerDown"
    handler: (event: PointerEvent, options: PointerSensorOptions) => boolean
  }[] = [
    {
      eventName: "onPointerDown",
      handler: ({ nativeEvent: { isPrimary, button, pointerType } }) =>
        isPrimary && button === 0 && pointerType !== "touch",
    },
  ]
}

/** What the keyboard moves through. */
export type Places = {
  /** In the order of the list. */
  keys: string[]
  /** The one whose place the arrow keys have reached. */
  target?: string
}

/** dnd-kit gives a sensor the same object during a whole drag. */
type PlacesRef = { current: Places }

const STEPS: Record<string, -1 | 1 | undefined> = {
  ArrowUp: -1,
  ArrowLeft: -1,
  ArrowDown: 1,
  ArrowRight: 1,
}

/** Between what is moved with the keyboard and the edge of what scrolls. */
const EDGE = 16

/**
 * Space picks up, an arrow key moves by one place, Space or Enter puts down, and
 * Escape or leaving the button puts back. dnd-kit's own goes on when the focus is
 * elsewhere, and looks for the nearest place instead of the next one.
 */
export class KeySensor implements SensorInstance {
  static activators: Activators<PlacesRef> = [
    {
      eventName: "onKeyDown",
      handler: (event: ReactKeyboardEvent) => {
        const { key, repeat, altKey, ctrlKey, metaKey, shiftKey } = event
        if (key !== " " || repeat || altKey || ctrlKey || metaKey || shiftKey) {
          return false
        }
        event.preventDefault()
        return true
      },
    },
  ]

  readonly autoScrollEnabled = false
  private readonly props: SensorProps<PlacesRef>
  private readonly listening = new AbortController()
  /** Where it was picked up. */
  private start: ClientRect | undefined

  constructor(props: SensorProps<PlacesRef>) {
    this.props = props
    const button = buttonOf(props.event)
    const { signal } = this.listening
    const cancel = () => this.end(() => props.onCancel())
    button?.addEventListener("keydown", (event) => this.onKey(event), { signal })
    button?.addEventListener("blur", cancel, { signal })
    window.addEventListener("resize", cancel, { signal })
    props.onStart({ x: 0, y: 0 })
  }

  private onKey(event: KeyboardEvent): void {
    const by = STEPS[event.key]
    if (event.key === " " || event.key === "Enter") {
      // A key that is held down repeats itself, and would pick it up again.
      if (!event.repeat) {
        this.end(() => this.props.onEnd())
      }
    } else if (event.key === "Escape") {
      this.end(() => this.props.onCancel())
    } else if (by) {
      this.step(by)
    } else {
      return
    }
    // The button does nothing else with it, such as opening its menu.
    event.preventDefault()
    event.stopPropagation()
  }

  private end(tell: () => void): void {
    this.listening.abort()
    tell()
  }

  private step(by: -1 | 1): void {
    const {
      active,
      context,
      options: { current: places },
    } = this.props
    const { draggingNodeRect, droppableRects, scrollableAncestors } =
      context.current
    const { keys, target } = places
    const from = keys.indexOf(String(active))
    const to = (target ? keys.indexOf(target) : from) + by
    const key = keys[to]
    const place = key === undefined ? undefined : droppableRects.get(key)
    if (!draggingNodeRect || !place) {
      return
    }
    places.target = key
    this.start ??= draggingNodeRect
    const { left, top, height } = this.start
    /** Of the place, which moves when the form scrolls. */
    const newTop = () => (to > from ? place.bottom - height : place.top)
    const [scroller] = scrollableAncestors
    if (scroller) {
      scroller.scrollTop += outOfSight(newTop(), height, scroller)
    }
    this.props.onMove({ x: place.left - left, y: newTop() - top })
  }
}

/** How far to scroll to see it, or its top when it is higher than the room. */
function outOfSight(top: number, height: number, scroller: Element): number {
  const room = scroller.getBoundingClientRect()
  const above = top - room.top - EDGE
  const below = top + height - room.bottom + EDGE
  if (above < 0) {
    return above
  }
  return below > 0 ? Math.min(above, below) : 0
}
