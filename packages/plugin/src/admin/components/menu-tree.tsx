import {
  DndContext,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragMoveEvent,
  type Modifier,
} from "@dnd-kit/core"
import { CSS } from "@dnd-kit/utilities"
import {
  ArrowDownMini,
  ArrowLeftMini,
  ArrowRightMini,
  ArrowUpMini,
  DotsSix,
  PencilSquare,
  Trash,
} from "@medusajs/icons"
import { DropdownMenu, IconButton } from "@medusajs/ui"
import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import {
  branchAt,
  isSamePlace,
  nearestPlace,
  nextPlace,
  positionOf,
  rowsWith,
  stepOf,
  type Branch,
  type Row,
  type TreeMove,
  type TreePlace,
} from "../lib/draft/menu-tree"
import { insideList, placeInColumn } from "../lib/dragging"
import { useNextFocus } from "../lib/hooks/use-next-focus"
import { MenuAction } from "./menu-action"
import { isApple } from "./place-menu"
import { RowMenu } from "./row-menu"

const rowId = (key: string) => `sfs-menu-row-${key}`
const handleId = (key: string) => `sfs-menu-handle-${key}`
const editId = (key: string) => `sfs-menu-edit-${key}`

/** What opens an item, and has the focus again afterwards. */
export const itemEditButton = (key: string): HTMLElement | null =>
  document.getElementById(editId(key))

/** A click is not a drag, also when the hand is not quite still. */
const POINTER = { activationConstraint: { distance: 5 } }

/** Down to the list's edges, and to the sides as far as there are levels. */
const inTree: Modifier = (drag) => ({
  ...insideList(drag),
  x: Math.max(-SIDEWAYS, Math.min(drag.transform.x, SIDEWAYS)),
})
const SIDEWAYS = 96

type Drag = {
  key: string
  place: TreePlace
  /** The depth that was asked for, which the place may not have. */
  depth: number
  isByKeys: boolean
}

const MOVE_KEYS = "Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
const MOVES: Record<string, TreeMove | undefined> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowRight: "in",
  ArrowLeft: "out",
}

/**
 * The items of a menu as a tree, whose rows are dragged up, down and to the sides, by
 * mouse, by touch and by keyboard. The rows stay where they are during a drag, and a line
 * shows where the one that is dragged will be, with all that is below it.
 */
export const MenuTree = ({
  rows,
  nameOf,
  isOff = false,
  currentKey,
  onMove,
  onEdit,
  onRemove,
  children,
}: {
  rows: Row[]
  nameOf: (key: string) => string
  /** In a language, where the order is the original's. */
  isOff?: boolean
  /** Of the item that is open. */
  currentKey: string | undefined
  /** With all rows as they are then. */
  onMove: (rows: Row[], key: string) => void
  onEdit: (key: string) => void
  onRemove: (key: string) => void
  /** What a row shows of its item. */
  children: (row: Row) => ReactNode
}) => {
  const { t } = useTranslation()
  const hintId = useId()
  const list = useRef<HTMLOListElement>(null)
  const setNextFocus = useNextFocus()
  /** For a screen reader, which does not see an item move. */
  const [announcement, setAnnouncement] = useState("")
  const [drag, setDrag] = useState<Drag>()
  const sensors = useSensors(useSensor(PointerSensor, POINTER))

  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.menus.editor.items.${key}`, values)
  const tell = (key: string, moved: string, rows: Row[]) => {
    const { position, count, parent } = positionOf(rows, moved)
    setAnnouncement(
      text(key, {
        name: nameOf(moved),
        position,
        count,
        ...(parent !== undefined && {
          context: "under",
          parent: nameOf(parent),
        }),
      })
    )
  }

  const branch = drag && branchAt(rows, drag.key)
  const start = (key: string, isByKeys: boolean) => {
    const place = branchAt(rows, key)?.place
    if (place) {
      setDrag({ key, place, depth: place.depth, isByKeys })
      tell("pickedUp", key, rows)
    }
  }
  const dragTo = (place: TreePlace | undefined, depth: number) => {
    if (drag && branch && place) {
      setDrag({ ...drag, place, depth })
      if (!isSamePlace(place, drag.place)) {
        tell("over", drag.key, rowsWith(branch, place))
      }
      if (drag.isByKeys) {
        // The rows stay, so nothing else brings the line into sight.
        const row = isSamePlace(place, branch.place)
          ? drag.key
          : lineOf(branch, place).key
        document.getElementById(rowId(row))?.scrollIntoView({ block: "nearest" })
      }
    }
  }
  const moveTo = (key: string, place: TreePlace, focusId: string) => {
    const branch = branchAt(rows, key)
    if (!branch) {
      return
    }
    const moved = rowsWith(branch, place)
    onMove(moved, key)
    tell("moved", key, moved)
    setNextFocus(() => document.getElementById(focusId))
  }
  const cancel = () => {
    if (drag) {
      setDrag(undefined)
      setAnnouncement(text("putBack", { name: nameOf(drag.key) }))
    }
  }
  const drop = () => {
    if (!drag || !branch || isSamePlace(drag.place, branch.place)) {
      cancel()
      return
    }
    setDrag(undefined)
    moveTo(drag.key, drag.place, handleId(drag.key))
  }

  const onPointerMove = ({ active, delta }: DragMoveEvent) => {
    const now = active.rect.current.translated
    if (!branch || !now || !list.current) {
      return
    }
    // As they are now, because the page can have scrolled.
    const sides = branch.rest.map(({ item }) =>
      document.getElementById(rowId(item.key))?.getBoundingClientRect()
    )
    // It has a place among them, too.
    sides.splice(branch.place.index, 0, undefined)
    const index = placeInColumn(sides, branch.place.index, now)
    const step =
      parseFloat(getComputedStyle(list.current).getPropertyValue("--sfs-step")) ||
      32
    const depth = branch.place.depth + Math.round(delta.x / step)
    dragTo(nearestPlace(branch, { index, depth }), depth)
  }

  /** Space picks up, the arrows move, Space or Enter puts down, Escape puts back. */
  const onHandleKey = (key: string) => (event: KeyboardEvent) => {
    const { altKey, ctrlKey, metaKey, shiftKey, repeat } = event
    if (altKey || ctrlKey || metaKey || shiftKey) {
      return
    }
    if (!drag) {
      if (event.key === " " && !repeat) {
        event.preventDefault()
        start(key, true)
      }
      return
    }
    if (!drag.isByKeys || !branch) {
      return
    }
    const move = MOVES[event.key]
    if (event.key === " " || event.key === "Enter") {
      // A key that is held down repeats itself.
      if (!repeat) {
        drop()
      }
    } else if (event.key === "Escape") {
      cancel()
    } else if (move === "up" || move === "down") {
      const by = move === "up" ? -1 : 1
      dragTo(
        nextPlace(branch, drag.place.index, by, drag.depth),
        drag.depth
      )
    } else if (move) {
      const depth = drag.place.depth + (move === "in" ? 1 : -1)
      const place = nearestPlace(branch, { ...drag.place, depth })
      dragTo(place, place.depth)
    } else {
      return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  const isElsewhere = drag && branch && !isSamePlace(drag.place, branch.place)
  const lineAt = isElsewhere ? lineOf(branch, drag.place) : undefined

  return (
    <DndContext
      sensors={sensors}
      modifiers={[inTree]}
      accessibility={{ restoreFocus: false, container: nowhere }}
      onDragStart={({ active }) => {
        const key = String(active.id)
        // Not every browser does so by itself.
        document.getElementById(handleId(key))?.focus({ preventScroll: true })
        start(key, false)
      }}
      onDragMove={onPointerMove}
      onDragEnd={drop}
      onDragCancel={cancel}
    >
      <ol
        ref={list}
        // Without the numbers, a browser would not call it a list any more.
        role="list"
        aria-label={text("title")}
        className="sfs-menu-tree"
      >
        {rows.map((row) => {
          const { key } = row.item
          return (
            <TreeRow
              key={key}
              row={row}
              rows={rows}
              name={nameOf(key)}
              hintId={hintId}
              isOff={isOff}
              isCurrent={key === currentKey}
              isCarried={
                branch !== undefined &&
                branch.own.some(({ item }) => item.key === key)
              }
              line={lineAt?.key === key ? lineAt.side : undefined}
              lineDepth={drag?.place.depth ?? 0}
              onHandleKey={onHandleKey(key)}
              onHandleBlur={() => drag?.isByKeys && cancel()}
              onStep={(place, focusId) => moveTo(key, place, focusId)}
              onEdit={() => onEdit(key)}
              onRemove={() => onRemove(key)}
            >
              {children(row)}
            </TreeRow>
          )
        })}
      </ol>
      <span id={hintId} hidden>
        {text("how")}
      </span>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </DndContext>
  )
}

/** The line is below the row before the place, or above the first one. */
const lineOf = ({ rest }: Branch, { index }: TreePlace) => {
  const before = rest[index - 1]
  return before
    ? { key: before.item.key, side: "after" }
    : { key: rest[0]?.item.key ?? "", side: "before" }
}

// dnd-kit's own texts are in English. Ours are told by the tree.
const nowhere = document.createElement("div")

const ACTIONS = [
  { move: "up", icon: <ArrowUpMini />, label: "moveUp", key: "ArrowUp" },
  { move: "down", icon: <ArrowDownMini />, label: "moveDown", key: "ArrowDown" },
  { move: "in", icon: <ArrowRightMini />, label: "moveIn", key: "ArrowRight" },
  { move: "out", icon: <ArrowLeftMini />, label: "moveOut", key: "ArrowLeft" },
] as const

const TreeRow = ({
  row: { item, depth },
  rows,
  name,
  hintId,
  isOff,
  isCurrent,
  isCarried,
  line,
  lineDepth,
  onHandleKey,
  onHandleBlur,
  onStep,
  onEdit,
  onRemove,
  children,
}: {
  row: Row
  rows: Row[]
  name: string
  /** Of what tells how to drag. */
  hintId: string
  isOff: boolean
  isCurrent: boolean
  /** Whether it is dragged, by itself or with the one above it. */
  isCarried: boolean
  /** On which side the place is to which another one is dragged. */
  line: string | undefined
  lineDepth: number
  onHandleKey: (event: KeyboardEvent) => void
  onHandleBlur: () => void
  onStep: (place: TreePlace, focusId: string) => void
  onEdit: () => void
  onRemove: () => void
  children: ReactNode
}) => {
  const { t } = useTranslation()
  const { key } = item
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({
    id: key,
    disabled: isOff,
  })
  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.menus.editor.items.${key}`, values)
  const branch = branchAt(rows, key)
  const altKey = isApple ? "⌥" : "Alt"
  const labelOf = (label: string) =>
    label === "moveUp" || label === "moveDown"
      ? t(`storefrontStudio.editor.blocks.actions.${label}`, { altKey })
      : text(label, { altKey })
  const keysOf = (label: string) => labelOf(`${label}Keys`)

  return (
    <li
      id={rowId(key)}
      ref={setNodeRef}
      aria-level={depth + 1}
      className="sfs-menu-row border-t bg-ui-bg-base"
      style={
        {
          "--sfs-depth": depth,
          "--sfs-line-depth": lineDepth,
          transform: CSS.Translate.toString(transform),
        } as CSSProperties
      }
      data-current={isCurrent || undefined}
      data-dragged={isDragging || undefined}
      data-carried={isCarried || undefined}
      data-line={line}
      data-off={isOff || undefined}
      onKeyDownCapture={(event) => {
        const { altKey, ctrlKey, metaKey, shiftKey, target } = event
        const move = MOVES[event.key]
        if (
          isOff ||
          !move ||
          !branch ||
          !altKey ||
          ctrlKey ||
          metaKey ||
          shiftKey ||
          // The open menu is inside the row for React, but not in the document.
          !(target instanceof Element && event.currentTarget.contains(target))
        ) {
          return
        }
        // Or a menu's button would open it, and the browser would go back.
        event.preventDefault()
        event.stopPropagation()
        const place = stepOf(branch, move)
        if (typeof place !== "string") {
          onStep(place, target.id)
        }
      }}
    >
      {!isOff && (
        <button
          type="button"
          id={handleId(key)}
          className="sfs-handle text-ui-fg-muted rounded-md outline-hidden focus-visible:shadow-borders-focus"
          aria-label={t("storefrontStudio.editor.drag.handle", { name })}
          aria-describedby={hintId}
          aria-keyshortcuts={MOVE_KEYS}
          {...listeners}
          onKeyDown={onHandleKey}
          onBlur={onHandleBlur}
        >
          <DotsSix />
        </button>
      )}
      {children}
      <IconButton
        type="button"
        id={editId(key)}
        size="small"
        variant="transparent"
        className="shrink-0 text-ui-fg-muted"
        aria-label={text("edit", { name })}
        aria-keyshortcuts={isOff ? undefined : MOVE_KEYS}
        onClick={onEdit}
      >
        <PencilSquare />
      </IconButton>
      {!isOff && branch && (
        <RowMenu
          rowId={key}
          label={t("storefrontStudio.editor.blocks.actions.label", { name })}
        >
          {(afterwards) => (
            <>
              <MenuAction
                icon={<PencilSquare />}
                label={t("storefrontStudio.pages.actions.edit")}
                onSelect={afterwards(onEdit)}
              />
              <DropdownMenu.Separator />
              {ACTIONS.map(({ move, icon, label, key: arrow }) => {
                const place = stepOf(branch, move)
                const isReason = typeof place === "string"
                return (
                  <MenuAction
                    key={move}
                    icon={icon}
                    label={labelOf(label)}
                    reason={isReason ? text(`reasons.${place}`) : undefined}
                    shortcut={{ text: keysOf(label), keys: `Alt+${arrow}` }}
                    onSelect={afterwards(() => {
                      if (!isReason) {
                        onStep(place, handleId(key))
                      }
                    })}
                  />
                )
              })}
              <DropdownMenu.Separator />
              <MenuAction
                icon={<Trash />}
                label={t("storefrontStudio.editor.blocks.actions.remove")}
                isDangerous
                onSelect={afterwards(onRemove)}
              />
            </>
          )}
        </RowMenu>
      )}
    </li>
  )
}
