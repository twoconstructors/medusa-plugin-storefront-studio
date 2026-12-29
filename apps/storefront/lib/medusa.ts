import { medusaUrl, publishableKey } from "./settings"

/** Asks Medusa's Store API. `path` is what comes after `/store/`. */
export function getFromStore(path: string, headers?: Record<string, string>) {
  return fetch(new URL(`/store/${path}`, medusaUrl()), {
    headers: { "x-publishable-api-key": publishableKey(), ...headers },
    cache: "no-store",
  })
}

export async function getJson(path: string) {
  const answer = await getFromStore(path)
  if (!answer.ok) {
    throw new Error(`Medusa answered ${answer.status} for ${path}`)
  }
  return await answer.json()
}
