import {
  ArrowDownMini,
  ArrowLeftMini,
  ArrowRightMini,
  ArrowUpMini,
  SquareTwoStack,
  Trash,
} from "@medusajs/icons"
import { DropdownMenu, IconButton } from "@medusajs/ui"
import {
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import { MenuAction } from "./menu-action"

export type PlaceAction = "duplicate" | "up" | "down" | "remove"

/** For the names of the keys. */
export const isApple = /mac|iphone|ipad/i.test(navigator.platform)

/** What `moveWithKeys` listens to, for `aria-keyshortcuts`. */
export const MOVE_KEYS = "Alt+ArrowUp Alt+ArrowDown"

/**
 * Moves a block or an item with Alt and the arrow keys, for `onKeyDownCapture` of
 * its bar. Only there: in a text, some systems use these keys for the cursor. The
 * element with `focusId` had the focus, and should have it again, so everything in
 * the bar that can have it needs an id.
 */
export const moveWithKeys =
  (onMove: (by: number, focusId: string) => void) =>
  (event: KeyboardEvent<HTMLElement>) => {
    const { altKey, ctrlKey, metaKey, shiftKey, target } = event
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key] as -1 | 1 | undefined
    if (
      !by ||
      !altKey ||
      ctrlKey ||
      metaKey ||
      shiftKey ||
      // The open menu is inside the bar for React, but not in the document.
      !(target instanceof Element && event.currentTarget.contains(target))
    ) {
      return
    }
    // Or the menu's button would open it.
    event.preventDefault()
    event.stopPropagation()
    onMove(by, target.id)
  }

/**
 * The menu of a block, an item or a chosen product in its list. All of them move,
 * and some do more.
 */
export const PlaceMenu = ({
  id,
  name,
  icon,
  trigger,
  canDuplicate = false,
  canRemove = false,
  isInLine = false,
  whyNotDuplicate,
  whyNotUp,
  whyNotDown,
  side,
  alignOffset,
  onAction,
  children,
}: {
  id: string
  name: string
  /** Of the button that opens it. */
  icon?: ReactNode
  /**
   * A button of its own look, in place of one with an icon. The menu opens when it
   * is clicked, so that its `onPointerDown` can prevent that it opens before.
   */
  trigger?: ReactElement
  canDuplicate?: boolean
  canRemove?: boolean
  /** Whether they stand beside each other, so that none is above another. */
  isInLine?: boolean
  whyNotDuplicate?: string
  /** Why it cannot be moved up, if it cannot. */
  whyNotUp: string | undefined
  whyNotDown: string | undefined
  side: "right" | "bottom"
  alignOffset?: number
  onAction: (action: PlaceAction) => void
  /** What it has besides, between moving and removing. */
  children?: ReactNode
}) => {
  const { t } = useTranslation()
  const [isOpen, setOpen] = useState(false)
  const chosen = useRef<PlaceAction>(undefined)
  const choose = (action: PlaceAction) => {
    chosen.current = action
  }
  const text = (key: string) =>
    t(`storefrontStudio.editor.blocks.actions.${key}`, {
      altKey: isApple ? "⌥" : "Alt",
    })

  return (
    <DropdownMenu open={isOpen} onOpenChange={setOpen}>
      <DropdownMenu.Trigger
        asChild
        id={id}
        onClick={trigger && (() => setOpen(true))}
        aria-label={t("storefrontStudio.editor.blocks.actions.label", {
          name,
        })}
        aria-keyshortcuts={MOVE_KEYS}
      >
        {trigger ?? (
          <IconButton
            type="button"
            size="small"
            variant="transparent"
            className="text-ui-fg-muted"
          >
            {icon}
          </IconButton>
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        className="sfs-dropdown"
        side={side}
        align="start"
        sideOffset={5}
        alignOffset={alignOffset}
        // Once the menu is gone, it cannot take the focus from what comes next.
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          document.getElementById(id)?.focus()
          const action = chosen.current
          chosen.current = undefined
          if (action) {
            onAction(action)
          }
        }}
      >
        {canDuplicate && (
          <MenuAction
            icon={<SquareTwoStack />}
            label={text("duplicate")}
            reason={whyNotDuplicate}
            onSelect={() => choose("duplicate")}
          />
        )}
        <MenuAction
          icon={isInLine ? <ArrowLeftMini /> : <ArrowUpMini />}
          label={text(isInLine ? "moveEarlier" : "moveUp")}
          reason={whyNotUp}
          shortcut={{ text: text("moveUpKeys"), keys: "Alt+ArrowUp" }}
          onSelect={() => choose("up")}
        />
        <MenuAction
          icon={isInLine ? <ArrowRightMini /> : <ArrowDownMini />}
          label={text(isInLine ? "moveLater" : "moveDown")}
          reason={whyNotDown}
          shortcut={{ text: text("moveDownKeys"), keys: "Alt+ArrowDown" }}
          onSelect={() => choose("down")}
        />
        {children && (
          <>
            <DropdownMenu.Separator />
            {children}
          </>
        )}
        {canRemove && (
          <>
            <DropdownMenu.Separator />
            <MenuAction
              icon={<Trash />}
              label={text("remove")}
              isDangerous
              onSelect={() => choose("remove")}
            />
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}
