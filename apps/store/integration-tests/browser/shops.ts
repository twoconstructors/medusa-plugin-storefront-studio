/** What the tests of the store's own content type share: its shop locations. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"

export const SHOP = "shop_location"
export const SHOPS = `/storefront/content/${SHOP}`
export const SHOP_ADDRESS = new RegExp(`/app${SHOPS}/sfentry_\\w+$`)

type Post = (path: string, body: object) => Promise<any>

/** A shop with its required address, and gives back its id. */
export async function makeShop(
  post: Post,
  title: string,
  { isLive = false, ...more }: { isLive?: boolean } & Record<string, any> = {}
): Promise<string> {
  const { fields, ...rest } = more
  const { entry } = await post(ENTRIES, {
    type: SHOP,
    title,
    slug: title.toLowerCase(),
    fields: { address: "Brīvības iela 1", ...fields },
    ...rest,
  })
  if (isLive) {
    await post(`${ENTRIES}/${entry.id}/publish`, {
      revision: entry.draft.revision,
    })
  }
  return entry.id
}

/** Changes what the store says of its own content type, such as in another version of it. */
export const changeShopType = (page: Page, change: (type: any) => void) =>
  page.route("**/admin/content/definitions", async (route) => {
    const answer = await route.fetch()
    const json = await answer.json()
    const index = json.content_types.findIndex(
      ({ type }: { type: string }) => type === SHOP
    )
    change(json.content_types[index])
    json.content_types = json.content_types.filter(Boolean)
    await route.fulfill({ response: answer, json })
  })
