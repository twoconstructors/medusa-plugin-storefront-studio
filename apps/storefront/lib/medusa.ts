import { medusaUrl, publishableKey, revalidateSecret } from "./settings"

/** Asks Medusa's Store API. `path` is what comes after `/store/`. */
export function getFromStore(path: string, headers?: Record<string, string>) {
  return fetch(new URL(`/store/${path}`, medusaUrl()), {
    headers: { "x-publishable-api-key": publishableKey(), ...headers },
    cache: "no-store",
  })
}

/** On every cached answer. `../app/api/revalidate/route.ts` drops all that have it. */
export const CONTENT_TAG = "content"

/** In seconds. For a change that this storefront was never told of. */
const MAX_AGE = 60 * 60

/**
 * As `getFromStore`, but asks Medusa only once for the same path, until the store
 * says that content has changed. Without a secret it cannot say so, and nothing is
 * cached. Next.js keeps only an answer with the status 200.
 */
export async function getCachedFromStore(path: string): Promise<Response> {
  if (!revalidateSecret()) {
    return getFromStore(path)
  }
  const answer = await fetch(new URL(`/store/${path}`, medusaUrl()), {
    headers: { "x-publishable-api-key": publishableKey() },
    next: { tags: [CONTENT_TAG], revalidate: MAX_AGE },
  })
  // Next.js shows an old copy once more while it asks for a new one, and goes on
  // with it when that is a 404: a page that is offline would stay.
  return isTooOld(answer) ? getFromStore(path) : answer
}

/** By the time at which Medusa sent it, which is kept with it. */
function isTooOld({ headers }: Response): boolean {
  const sentAt = Date.parse(headers.get("date") ?? "")
  return Date.now() - sentAt > MAX_AGE * 1000
}

/** Sends JSON to Medusa's Store API, and gives up after `timeout` milliseconds. */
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

export async function getJson(path: string) {
  const answer = await getFromStore(path)
  if (!answer.ok) {
    throw new Error(`Medusa answered ${answer.status} for ${path}`)
  }
  return await answer.json()
}
