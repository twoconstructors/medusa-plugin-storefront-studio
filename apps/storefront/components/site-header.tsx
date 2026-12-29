import type { SettingsFields } from "medusa-storefront-studio-react"

export function SiteHeader({ fields }: { fields: SettingsFields }) {
  const { announcement, logo, site_name } = fields
  return (
    <>
      {announcement && <p className="announcement">{announcement}</p>}
      {(logo || site_name) && (
        <header className="site-header">
          <a href="/">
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
        </header>
      )}
    </>
  )
}
