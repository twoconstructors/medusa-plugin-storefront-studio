import { createHash, timingSafeEqual } from "node:crypto"
import { revalidateTag } from "next/cache"
import { CONTENT_TAG } from "../../../lib/medusa"
import { revalidateSecret } from "../../../lib/settings"

/**
 * The store calls it when content has changed, from its subscriber
 * `refresh-storefront.ts`. Each page is then made of new answers on its next visit.
 */
export function POST(request: Request) {
  const secret = revalidateSecret()
  if (!secret) {
    return new Response("This storefront does not cache.", { status: 404 })
  }
  const sent = request.headers.get("authorization") ?? ""
  if (!isSame(sent, `Bearer ${secret}`)) {
    return new Response("The secret is wrong.", { status: 401 })
  }
  // At once, and not after one more visitor has seen the old content.
  revalidateTag(CONTENT_TAG, { expire: 0 })
  return new Response(null, { status: 204 })
}

/** Takes as long for a text that is nearly right as for any other. */
const isSame = (one: string, other: string) =>
  timingSafeEqual(digest(one), digest(other))

const digest = (text: string) => createHash("sha256").update(text).digest()
