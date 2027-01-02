import { notFound, permanentRedirect } from "next/navigation"
import { content } from "./content"
import { languageAt, linksIn, prefixOf } from "./languages"

/** What is after the `?` of an address, as Next.js gives it to a page. */
export type Query = Record<string, string | string[] | undefined>

/** More than that is no old address, and could be too much for one request. */
const MAX_LENGTH = 4000

/** So many redirects after each other are as bad as a circle. */
const MAX_STEPS = 10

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
  const whole =
    (await prefixOf(locale)) +
    path.split("/").map(encodeURIComponent).join("/")
  const asked = whole + textOfQuery(query)
  const start = asked.length > MAX_LENGTH ? whole : asked
  const to = await nextOf(start)
  if (to === null || (await isCircle(start, to))) {
    notFound()
  }
  permanentRedirect(to)
}

/** Where the store sends a visitor of this address of the storefront. */
async function nextOf(address: string): Promise<string | null> {
  const [, first, rest] = /^\/([^/?]*)(.*)$/.exec(address) ?? []
  const locale = first === undefined ? null : await languageAt(first)
  if (locale !== null) {
    // A redirect can be from the whole address, as an old website had it. What an
    // editor typed for it is a whole address too.
    const redirect = await content.getRedirect(address, { locale })
    if (redirect) {
      const { url, is_typed } = redirect
      return is_typed ? url : (await linksIn(locale))(url)
    }
  }
  const redirect = await content.getRedirect(
    locale === null ? address : rest.startsWith("/") ? rest : `/${rest}`,
    { locale }
  )
  return redirect && (await linksIn(locale ?? ""))(redirect.url)
}

/**
 * Whether the visitor would come back to an address. The store refuses circles, but
 * does not know the languages in the addresses of this storefront.
 */
async function isCircle(start: string, to: string): Promise<boolean> {
  const seen = new Set([start])
  let next: string | null = to
  while (next?.startsWith("/")) {
    const [address] = next.split("#")
    if (seen.has(address) || seen.size > MAX_STEPS) {
      return true
    }
    seen.add(address)
    next = await nextOf(address)
  }
  return false
}

function textOfQuery(query: Query): string {
  const parameters = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      [value ?? []].flat().map((one) => [name, one])
    )
  )
  return parameters.size > 0 ? `?${parameters}` : ""
}
