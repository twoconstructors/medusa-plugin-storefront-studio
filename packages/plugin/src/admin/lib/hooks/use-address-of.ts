import { useDefinitions } from "../api/entries"
import { pathAt } from "../storefronts"

/**
 * For the address of an entry of the type without that of a storefront, such as
 * "/locations/riga". Each storefront can have a path of its own for a page, so that
 * one has only what the page itself says.
 */
export function useAddressOf(type: string): (slug: string) => string {
  const { data } = useDefinitions()
  const path = data?.content_types.find((known) => known.type === type)?.path
  return (slug) => pathAt(path ?? "/:slug", slug)
}
