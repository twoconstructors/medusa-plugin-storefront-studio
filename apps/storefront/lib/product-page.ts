import { cache } from "react"
import { getDescription } from "./content"
import { languageOf } from "./medusa"
import { getProduct } from "./products"

/**
 * What the page of a product shows, all of it in one language, which is
 * `locale`. `null` when visitors cannot see the product. Asked once for each
 * request.
 */
export const getProductPage = cache(async (handle: string, asked: string) => {
  const locale = await languageOf(asked)
  const product = await getProduct(handle, locale)
  if (!product) {
    return null
  }
  const entry = await getDescription(product.id, locale)
  if (!entry || (entry.locale ?? "") === locale) {
    return { product, entry, locale }
  }
  // The plugin answers in the original for the language that the originals are
  // written in, but Medusa can have a translation of the product for it.
  const itsLocale = entry.locale ?? ""
  const inItsLanguage = await getProduct(handle, itsLocale)
  return inItsLanguage && { product: inItsLanguage, entry, locale: itsLocale }
})
