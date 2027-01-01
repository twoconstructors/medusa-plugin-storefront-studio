import { cache } from "react"
import { getDescription } from "./content"
import { inOneLanguage } from "./one-language"
import { getProduct } from "./products"

/**
 * What the page of a product shows, all of it in one language. `null` when
 * visitors cannot see the product. Asked once for each request.
 */
export const getProductPage = cache(async (handle: string, locale: string) => {
  const found = await inOneLanguage(
    (language) => getProduct(handle, language),
    ({ id }, language) => getDescription(id, language),
    locale
  )
  return found && { ...found, product: found.record }
})
