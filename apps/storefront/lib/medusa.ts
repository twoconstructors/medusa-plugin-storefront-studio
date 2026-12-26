import { medusaUrl, publishableKey } from "./settings"

/** Asks Medusa's Store API. `path` is what comes after `/store/`. */
export function getFromStore(path: string, headers?: Record<string, string>) {
  return fetch(new URL(`/store/${path}`, medusaUrl()), {
    headers: { "x-publishable-api-key": publishableKey(), ...headers },
    cache: "no-store",
  })
}
