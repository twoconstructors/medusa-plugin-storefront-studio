import type { Menu, MenuItem } from "medusa-storefront-studio-react"
import type { LinkTo } from "../lib/languages"

type Props = {
  menu: Menu
  /** For who cannot see where on the page it is. */
  label: string
  linkTo: LinkTo
}

/** The tree of a menu, as lists in lists. */
export function SiteMenu({ menu, label, linkTo }: Props) {
  return (
    <nav className="site-menu" aria-label={label}>
      <Items items={menu.items} linkTo={linkTo} />
    </nav>
  )
}

function Items({ items, linkTo }: { items: MenuItem[]; linkTo: LinkTo }) {
  return (
    <ul>
      {items.map(({ id, label, link, children }) => (
        <li key={id}>
          {link ? (
            <a href={linkTo(link.url)}>{label}</a>
          ) : (
            <span>{label}</span>
          )}
          {children.length > 0 && <Items items={children} linkTo={linkTo} />}
        </li>
      ))}
    </ul>
  )
}

/** A menu can be there without anything that a visitor can see now. */
export const hasItems = (menu: Menu | null): menu is Menu =>
  menu !== null && menu.items.length > 0
