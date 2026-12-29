import type {
  Menu,
  SettingsFields,
  SocialLinkFields,
} from "medusa-storefront-studio-react"
import { mailLink, phoneLink } from "../lib/contact"
import type { LinkTo } from "../lib/languages"
import { hasItems, SiteMenu } from "./site-menu"

/** Without `other`, and without those that later versions of the plugin add. */
const NETWORKS: Partial<Record<string, string>> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  x: "X",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
}

type Props = {
  fields: SettingsFields | null
  menu: Menu | null
  linkTo: LinkTo
}

export function SiteFooter({ fields, menu, linkTo }: Props) {
  const { footer_text = "", email = "", phone = "", social_links = [] } =
    fields ?? {}
  const socialLinks = social_links.flatMap(({ id, fields }) =>
    fields.link ? [{ id, fields, url: linkTo(fields.link.url) }] : []
  )
  if (
    !hasItems(menu) &&
    !footer_text &&
    !email &&
    !phone &&
    socialLinks.length === 0
  ) {
    return null
  }
  return (
    <footer className="site-footer">
      {hasItems(menu) && (
        <SiteMenu menu={menu} label="More" linkTo={linkTo} />
      )}
      {footer_text && <p>{footer_text}</p>}
      {(email || phone) && (
        <address>
          <Contact text={email} href={mailLink(email)} />
          <Contact text={phone} href={phoneLink(phone)} />
        </address>
      )}
      {socialLinks.length > 0 && (
        <ul className="social-links">
          {socialLinks.map(({ id, fields, url }) => (
            <li key={id}>
              <a href={url}>{nameOf(fields)}</a>
            </li>
          ))}
        </ul>
      )}
    </footer>
  )
}

function Contact({ text, href }: { text: string; href: string | null }) {
  return text && (href ? <a href={href}>{text}</a> : <span>{text}</span>)
}

/** The site's own name for a network that has none here, such as "example.com". */
function nameOf({ network, link }: SocialLinkFields): string {
  const url = link?.url ?? ""
  const host = URL.canParse(url) ? new URL(url).hostname : ""
  return NETWORKS[network] ?? (host.replace(/^www\./, "") || url)
}
