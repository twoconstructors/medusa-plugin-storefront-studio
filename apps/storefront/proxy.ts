import { NextResponse, type NextRequest } from "next/server"
import { codeAt, isLikeALanguage, ORIGINAL } from "./lib/language-codes"
import { medusa } from "./lib/medusa"
import { adminUrl, revalidateSecret } from "./lib/settings"

export const config = {
  // All but what Next.js makes itself and the store's call. Add what is in your
  // `public` folder, such as `|favicon.ico`.
  matcher: "/((?!_next/|api/revalidate$).*)",
}

/**
 * Takes the language off an address and gives it to the routes as `[locale]`, so
 * that each is there once: `/lv/blog` is `app/[locale]/blog` with `lv-LV`, and
 * `/blog` is the same with `original`. The visitor sees no other address.
 */
export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone()
  if (url.pathname === "/preview") {
    return preview(url)
  }
  const [, first, rest] = /^\/([^/]*)(.*)$/.exec(url.pathname) ?? ["", "", ""]
  const locale = isLikeALanguage(first) ? await languageOf(first) : null
  url.pathname =
    locale === null ? `/${ORIGINAL}${url.pathname}` : `/${locale}${rest}`
  return NextResponse.rewrite(url, {
    // No other site can show a page in a frame, and have a visitor click in it.
    headers: { "content-security-policy": "frame-ancestors 'self'" },
  })
}

/**
 * The preview page, with the language that the editor asks for in its route, where
 * the layout finds it. Next.js itself answers a page that it renders for each
 * request with `no-store`.
 */
function preview(url: NextRequest["nextUrl"]) {
  const locale = url.searchParams.get("locale") ?? ""
  url.pathname = `/preview/${/^[\w-]+$/.test(locale) ? locale : ORIGINAL}`
  return NextResponse.rewrite(url, {
    headers: {
      // Only Medusa's admin can show it in a frame.
      "content-security-policy": `frame-ancestors ${new URL(adminUrl()).origin}`,
      // The address has the token.
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
    },
  })
}

/*
 * The cache of Next.js does not work here, so the languages are kept in memory, as
 * Medusa's own storefront does with its regions.
 */

/** In milliseconds. */
const MAX_AGE = 60_000
/** For an address such as `/faq`, which can be a language that the store has just got. */
const MAX_AGE_OF_UNKNOWN = 5_000
/** A visitor waits for it. */
const TIMEOUT = 5_000

let kept: { codes: string[]; askedAt: number } | undefined

async function languageOf(part: string): Promise<string | null> {
  const age = kept ? Date.now() - kept.askedAt : Infinity
  const found = kept ? codeAt(part, kept.codes) : null
  // Without the secret, this storefront keeps nothing for longer than a request.
  if (
    revalidateSecret() &&
    age < (found === null ? MAX_AGE_OF_UNKNOWN : MAX_AGE)
  ) {
    return found
  }
  return codeAt(part, await askForCodes())
}

/** The last ones when Medusa does not answer, or none. */
async function askForCodes(): Promise<string[]> {
  let codes = kept?.codes ?? []
  try {
    const { locales } = await medusa().client.fetch<{
      locales: { code: string }[]
    }>("/store/locales", { signal: AbortSignal.timeout(TIMEOUT) })
    codes = locales.map(({ code }) => code)
  } catch (error) {
    console.error("The languages of the store could not be loaded", error)
  }
  kept = { codes, askedAt: Date.now() }
  return codes
}
