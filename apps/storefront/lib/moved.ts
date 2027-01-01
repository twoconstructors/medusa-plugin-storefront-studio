import { notFound, permanentRedirect } from "next/navigation"
import { getRedirect } from "./content"
import { languageAt, linksIn, prefixOf } from "./languages"

/** What is after the `?` of an address, as Next.js gives it to a page. */
export type Query = Record<string, string | string[] | undefined>

/**
 * For an address at which there is nothing: sends the visitor to where the store
 * says, or says that there is nothing. `path` is decoded, and without the language
 * before it.
 */
export async function movedOrMissing(
  path: string,
  locale: string,
  query: Query
): Promise<never> {
  const asked =
    path.split("/").map(encodeURIComponent).join("/") + textOfQuery(query)
  const prefix = await prefixOf(locale)
  if (prefix !== "") {
    // A redirect can be from the whole address, as an old website had it. What an
    // editor typed for it is a whole address too.
    await follow(prefix + asked, locale, (url) => url)
  }
  await follow(asked, locale, await linksIn(locale))
  notFound()
}

async function follow(
  address: string,
  locale: string,
  typedTo: (url: string) => string
): Promise<void> {
  const redirect = await getRedirect(address, locale)
  if (redirect === null) {
    return
  }
  const { url, is_typed } = redirect
  if (is_typed) {
    permanentRedirect(typedTo(url))
  }
  // No page can be opened at an address that starts like a language, such as
  // `de/team`: a visitor could be sent around in circles.
  if ((await languageAt(url.split("/")[1])) === null) {
    permanentRedirect((await linksIn(locale))(url))
  }
}

function textOfQuery(query: Query): string {
  const parameters = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      [value ?? []].flat().map((one) => [name, one])
    )
  )
  return parameters.size > 0 ? `?${parameters}` : ""
}
