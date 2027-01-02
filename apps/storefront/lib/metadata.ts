import type {
  Entry,
  Image,
  PageFields,
  SettingsEntry,
} from "medusa-storefront-studio-react"
import type { Metadata } from "next"
import { alternatesOf, versionsOf } from "./versions"

/** What a page has of its own for the browser's tab and for a shared link. */
type OwnTexts = {
  title: string
  description: string
  /** The measures of a product's picture are not known. */
  image: (Pick<Image, "url" | "alt"> & Partial<Image>) | null
}

const NOTHING: OwnTexts = { title: "", description: "", image: null }

/** The site's default texts and image are for what a page does not have. */
export function metadataOf(
  own: OwnTexts | null,
  settings: SettingsEntry | null,
  alternates?: Metadata["alternates"]
): Metadata {
  const { title, description, image } = own ?? NOTHING
  const defaults = settings?.fields
  const shownTitle = title || defaults?.seo_title
  const shownImage = image ?? defaults?.seo_image
  return {
    // Without any, the one of `app/layout.tsx` stays, which `undefined` removes.
    ...(shownTitle && { title: shownTitle }),
    alternates,
    description: description || defaults?.seo_description || undefined,
    // Next.js adds the title and the description to it.
    openGraph: shownImage
      ? {
          images: {
            url: shownImage.url,
            alt: shownImage.alt || undefined,
            width: shownImage.width ?? undefined,
            height: shownImage.height ?? undefined,
          },
        }
      : undefined,
  }
}

/** Also of an entry of another type that has the same fields for search engines. */
export async function pageMetadata(
  page:
    | (Pick<Entry<PageFields>, "title" | "fields" | "locale"> &
        Parameters<typeof versionsOf>[0])
    | null,
  settings: SettingsEntry | null,
  /** Of the list that is on it. */
  listPage?: number
): Promise<Metadata> {
  if (!page) {
    return metadataOf(null, settings)
  }
  const { seo_title, seo_description, seo_image, hide_from_search } =
    page.fields
  return {
    ...metadataOf(
      {
        // Its own title comes before the site's.
        title: seo_title || page.title,
        description: seo_description,
        image: seo_image,
      },
      settings,
      alternatesOf(await versionsOf(page), page.locale ?? "", listPage)
    ),
    robots: hide_from_search ? { index: false } : undefined,
  }
}
