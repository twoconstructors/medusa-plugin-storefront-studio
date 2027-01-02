import Medusa from "@medusajs/js-sdk"
import type { StoreClient } from "medusa-storefront-studio-react"
import { medusaUrl, publishableKey, revalidateSecret } from "./settings"

let sdk: Medusa | undefined

/** Medusa's own SDK. Made when it is used, so that a build needs no store. */
export const medusa = (): Medusa =>
  (sdk ??= new Medusa({
    baseUrl: medusaUrl(),
    publishableKey: publishableKey(),
  }))

/** On every cached answer. `../app/api/revalidate/route.ts` drops all that have it. */
export const CONTENT_TAG = "content"

/** In seconds. For a change that this storefront was never told of. */
const AN_HOUR = 60 * 60

/**
 * As `medusa().client`, but asks Medusa only once for the same path, until the store
 * says that content has changed, or for `maxAge` seconds. Without a secret it cannot
 * say so, and nothing is cached. Next.js keeps only an answer with the status 200.
 */
export const cachedClient = (maxAge = AN_HOUR): StoreClient => ({
  async fetch<Answer>(...[path, request]: Parameters<StoreClient["fetch"]>) {
    const { client } = medusa()
    const askNow = () =>
      client.fetch<Answer>(path, { ...request, cache: "no-store" })
    if (!revalidateSecret()) {
      return await askNow()
    }
    const answer = await client.fetch<Response>(path, {
      ...request,
      // The SDK then gives back the whole answer, and not only its JSON.
      headers: { ...request?.headers, accept: "*/*" },
      next: { tags: [CONTENT_TAG], revalidate: maxAge },
    })
    // Next.js shows an old copy once more while it asks for a new one, and goes on
    // with it when that is a 404: a page that is offline would stay.
    return isOlder(answer, maxAge) ? await askNow() : await answer.json()
  },
})

/** By the time at which Medusa sent it, which is kept with it. */
function isOlder({ headers }: Response, maxAge: number): boolean {
  const sentAt = Date.parse(headers.get("date") ?? "")
  return Date.now() - sentAt > maxAge * 1000
}

/**
 * Sends JSON to Medusa's Store API, and gives up after `timeout` milliseconds. Not
 * with the SDK, whose error leaves out the `errors` of an answer, which say what is
 * wrong with each field of a form.
 */
export function postToStore(path: string, body: object, timeout: number) {
  return fetch(new URL(`/store/${path}`, medusaUrl()), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": publishableKey(),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  })
}
