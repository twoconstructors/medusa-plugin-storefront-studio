import type { Menu, SettingsFields } from "medusa-storefront-studio-react"
import type { LinkTo } from "../lib/languages"
import { hasItems, SiteMenu } from "./site-menu"

type Props = {
  fields: SettingsFields | null
  menu: Menu | null
  linkTo: LinkTo
}

export function SiteHeader({ fields, menu, linkTo }: Props) {
  const { announcement, logo, site_name } = fields ?? {}
  const hasName = Boolean(logo || site_name)
  return (
    <>
      {announcement && <p className="announcement">{announcement}</p>}
      {(hasName || hasItems(menu)) && (
        <header className="site-header">
          {hasName && (
            <a className="site-name" href={linkTo("/")}>
              {logo ? (
                <img
                  src={logo.url}
                  // The link needs a name.
                  alt={logo.alt || site_name}
                  // The browser keeps the place free, so the page does not jump.
                  width={logo.width ?? undefined}
                  height={logo.height ?? undefined}
                />
              ) : (
                site_name
              )}
            </a>
          )}
          {hasItems(menu) && (
            <SiteMenu menu={menu} label="Main" linkTo={linkTo} />
          )}
        </header>
      )}
    </>
  )
}
