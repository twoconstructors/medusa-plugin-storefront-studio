import { clx, DropdownMenu } from "@medusajs/ui"
import type { ReactNode } from "react"

/**
 * An action in a menu, which stays there with the reason when it is disabled. The
 * menu has the class `sfs-dropdown`, for the colours.
 */
export const MenuAction = ({
  icon,
  label,
  reason,
  shortcut,
  isDangerous = false,
  href,
  onSelect,
}: {
  icon: ReactNode
  label: string
  /** Why it cannot be used, if it cannot. */
  reason?: string
  /** The keys that do the same, as a text and as `aria-keyshortcuts` has them. */
  shortcut?: { text: string; keys: string }
  isDangerous?: boolean
  /** For one that is a link, which opens in a new tab. */
  href?: string
  onSelect?: () => void
}) => {
  const isLink = href !== undefined && reason === undefined
  const content = (
    <>
      {icon}
      <div className="flex flex-col">
        <span>{label}</span>
        {reason !== undefined && (
          <span
            className="txt-compact-xsmall text-ui-fg-muted"
            style={{ maxWidth: 220 }}
          >
            {reason}
          </span>
        )}
      </div>
      {shortcut && reason === undefined && (
        <DropdownMenu.Shortcut aria-hidden>
          {shortcut.text}
        </DropdownMenu.Shortcut>
      )}
    </>
  )
  return (
    <DropdownMenu.Item
      asChild={isLink}
      disabled={reason !== undefined}
      onSelect={onSelect}
      aria-keyshortcuts={shortcut?.keys}
      className={clx(
        "flex items-center gap-x-2",
        reason !== undefined
          ? "[&_svg]:text-ui-fg-disabled"
          : isDangerous && "sfs-error"
      )}
    >
      {isLink ? (
        <a href={href} target="_blank" rel="noreferrer">
          {content}
        </a>
      ) : (
        content
      )}
    </DropdownMenu.Item>
  )
}
