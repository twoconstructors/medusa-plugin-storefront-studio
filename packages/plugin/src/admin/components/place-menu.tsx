import {
  ArrowDownMini,
  ArrowUpMini,
  SquareTwoStack,
  Trash,
} from "@medusajs/icons"
import { DropdownMenu, IconButton } from "@medusajs/ui"
import { useRef, type KeyboardEvent, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { MenuAction } from "./menu-action"

export type PlaceAction = "duplicate" | "up" | "down" | "remove"

const isApple = /mac|iphone|ipad/i.test(navigator.platform)

/** What `moveWithKeys` listens to, for `aria-keyshortcuts`. */
export const MOVE_KEYS = "Alt+ArrowUp Alt+ArrowDown"

/**
 * Moves a block or an item with Alt and the arrow keys, for `onKeyDownCapture` of
 * its bar. Only there: in a text, some systems use these keys for the cursor. The
 * element with `focusId` had the focus, and should have it again, so everything in
 * the bar that can have it needs an id.
 */
export const moveWithKeys =
  (onMove: (by: -1 | 1, focusId: string) => void) =>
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

/** The menu of a block or an item in its list. Both move, and a block does more. */
export const PlaceMenu = ({
  id,
  name,
  icon,
  hasAll = false,
  whyNotUp,
  whyNotDown,
  side,
  alignOffset,
  onAction,
}: {
  id: string
  name: string
  icon: ReactNode
  /** Whether it also duplicates and removes. */
  hasAll?: boolean
  /** Why it cannot be moved up, if it cannot. */
  whyNotUp: string | undefined
  whyNotDown: string | undefined
  side: "right" | "bottom"
  alignOffset?: number
  onAction: (action: PlaceAction) => void
}) => {
  const { t } = useTranslation()
  const chosen = useRef<PlaceAction>(undefined)
  const choose = (action: PlaceAction) => () => {
    chosen.current = action
  }
  const text = (key: string) =>
    t(`storefrontStudio.editor.blocks.actions.${key}`, {
      altKey: isApple ? "⌥" : "Alt",
    })

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <IconButton
          id={id}
          type="button"
          size="small"
          variant="transparent"
          className="text-ui-fg-muted"
          aria-label={t("storefrontStudio.editor.blocks.actions.label", {
            name,
          })}
          aria-keyshortcuts={MOVE_KEYS}
        >
          {icon}
        </IconButton>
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
        {hasAll && (
          <MenuAction
            icon={<SquareTwoStack />}
            label={text("duplicate")}
            onSelect={choose("duplicate")}
          />
        )}
        <MenuAction
          icon={<ArrowUpMini />}
          label={text("moveUp")}
          reason={whyNotUp}
          shortcut={{ text: text("moveUpKeys"), keys: "Alt+ArrowUp" }}
          onSelect={choose("up")}
        />
        <MenuAction
          icon={<ArrowDownMini />}
          label={text("moveDown")}
          reason={whyNotDown}
          shortcut={{ text: text("moveDownKeys"), keys: "Alt+ArrowDown" }}
          onSelect={choose("down")}
        />
        {hasAll && (
          <>
            <DropdownMenu.Separator />
            <MenuAction
              icon={<Trash />}
              label={text("remove")}
              isDangerous
              onSelect={choose("remove")}
            />
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}
