import type {
  Entry,
  PageFields,
  PreviewEntry,
} from "medusa-storefront-studio-react"
import { cache } from "react"
import { medusaUrl, publishableKey } from "./settings"

export type Page = Entry<PageFields>
export type PreviewPage = PreviewEntry<PageFields>

/** Why there is nothing to preview. */
export type PreviewProblem = "refused" | "missing" | "failed"

/** `null` when there is none. Asked once for each request. */
export const getHomepage = cache(() => getLive("home"))

export const getPage = cache((slug: string) =>
  getLive(`entries/page/${encodeURIComponent(slug)}`)
)

async function getLive(path: string): Promise<Page | null> {
  const answer = await get(path)
  if (answer.status === 404) {
    return null
  }
  if (!answer.ok) {
    throw new Error(`Medusa answered ${answer.status} for ${path}`)
  }
  return (await answer.json()).entry
}

/**
 * What a header can hold without a change. Any other token is not one of the
 * server's, and `fetch` would repeat it in its error, which is logged.
 */
const SENDABLE = /^[\x21-\x7e]*$/

/** Never throws, so that the preview page stays connected to the editor. */
export async function getPreview(
  id: string,
  token: string,
  locale: string
): Promise<PreviewPage | PreviewProblem> {
  if (!SENDABLE.test(token)) {
    return "refused"
  }
  const query = locale &&`?${new URLSearchParams({ locale })}`
  try {
    const answer = await get(`preview/${encodeURIComponent(id)}${query}`, {
      "x-storefront-studio-preview-token": token,
    })
    if (answer.ok) {
      return (await answer.json()).entry
    }
    if (answer.status === 401) {
      return "refused"
    }
    if (answer.status === 404) {
      return "missing"
    }
    console.error(`Medusa answered ${answer.status} for a preview`)
  } catch (error) {
    console.error("The preview could not be loaded", error)
  }
  return "failed"
}

function get(path: string, headers?: Record<string, string>) {
  return fetch(new URL(`/store/content/${path}`, medusaUrl()), {
    headers: { "x-publishable-api-key": publishableKey(), ...headers },
    cache: "no-store",
  })
}
