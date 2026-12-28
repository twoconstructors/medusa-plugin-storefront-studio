import { EllipsisHorizontal } from "@medusajs/icons"
import { DropdownMenu, IconButton } from "@medusajs/ui"
import { useRef, type ReactNode } from "react"

/** To find the row again after a dialog, also when the list was loaded again. */
const actionsButtonId = (rowId: string) => `sfs-actions-${rowId}`

/** Whether the row is there to get the focus. */
export function focusRowMenu(rowId: string): boolean {
  const button = document.getElementById(actionsButtonId(rowId))
  button?.focus()
  return button !== null
}

/**
 * The menu of a list's row. Medusa's `ActionMenu` shows why an action is disabled
 * only to a mouse, and has no say in where the focus goes; here the reason is a
 * text.
 */
export const RowMenu = ({
  rowId,
  label,
  children,
}: {
  rowId: string
  label: string
  /**
   * Gets what an action is wrapped in that opens something, which it then does
   * after the menu is gone, so that the menu takes no focus from it.
   */
  children: (afterwards: (open: () => void) => () => void) => ReactNode
}) => {
  const next = useRef<() => void>(undefined)

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <IconButton
          id={actionsButtonId(rowId)}
          size="small"
          variant="transparent"
          aria-label={label}
        >
          <EllipsisHorizontal />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        className="sfs-dropdown"
        align="end"
        // Below the row, and a little to the left, as it was drawn.
        alignOffset={10}
        sideOffset={17}
        onCloseAutoFocus={(event) => {
          const open = next.current
          next.current = undefined
          if (open) {
            event.preventDefault()
            open()
          }
        }}
      >
        {children((open) => () => {
          next.current = open
        })}
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}
