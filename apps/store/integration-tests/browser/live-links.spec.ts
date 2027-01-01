/** "Open page" after a publish, and "Open live page" in the list's menu. */
import { toast } from "@medusajs/ui"
import type { Page } from "@playwright/test"
import {
  button,
  close,
  editor,
  ENTRIES,
  expectLive,
  field,
  liveMessage,
  PATH,
  progress,
  publishPage,
} from "./editor"
import { setStorefronts, type Storefront } from "./preview"
import { expect, openAdmin, PHONE, test as base } from "./test"

/** Before Medusa 2.24.2, the message is Medusa's own, which has no disabled button. */
const hasOwnLooks = "custom" in toast

const site = (
  name: string,
  sales_channel_ids: string[] | null = null
): Storefront => ({
  name,
  // Nothing has to answer there.
  url: `http://localhost:9/${name.toLowerCase()}`,
  sales_channel_ids,
  preview_path: "/preview",
})

const test = base.extend<{
  createChannel: (name: string) => Promise<string>
  /** Creates a page called About at `/about`, and gives back its id. */
  create: (draft?: object) => Promise<string>
  publish: (id: string, revision?: number) => Promise<void>
}>({
  createChannel: async ({ post }, use) => {
    await use(
      async (name) =>
        (await post("/admin/sales-channels", { name })).sales_channel.id
    )
  },
  create: async ({ post }, use) => {
    await use(async (draft) => {
      const about = { type: "page", title: "About", slug: "about" }
      return (await post(ENTRIES, { ...about, ...draft })).entry.id
    })
  },
  publish: async ({ post }, use) => {
    await use(async (id, revision = 1) => {
      await post(`${ENTRIES}/${id}/publish`, { revision })
    })
  },
})

const item = (page: Page) =>
  page.getByRole("menuitem", { name: "Open live page" })

/** Opens the menu of the only page in the list. */
const openMenu = (page: Page) =>
  page.getByRole("button", { name: /^Actions for / }).click()

test("the list leads to the live address in the live channels, not the draft's", async ({
  page,
  post,
  createChannel,
  create,
  publish,
}) => {
  const [shop, outlet] = [
    await createChannel("Shop"),
    await createChannel("Outlet"),
  ]
  await setStorefronts(page, site("Shop", [shop]), site("Outlet", [outlet]))
  const id = await create({ sales_channel_ids: [outlet] })
  await publish(id)
  const change = { title: "About", slug: "about-us", sales_channel_ids: [shop] }
  await post(`${ENTRIES}/${id}`, { revision: 1, ...change })
  await openAdmin(page, PATH)

  await openMenu(page)
  await expect(item(page)).toHaveAttribute("href", `${site("Outlet").url}/about`)
  await page.keyboard.press("Escape")

  await publish(id, 2)
  await page.reload()
  await openMenu(page)
  await expect(item(page)).toHaveAttribute("href", `${site("Shop").url}/about-us`)
})

test("a homepage is opened at the storefront's own address", async ({
  page,
  post,
  createChannel,
  create,
  publish,
}) => {
  const shop = await createChannel("Shop")
  await setStorefronts(page, site("Shop", [shop]))
  const id = await create()
  await publish(id)
  await post("/admin/content/placements", {
    role: "homepage",
    entry_id: id,
    sales_channel_id: shop,
  })
  await openAdmin(page, PATH)

  await openMenu(page)
  await expect(item(page)).toHaveAttribute("href", site("Shop").url)
})

test("the list says why a page cannot be opened", async ({
  page,
  createChannel,
  create,
  publish,
}) => {
  const shop = await createChannel("Shop")
  const outlet = await createChannel("Outlet")
  await setStorefronts(page, site("Shop", [shop]))
  const id = await create({ sales_channel_ids: [outlet] })
  await openAdmin(page, PATH)
  const expectReason = async (reason: string) => {
    await openMenu(page)
    await expect(item(page)).toBeDisabled()
    await expect(item(page)).toContainText(reason)
    await expect(item(page)).not.toHaveAttribute("href")
  }

  await expectReason("This page isn’t published.")

  await publish(id)
  await page.reload()
  await expectReason("No storefront shows this page.")

  await setStorefronts(page)
  await page.reload()
  await expectReason("No storefront is set up.")

  await page.route("**/admin/content/storefronts", (route) =>
    route.fulfill({ status: 400, json: {} })
  )
  await page.reload()
  await expectReason("It isn’t known yet which storefront shows this page.")
})

test("after a publish, the page opens on the storefront that is chosen", async ({
  page,
  create,
}) => {
  await setStorefronts(page, site("Shop"), site("Outlet"))
  const id = await create()
  await openAdmin(page, `${PATH}/${id}`)
  await editor(page)
    .getByRole("combobox", { name: "Storefront to preview" })
    .click()
  await page.getByRole("option", { name: "Outlet" }).click()
  await field(page, "Address").fill("about-us")

  await publishPage(page)
  await expectLive(page, "About")

  const message = liveMessage(page, "About")
  const link = message.getByRole("link", { name: "Open page" })
  await expect(link).toHaveAttribute("href", `${site("Outlet").url}/about-us`)
  await expect(link).toHaveAttribute("target", "_blank")
  // It is a message of the admin, and not of the editor.
  await close(page)
  await expect(editor(page)).toBeHidden()
  await expect(link).toBeVisible()
  // It goes by itself.
  await expect(message).toBeHidden()
})

test("after a publish that no storefront shows, the message says so", async ({
  page,
  create,
}) => {
  await setStorefronts(page)
  const id = await create({ title: "A page with a title that is quite long" })
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${id}`)

  await publishPage(page)
  await expect(progress(page)).toHaveText("Saved, published")

  const message = liveMessage(page, "A page with a title that is quite long")
  await expect(message).toContainText("No storefront is set up.")
  await expect(message.getByRole("link")).toHaveCount(0)
  if (!hasOwnLooks) {
    return
  }
  const open = message.getByRole("button", { name: "Open page" })
  await expect(open).toBeDisabled()
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const box = (await message.locator(".sfs-live-message").boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
})
