/**
 * The example storefront with `REVALIDATE_SECRET`: it keeps content in its cache,
 * until the store's subscriber says that something has changed.
 */
import { ENTRIES } from "./editor"
import { IMAGES, storeImage } from "./images"
import { hero, previewAddress } from "./preview"
import { test as base } from "./products"
import { REVALIDATE_SECRET } from "./start-store"
import { expect, setLocales } from "./test"

const DE = "de-DE"

const test = base.extend<{
  /** Opens a path of the storefront, and gives back the status. */
  visit: (path: string) => Promise<number | undefined>
  /** Creates and publishes an entry, and gives back its id. */
  publish: (entry: object, content: object) => Promise<string>
  /** Changes a live heading behind the plugin's back, so that nothing tells of it. */
  changeUnseen: (id: string, heading: string) => Promise<void>
  /** Asks the storefront to drop its cache, and gives back the status. */
  revalidate: (secret?: string) => Promise<number>
  emptyCache: void
}>({
  visit: async ({ page }, use) => {
    await use(async (path) => (await page.goto(addressOf(path)))?.status())
  },
  publish: async ({ post }, use) => {
    await use(async (input, content) => {
      const { entry } = await post(ENTRIES, input)
      await post(`${ENTRIES}/${entry.id}`, { revision: 1, ...content })
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 2 })
      return entry.id
    })
  },
  changeUnseen: async ({ sql }, use) => {
    await use(async (id, heading) => {
      await sql(
        "update storefront_studio_hero set heading = $2 where entry_id = $1",
        [id, heading]
      )
    })
  },
  revalidate: async ({ request }, use) => {
    await use(async (secret) =>
      (
        await request.post(addressOf("/api/revalidate"), {
          headers: secret === undefined ? {} : { authorization: secret },
        })
      ).status()
    )
  },
  /** What the test before has left there. */
  emptyCache: [
    async ({ revalidate }, use) => {
      expect(await revalidate(`Bearer ${REVALIDATE_SECRET}`)).toBe(204)
      await use()
    },
    { auto: true },
  ],
})

test.use({ isCaching: true })

/** In milliseconds: the wait of `app/api/revalidate/route.ts`, and some more. */
const DROPPED_TWICE = 7_000

const addressOf = (path: string) =>
  `${process.env.BROWSER_TEST_STOREFRONT_URL}${path}`

const about = (heading: string, more: object = {}) => ({
  title: "About",
  slug: "about",
  blocks: [hero(heading)],
  ...more,
})

test("a page comes from the cache until the store says that it has changed", async ({
  page,
  visit,
  post,
  publish,
  changeUnseen,
  revalidate,
}) => {
  const heading = page.getByRole("heading", { level: 1 })
  const id = await publish({ type: "page" }, about("First"))
  // The storefront drops its cache twice after the publish.
  await page.waitForTimeout(DROPPED_TWICE)
  await visit("/about")
  await expect(heading).toHaveText("First")
  await changeUnseen(id, "Unseen")
  await visit("/about")
  await expect(heading).toHaveText("First")

  // Nobody else can empty the cache.
  for (const secret of [undefined, "", "Bearer ", "Bearer wrong", REVALIDATE_SECRET]) {
    expect(await revalidate(secret)).toBe(401)
  }
  await visit("/about")
  await expect(heading).toHaveText("First")

  await post(`${ENTRIES}/${id}`, { revision: 2, ...about("Second") })
  await visit("/about")
  await expect(heading).toHaveText("First")
  await post(`${ENTRIES}/${id}/publish`, { revision: 3 })
  await expect(async () => {
    await visit("/about")
    await expect(heading).toHaveText("Second", { timeout: 1 })
  }).toPass()
})

test("an answer that was on its way during a change does not stay", async ({
  page,
  visit,
  publish,
  changeUnseen,
  revalidate,
}) => {
  const heading = page.getByRole("heading", { level: 1 })
  const id = await publish({ type: "page" }, about("Old"))
  await page.waitForTimeout(DROPPED_TWICE)
  expect(await revalidate(`Bearer ${REVALIDATE_SECRET}`)).toBe(204)
  // As one that is cached only after the call.
  await visit("/about")
  await changeUnseen(id, "New")
  await visit("/about")
  await expect(heading).toHaveText("Old")
  await page.waitForTimeout(DROPPED_TWICE)
  await visit("/about")
  await expect(heading).toHaveText("New")
})

test("a page that moves or goes offline is gone at once", async ({
  page,
  visit,
  post,
  publish,
}) => {
  const id = await publish({ type: "page" }, about("About"))
  await expect.poll(() => visit("/about")).toBe(200)

  await post(`${ENTRIES}/${id}`, {
    revision: 2,
    ...about("About", { slug: "about-us" }),
  })
  await post(`${ENTRIES}/${id}/publish`, { revision: 3 })
  await expect(async () => {
    expect(await visit("/about")).toBe(200)
    await expect(page).toHaveURL(/\/about-us$/, { timeout: 1 })
  }).toPass()

  await post(`${ENTRIES}/${id}/unpublish`, {})
  await expect.poll(() => visit("/about-us")).toBe(404)
  // Where it led is not kept longer than the page.
  await expect.poll(() => visit("/about")).toBe(404)
})

test("another homepage is there at once", async ({
  page,
  visit,
  post,
  publish,
}) => {
  const place = (entry_id: string) =>
    post("/admin/content/placements", {
      role: "homepage",
      entry_id,
      sales_channel_id: null,
    })
  const first = await publish({ type: "page" }, about("First"))
  const second = await publish(
    { type: "page" },
    about("Second", { slug: "second" })
  )
  const expectHome = (heading: string) =>
    expect(async () => {
      expect(await visit("/")).toBe(200)
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        heading,
        { timeout: 1 }
      )
    }).toPass()
  await place(first)
  await expectHome("First")
  await place(second)
  await expectHome("Second")
})

test("what is around a page, its images and its translations change at once", async ({
  page,
  request,
  visit,
  get,
  post,
  sql,
  publish,
  makeProducts,
}) => {
  await setLocales(get, post, DE)
  const { sales_channels } = await get("/admin/sales-channels")
  const [towel] = await makeProducts({
    title: "Towel",
    handle: "towel",
    sales_channels: [{ id: sales_channels[0].id }],
  })
  const image = await storeImage(request, "loom.png", { alt: "A loom" })
  const id = await publish(
    { type: "page" },
    about("About", {
      blocks: [
        {
          ...hero("About", { image }),
          translations: { [DE]: { heading: { value: "Wir" } } },
        },
      ],
    })
  )
  const settings = await publish(
    { type: "settings" },
    { fields: { site_name: "Baltic" } }
  )
  await publish(
    { type: "menu", role: "header", title: "Main" },
    {
      title: "Main",
      // Without a label, it has the name of the product.
      fields: {
        items: [{ fields: { label: "", link: `product:${towel}`, depth: 0 } }],
      },
    }
  )
  const link = page
    .getByRole("navigation", { name: "Main" })
    .getByRole("listitem")
  const expectSoon = (path: string, check: () => Promise<void>) =>
    expect(async () => {
      await visit(path)
      await check()
    }).toPass()
  const now = { timeout: 1 }

  await expectSoon("/about", async () => {
    await expect(page.getByRole("banner")).toContainText("Baltic", now)
    await expect(link).toHaveText(["Towel"], now)
    await expect(page.locator(".hero img")).toHaveAttribute("alt", "A loom", now)
  })

  await post(`${ENTRIES}/${settings}`, {
    revision: 2,
    fields: { site_name: "Nordic" },
  })
  await post(`${ENTRIES}/${settings}/publish`, { revision: 3 })
  await expectSoon("/about", () =>
    expect(page.getByRole("banner")).toContainText("Nordic", now)
  )

  await post(`${IMAGES}/${image}`, { alt: "An old loom" })
  await expectSoon("/about", () =>
    expect(page.locator(".hero img")).toHaveAttribute("alt", "An old loom", now)
  )

  // Medusa's own events: a new name, and a product that visitors cannot see.
  await post(`/admin/products/${towel}`, { title: "Bath towel" })
  await expectSoon("/about", () => expect(link).toHaveText(["Bath towel"], now))
  await post(`/admin/products/${towel}`, { status: "draft" })
  await expectSoon("/about", () => expect(link).toHaveCount(0, now))

  // A text that is changed in Medusa's own translation screen.
  const heading = page.getByRole("heading", { level: 1 })
  await expectSoon("/de/about", () => expect(heading).toHaveText("Wir", now))
  const [{ id: heroId }] = await sql(
    "select id from storefront_studio_hero where entry_id = $1",
    [id]
  )
  const { translations } = await get(
    `/admin/translations?reference_id=${heroId}&locale_code=${DE}`
  )
  await post("/admin/translations/batch", {
    update: [{ id: translations[0].id, translations: { heading: "Über uns" } }],
  })
  await expectSoon("/de/about", () =>
    expect(heading).toHaveText("Über uns", now)
  )
  await setLocales(get, post)
})

test("a preview is never cached", async ({ page, post, visit }) => {
  const { entry } = await post(ENTRIES, { type: "page", ...about("First") })
  const { token } = await post(`${ENTRIES}/${entry.id}/preview-token`, {})
  const { pathname, search } = new URL(
    previewAddress({ type: "page", id: entry.id, token })
  )
  const heading = page.getByRole("heading", { level: 1 })
  await visit(`${pathname}${search}`)
  await expect(heading).toHaveText("First")
  // A save sends no event.
  await post(`${ENTRIES}/${entry.id}`, { revision: 1, ...about("Second") })
  await visit(`${pathname}${search}`)
  await expect(heading).toHaveText("Second")
})
