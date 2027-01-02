import { phoneLink } from "../lib/contact"
import { dayText } from "../lib/day"
import type { PreviewShop, Shop } from "../lib/shops"
import { versionsOf } from "../lib/versions"
import { Blocks } from "./blocks"
import { SiteFrame } from "./site-frame"

type Props = {
  shop: Shop | PreviewShop
  /** The language that the visitor is in, or `""` for the original. */
  locale: string
  isPreview?: boolean
}

/** The same for a live shop and a preview, so that they never differ. */
export async function ShopContent({ shop, locale, isPreview = false }: Props) {
  const { address, phone, photo, summary, opened_on, hours } = shop.fields
  const call = phoneLink(phone)
  return (
    <SiteFrame
      locale={locale}
      languages={{ versions: await versionsOf(shop), locale }}
    >
      <main>
        <article className="shop">
          <h1>{shop.title}</h1>
          {summary && <p className="lines">{summary}</p>}
          {photo && (
            <img
              src={photo.url}
              alt={photo.alt}
              // The browser keeps the place free, so the page does not jump.
              width={photo.width ?? undefined}
              height={photo.height ?? undefined}
            />
          )}
          <address className="lines">{address}</address>
          {phone && (
            <p>{call ? <a href={call}>{phone}</a> : phone}</p>
          )}
          {hours.length > 0 && (
            <dl>
              {hours.map(({ id, fields }) => (
                <div key={id}>
                  <dt>{fields.days}</dt>
                  <dd>{fields.hours}</dd>
                </div>
              ))}
            </dl>
          )}
          {opened_on && (
            <p>
              Open since{" "}
              <time dateTime={opened_on}>{dayText(opened_on, locale)}</time>
            </p>
          )}
        </article>
        <Blocks entry={shop} locale={locale} isPreview={isPreview} />
      </main>
    </SiteFrame>
  )
}
