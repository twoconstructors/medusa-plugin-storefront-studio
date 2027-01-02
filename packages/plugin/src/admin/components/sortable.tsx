import {
  closestCenter,
  DndContext,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
} from "@dnd-kit/core"
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { DotsSix } from "@medusajs/icons"
import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import {
  buttonOf,
  insideList,
  keepScroll,
  KeySensor,
  MouseOnlySensor,
  placeInColumn,
  type Places,
} from "../lib/dragging"
import { useNextFocus } from "../lib/hooks/use-next-focus"
import { MOVE_KEYS } from "./place-menu"

/** A click is not a drag, also when the hand is not quite still. */
const MOUSE = { activationConstraint: { distance: 5 } }
const HOLD = { activationConstraint: { delay: 250, tolerance: 8 } }

/** The others stay where they are, and a line shows the new place. */
const STAY = () => null

const MODIFIERS = [insideList]

/** What tells a screen reader how to drag. */
const HintContext = createContext<string | undefined>(undefined)

/**
 * A list whose rows can be dragged to another place, by mouse, by touch and by
 * keyboard. The change is told once, when the drag ends.
 */
export const Sortable = ({
  keys: givenKeys,
  isColumn = true,
  isOff = false,
  nameOf,
  onAnnounce,
  onMove,
  children,
}: {
  /** Of the rows, in their order. */
  keys: string[]
  /**
   * Otherwise the rows stand beside each other, on as many lines as they need, and
   * are dragged by themselves: a finger has to hold one for a moment first.
   */
  isColumn?: boolean
  /** In a language, where the order is the original's. */
  isOff?: boolean
  nameOf: (key: string) => string
  /** For a screen reader. */
  onAnnounce: (text: string) => void
  /** By so many places. The element with `focusId` should have the focus again. */
  onMove: (key: string, by: number, focusId: string) => void
  /** The list, each row of it with `useSortableRow`. */
  children: ReactNode
}) => {
  const { t } = useTranslation()
  const hintId = useId()
  const setNextFocus = useNextFocus()
  // For dnd-kit, another array is another order, and the rows would jump.
  const order = JSON.stringify(givenKeys)
  const keys = useMemo(() => JSON.parse(order) as string[], [order])
  const places = useRef<Places>({ keys })
  useLayoutEffect(() => {
    places.current.keys = keys
  }, [keys])
  /** The place that was told last. */
  const told = useRef(-1)
  // dnd-kit's own texts are in English. Ours are told by the list, so they go to an
  // element that is not in the page.
  const [nowhere] = useState(() => document.createElement("div"))

  const mouse = useSensor(isColumn ? PointerSensor : MouseOnlySensor, MOUSE)
  const touch = useSensor(TouchSensor, HOLD)
  const keyboard = useSensor(KeySensor, places)
  const sensors = useSensors(mouse, isColumn ? null : touch, keyboard)

  const findPlace: CollisionDetection = (drag) => {
    const { target } = places.current
    if (target !== undefined) {
      return [{ id: target }]
    }
    if (!isColumn) {
      return closestCenter(drag)
    }
    const to = placeInColumn(
      keys.map((key) => drag.droppableRects.get(key)),
      keys.indexOf(String(drag.active.id)),
      drag.collisionRect
    )
    const id = keys[to]
    return id === undefined ? [] : [{ id }]
  }

  const tell = (text: "pickedUp" | "over" | "putBack", key: string, at: number) =>
    onAnnounce(
      t(`storefrontStudio.editor.drag.${text}`, {
        name: nameOf(key),
        position: at + 1,
        count: keys.length,
      })
    )
  const putBack = (key: string, button: HTMLElement | null) => {
    tell("putBack", key, keys.indexOf(key))
    // The form can have scrolled away from it. Whoever left it stays where they are.
    setNextFocus(() => (document.activeElement === button ? button : null))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={findPlace}
      modifiers={MODIFIERS}
      accessibility={{ container: nowhere, restoreFocus: false }}
      onDragStart={({ active, activatorEvent }) => {
        const key = String(active.id)
        places.current.target = undefined
        told.current = keys.indexOf(key)
        tell("pickedUp", key, told.current)
        // Not every browser does so by itself, and none does for a product.
        buttonOf(activatorEvent)?.focus({ preventScroll: true })
      }}
      onDragOver={({ active, over }) => {
        const to = over ? keys.indexOf(String(over.id)) : -1
        if (to >= 0 && to !== told.current) {
          told.current = to
          tell("over", String(active.id), to)
        }
      }}
      onDragEnd={({ active, activatorEvent, over }) => {
        const key = String(active.id)
        const target = places.current.target ?? over?.id
        const from = keys.indexOf(key)
        const to = target === undefined ? from : keys.indexOf(String(target))
        const button = buttonOf(activatorEvent)
        if (to < 0 || from < 0 || to === from) {
          putBack(key, button)
        } else {
          if (isColumn) {
            keepScroll(button?.closest("ol"))
          }
          onMove(key, to - from, button?.id ?? "")
        }
      }}
      onDragCancel={({ active, activatorEvent }) =>
        putBack(String(active.id), buttonOf(activatorEvent))
      }
    >
      <SortableContext
        items={keys}
        disabled={isOff}
        strategy={isColumn ? verticalListSortingStrategy : STAY}
      >
        <HintContext value={hintId}>{children}</HintContext>
      </SortableContext>
      {!isOff && (
        <span id={hintId} hidden>
          {t("storefrontStudio.editor.drag.how")}
        </span>
      )}
    </DndContext>
  )
}

/**
 * A row of a `Sortable`: what its element needs, and what the button needs that it
 * is dragged by. While `isSorting`, the keys belong to the drag.
 */
export const useSortableRow = (key: string) => {
  const hintId = useContext(HintContext)
  const {
    setNodeRef,
    listeners,
    transform,
    transition,
    isDragging,
    isSorting,
    isOver,
    index,
    activeIndex,
  } = useSortable({ id: key })
  const button: Pick<
    ComponentProps<"button">,
    "aria-describedby" | "onPointerDown" | "onTouchStart" | "onKeyDown"
  > = { ...listeners, "aria-describedby": hintId }
  return {
    button,
    isSorting,
    row: {
      ref: setNodeRef,
      style: { transform: CSS.Translate.toString(transform), transition },
      "data-dragged": isDragging || undefined,
      "data-drop":
        isOver && !isDragging
          ? index > activeIndex
            ? "after"
            : "before"
          : undefined,
    },
  }
}

export const DragHandle = ({
  id,
  name,
  button,
}: {
  id: string
  /** Of what it moves. */
  name: string
  button: ReturnType<typeof useSortableRow>["button"]
}) => {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      id={id}
      className="sfs-handle text-ui-fg-muted rounded-md outline-hidden focus-visible:shadow-borders-focus"
      aria-label={t("storefrontStudio.editor.drag.handle", { name })}
      aria-keyshortcuts={MOVE_KEYS}
      {...button}
    >
      <DotsSix />
    </button>
  )
}
