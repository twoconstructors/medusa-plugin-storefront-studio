import { medusaUrl, publishableKey } from "./settings"

/** Asks Medusa's Store API. `path` is what comes after `/store/`. */
export function getFromStore(path: string, headers?: Record<string, string>) {
  return fetch(new URL(`/store/${path}`, medusaUrl()), {
    headers: { "x-publishable-api-key": publishableKey(), ...headers },
    cache: "no-store",
  })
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

/**
 * The store's own code for the language that an address names, or `""` for the
 * original. Medusa has to be asked: it goes on serving the translations of a
 * language that the store has removed, while the plugin answers in the original.
 */
export async function languageOf(asked: string): Promise<string> {
  if (!asked) {
    return ""
  }
  const { locales }: { locales: { code: string }[] } = await getJson("locales")
  const isAsked = (code: string) => code.toLowerCase() === asked.toLowerCase()
  return locales.find(({ code }) => isAsked(code))?.code ?? ""
}
