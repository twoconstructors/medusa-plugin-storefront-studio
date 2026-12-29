import type {
  SettingsFields,
  SocialLinkFields,
} from "medusa-storefront-studio-react"
import { mailLink, phoneLink } from "../lib/contact"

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

export function SiteFooter({ fields }: { fields: SettingsFields }) {
  const { footer_text, email, phone } = fields
  const socialLinks = fields.social_links.filter(({ fields }) => fields.link)
  if (!footer_text && !email && !phone && socialLinks.length === 0) {
    return null
  }
  return (
    <footer className="site-footer">
      {footer_text && <p>{footer_text}</p>}
      {(email || phone) && (
        <address>
          <Contact text={email} href={mailLink(email)} />
          <Contact text={phone} href={phoneLink(phone)} />
        </address>
      )}
      {socialLinks.length > 0 && (
        <ul>
          {socialLinks.map(({ id, fields }) => (
            <li key={id}>
              <a href={fields.link?.url}>{nameOf(fields)}</a>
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
