import { notFound, permanentRedirect } from "next/navigation"
import { decodedPart } from "../lib/address"
import { getSettings } from "../lib/content"
import { linksIn } from "../lib/languages"
import { metadataOf, pageMetadata } from "../lib/metadata"
import { movedOrMissing, type Query } from "../lib/moved"
import { getShop, getShops } from "../lib/shops"
import { alternatesOf, versionsAt } from "../lib/versions"
import { ShopContent } from "./shop-content"
import { SiteFrame } from "./site-frame"

type Props = {
  /** The parts of its address, as Next.js gives them. */
  slug: string[]
  /** The language, or `""` for the original. */
  locale: string
}

export const shopMetadata = async (props: Props) =>
  pageMetadata(await find(props), await getSettings(props.locale))

export async function ShopPage({
  query,
  ...props
}: Props & {
  /** What is after the `?` of the address. */
  query: Query
}) {
  const shop = await find(props)
  if (!shop) {
    const slug = decodedPart(props.slug.join("/"))
    return slug === null
      ? notFound()
      : await movedOrMissing(`/locations/${slug}`, props.locale, query)
  }
  // The originals are written in it, and have no language before their address.
  if (props.locale && shop.alternates[0]?.locale === props.locale) {
    permanentRedirect(`/locations/${shop.slug}`)
  }
  return <ShopContent shop={shop} locale={props.locale} />
}

async function find({ slug: parts, locale }: Props) {
  const slug = decodedPart(parts.join("/"))
  return slug === null ? null : await getShop(slug, locale)
}

const TITLE = "Our shops"

export async function shopsMetadata(locale: string) {
  const settings = await getSettings(locale)
  return metadataOf(
    { title: TITLE, description: "", image: null },
    settings,
    alternatesOf(await versionsAt("/locations", locale), locale)
  )
}

/** All shops that are live, each with a link to its page. */
export async function ShopsPage({ locale }: Pick<Props, "locale">) {
  const [shops, linkTo, versions] = await Promise.all([
    getShops(locale),
    linksIn(locale),
    versionsAt("/locations", locale),
  ])
  return (
    <SiteFrame locale={locale} languages={{ versions, locale }}>
      <main>
        <h1>{TITLE}</h1>
        <ul className="shops">
          {shops.map(({ id, title, slug, fields }) => (
            <li key={id}>
              <a href={linkTo(`/locations/${slug}`)}>{title}</a>
              <address className="lines">{fields.address}</address>
            </li>
          ))}
        </ul>
      </main>
    </SiteFrame>
  )
}
