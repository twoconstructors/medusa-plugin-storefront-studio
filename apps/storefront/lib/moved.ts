import { notFound, permanentRedirect } from "next/navigation"
import { getRedirect } from "./content"
import { languageAt, linksIn } from "./languages"

/**
 * For an address without an entry: sends the visitor to where the entry of this type
 * is now that had it before, or says that there is nothing.
 */
export async function movedOrMissing(
  type: string,
  slug: string,
  locale: string
): Promise<never> {
  const url = slug === "" ? null : await getRedirect(type, slug, locale)
  // No page can be opened at an address that starts like a language, such as
  // `de/team`: a visitor could be sent around in circles.
  if (url === null || (await languageAt(url.split("/")[1])) !== null) {
    notFound()
  }
  permanentRedirect((await linksIn(locale))(url))
}
