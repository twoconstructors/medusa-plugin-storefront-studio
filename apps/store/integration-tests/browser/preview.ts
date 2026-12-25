/** What the tests of the storefront's preview share. */
import {
  createPreviewToken,
  derivePreviewKey,
} from "medusa-plugin-storefront-studio/api/utils/preview-token"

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
