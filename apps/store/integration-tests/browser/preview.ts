/** What the tests of the storefront and its preview share. */
import type { Page } from "@playwright/test"
import {
  createPreviewToken,
  derivePreviewKey,
} from "medusa-plugin-storefront-studio/api/utils/preview-token"

export type Storefront = {
  name: string
  url: string
  sales_channel_ids: string[] | null
  preview_path: string
  /** Only the tests of products need another one than the default. */
  product_path?: string
  paths?: Record<string, string>
}

/** Another option than the one that the test store has. */
export const setStorefronts = (page: Page, ...options: Storefront[]) => {
  const storefronts = options.map((storefront) => ({
    page_path: "/:slug",
    product_path: "/products/:handle",
    paths: {
      collection: "/collections/:handle",
      category: "/categories/:handle",
    },
    ...storefront,
  }))
  return page.route("**/admin/content/storefronts", (route) =>
    route.fulfill({ json: { storefronts } })
  )
}

const LIFETIME = 15 * 60 * 1000

/** What the server would have given, so that it is valid for only so long now. */
export function tokenFor(entry_id: string, validFor: number): string {
  const { now } = Date
  Date.now = () => now() - LIFETIME + validFor
  try {
    const key = derivePreviewKey(process.env.JWT_SECRET!)
    return createPreviewToken(key, { entry_id, version: null }).token
  } finally {
    Date.now = now
  }
}

/** One that ran out long ago. */
export const expiredToken = (entry_id: string) =>
  tokenFor(entry_id, -LIFETIME)

/** The storefront's preview page, as the editor opens it. */
export const previewAddress = (query: {
  type: string
  id: string
  token: string
  locale?: string
}) =>
  `${process.env.BROWSER_TEST_STOREFRONT_URL}/preview?${new URLSearchParams(query)}`

export const hero = (heading: string, fields: object = {}) => ({
  type: "hero",
  fields: { heading, ...fields },
})

export const textBlock = (...content: object[]) => ({
  type: "rich_text",
  fields: { content: JSON.stringify({ type: "doc", content }) },
})

export const paragraph = (text: string, ...marks: object[]) => ({
  type: "paragraph",
  content: [{ type: "text", text, ...(marks.length > 0 && { marks }) }],
})

/** A text that is much longer than any screen. */
export const longText = () =>
  textBlock(...Array.from({ length: 60 }, (_, n) => paragraph(`Line ${n}`)))
