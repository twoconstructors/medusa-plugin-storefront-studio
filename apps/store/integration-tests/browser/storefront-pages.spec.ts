import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { expiredToken, hero, paragraph, textBlock } from "./preview"
import { expect, test as base } from "./test"

type Draft = { title: string; slug: string; blocks: object[]; fields?: object }

const test = base.extend<{
  /** Where the storefront is. */
  storefront: string
  /** Creates a page, and gives back its id. */
  create: (draft: Partial<Draft>) => Promise<string>
  /** The address of a page's preview, with a good token unless one is given. */
  previewOf: (id: string, token?: string) => Promise<string>
}>({
  storefront: async ({}, use) => {
    await use(process.env.BROWSER_TEST_STOREFRONT_URL!)
  },
  create: async ({ post }, use) => {
    await use(
      async (draft) => (await post(ENTRIES, { type: "page", ...draft })).entry.id
    )
  },
  previewOf: async ({ post, storefront }, use) => {
    await use(async (id, given) => {
      const token =
        given ?? (await post(`${ENTRIES}/${id}/preview-token`, {})).token
      const query = new URLSearchParams({ type: "page", id, token })
      return `${storefront}/preview?${query}`
    })
  },
})

const linkTo = (href: string) => ({ type: "link", attrs: { href } })

/** The address of the store by another name, which makes it another site. */
const otherSite = (url: string) => url.replace("127.0.0.1", "localhost")

/**
 * Shows `address` in a frame on a page of `site`, as the editor does, and keeps
 * the messages that the page gets. The page is a real one of the store: Chromium
 * lets one that a test makes up show nothing from this machine.
 */
async function openInFrame(page: Page, site: string, address: string) {
  await page.goto(`${site}/health`)
  await page.evaluate((src) => {
    const messages: object[] = []
    Object.assign(window, { messages })
    window.addEventListener("message", ({ data, origin }) =>
      messages.push({ data, origin })
    )
    const frame = document.createElement("iframe")
    Object.assign(frame, { src, height: "300" })
    document.body.append(frame)
  }, address)
  const content = page.frameLocator("iframe")
  const frame = page.frames()[1]
  return {
    content,
    frame,
    messages: () => page.evaluate("messages"),
    send: (message: object) =>
      page.evaluate(
        ([data, origin]) =>
          window.frames[0].postMessage(
            { source: "storefront-studio", ...(data as object) },
            origin as string
          ),
        [message, new URL(address).origin]
      ),
  }
}

test("the homepage is at the storefront's own address", async ({
  page,
  storefront,
  create,
  post,
}) => {
  expect((await page.goto(storefront))?.status()).toBe(404)

  const id = await create({
    title: "Home",
    slug: "home",
    blocks: [hero("Welcome", { text: "Linen for every day" })],
  })
  await post(`${ENTRIES}/${id}/publish`, { revision: 1 })
  await post("/admin/content/placements", {
    role: "homepage",
    entry_id: id,
    sales_channel_id: null,
  })

  expect((await page.goto(storefront))?.status()).toBe(200)
  await expect(page).toHaveTitle("Home")
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible()
  await expect(page.getByText("Linen for every day")).toBeVisible()

  // It has an address of its own as well, which leads there.
  await page.goto(`${storefront}/home`)
  await expect(page).toHaveURL(`${storefront}/`)
})

test("a page is at its address, with its blocks in order", async ({
  page,
  storefront,
  create,
  post,
}) => {
  const id = await create({
    title: "About us",
    slug: "about-us",
    fields: {
      seo_title: "About Baltic Linen",
      seo_description: "Who we are",
      hide_from_search: true,
    },
    blocks: [
      textBlock(
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Our story" }],
        },
        paragraph("Write to us", linkTo("mailto:hello@example.com"))
      ),
      hero("Visit us", { button_label: "Contact", button_link: "/contact" }),
    ],
  })
  await post(`${ENTRIES}/${id}/publish`, { revision: 1 })

  const answer = await page.goto(`${storefront}/about-us`)

  expect(answer?.status()).toBe(200)
  await expect(page.getByRole("heading")).toHaveText(["Our story", "Visit us"])
  await expect(
    page.getByRole("link", { name: "Write to us" })
  ).toHaveAttribute("href", "mailto:hello@example.com")
  await expect(page.getByRole("link", { name: "Contact" })).toHaveAttribute(
    "href",
    "/contact"
  )
  await expect(page).toHaveTitle("About Baltic Linen")
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    "Who we are"
  )
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex"
  )
})

test("a product grid shows what a visitor can buy, and nothing without it", async ({
  page,
  storefront,
  create,
  post,
  get,
}) => {
  const { products } = await get("/admin/products?fields=id,title")
  const idOf = (name: string): string =>
    products.find(({ title }: { title: string }) => title === name).id
  const [shirt, sweatshirt, shorts] = [
    "Medusa T-Shirt",
    "Medusa Sweatshirt",
    "Medusa Shorts",
  ].map(idOf)
  // Products stay in the store after a test, so a second run needs other handles.
  const run = Date.now()
  const { collection } = await post("/admin/collections", {
    title: "Summer",
    handle: `summer-${run}`,
  })
  await post(`/admin/collections/${collection.id}/products`, { add: [shorts] })
  const { product: secret } = await post("/admin/products", {
    title: "Secret",
    handle: `secret-${run}`,
    status: "draft",
    options: [{ title: "Size", values: ["M"] }],
  })
  const grid = (fields: object) => ({ type: "product_grid", fields })
  const id = await create({
    title: "Shop",
    slug: "shop",
    blocks: [
      // The secret one is left out before the others are cut.
      grid({
        heading: "Chosen",
        products: [secret.id, sweatshirt, shirt, shorts],
        limit: 2,
      }),
      grid({
        heading: "In summer",
        source: "collection",
        collection: collection.id,
      }),
      grid({ heading: "Nothing left", products: [secret.id] }),
      hero("Below"),
    ],
  })
  await post(`${ENTRIES}/${id}/publish`, { revision: 1 })

  await page.goto(`${storefront}/shop`)

  await expect(page.getByRole("heading")).toHaveText([
    "Chosen",
    "In summer",
    "Below",
  ])
  const lists = page.getByRole("list")
  await expect(lists).toHaveCount(2)
  await expect(lists.nth(0).getByRole("listitem")).toHaveText([
    "Medusa Sweatshirt€10.00",
    "Medusa T-Shirt€10.00",
  ])
  await expect(lists.nth(1).getByRole("listitem")).toHaveText([
    "Medusa Shorts€10.00",
  ])
})

test("an address without a published page is not found", async ({
  page,
  storefront,
  create,
}) => {
  await create({ title: "Secret", slug: "secret", blocks: [hero("Secret")] })

  for (const path of ["nothing", "secret", "a/b"]) {
    const answer = await page.goto(`${storefront}/${path}`)
    expect(answer?.status(), path).toBe(404)
  }
  await expect(page.getByText("Secret")).toBeHidden()
})

test("the preview page shows a draft only with a good token", async ({
  page,
  baseURL,
  create,
  previewOf,
}) => {
  const id = await create({ blocks: [hero("Not published yet")] })
  const expired = "This preview has expired."
  const gone = "This storefront does not show this content."

  for (const [address, text] of [
    [await previewOf(id), "Not published yet"],
    [await previewOf(id, expiredToken(id)), expired],
    [await previewOf(id, ""), expired],
    // Neither can be sent in a header.
    [await previewOf(id, "a\nb"), expired],
    [await previewOf(id, "ā"), expired],
    [(await previewOf(id)).replace(/&token=.*/, ""), expired],
    [(await previewOf(id)).replace(/\?.*/, ""), gone],
  ]) {
    const answer = await page.goto(address)
    await expect(page.getByRole("main")).toContainText(text)
    // Whatever it shows, so that the editor can bring it back.
    const headers = answer!.headers()
    expect(headers["content-security-policy"]).toBe(
      `frame-ancestors ${baseURL}`
    )
    expect(headers["referrer-policy"]).toBe("no-referrer")
    expect(headers["x-robots-tag"]).toBe("noindex")
    expect(headers["cache-control"]).toContain("no-store")
  }
})

test("the editor's site can show the preview, and refresh it", async ({
  page,
  baseURL,
  storefront,
  create,
  post,
  previewOf,
}) => {
  const lines = Array.from({ length: 40 }, (_, n) => paragraph(`Line ${n}`))
  const blocks = [
    hero("Before", { button_label: "Contact", button_link: "/contact" }),
    textBlock(...lines,paragraph("Read more", linkTo("/about-us"))),
  ]
  const id = await create({ blocks })

  const { content, frame, messages, send } = await openInFrame(
    page,
    baseURL!,
    await previewOf(id)
  )

  await expect(content.getByRole("heading")).toHaveText("Before")
  const ready = { source: "storefront-studio", type: "ready" }
  await expect.poll(messages).toEqual([{ data: ready, origin: storefront }])

  // A link in a block does not lead away.
  const address = frame.url()
  await content.getByRole("link", { name: "Contact" }).click()
  await content.getByRole("link", { name: "Read more" }).click()
  await expect(content.getByRole("heading")).toHaveText("Before")
  expect(frame.url()).toBe(address)

  // The click on the last line has scrolled down.
  const scrolled = await frame.evaluate(() => window.scrollY)
  expect(scrolled).toBeGreaterThan(300)
  await post(`${ENTRIES}/${id}`, {
    revision: 1,
    blocks: [hero("After"), blocks[1]],
  })
  await frame.evaluate(() => (document.body.dataset.isSame = "true"))
  await send({ type: "refresh" })
  await expect(content.getByRole("heading")).toHaveText("After")
  await expect(content.locator("body")).toHaveAttribute("data-is-same", "true")
  expect(await frame.evaluate(() => window.scrollY)).toBeGreaterThan(300)
})

test("a new token brings back a preview that has expired", async ({
  page,
  baseURL,
  create,
  post,
  previewOf,
}) => {
  const id = await create({ blocks: [hero("Before")] })
  const { content, frame, messages, send } = await openInFrame(
    page,
    baseURL!,
    await previewOf(id, expiredToken(id))
  )
  await expect(content.getByText("This preview has expired.")).toBeVisible()
  await expect.poll(messages).toHaveLength(1)

  const { token } = await post(`${ENTRIES}/${id}/preview-token`, {})
  await send({ type: "token", token })

  await expect(content.getByRole("heading")).toHaveText("Before")
  await expect.poll(() => frame.url()).toBe(await previewOf(id, token))

  // It is used from now on, and the page is still the same.
  await post(`${ENTRIES}/${id}`, { revision: 1, blocks: [hero("After")] })
  await send({ type: "refresh" })
  await expect(content.getByRole("heading")).toHaveText("After")
  expect(await messages()).toHaveLength(1)
})

test("another site cannot show the preview", async ({
  page,
  baseURL,
  create,
  previewOf,
}) => {
  const id = await create({ blocks: [hero("Not published yet")] })
  const refused = page.waitForEvent("console", (message) =>
    message.text().includes("frame-ancestors")
  )

  const { content, frame } = await openInFrame(
    page,
    otherSite(baseURL!),
    await previewOf(id)
  )

  await refused
  await expect.poll(() => frame.url()).toMatch(/^chrome-error:/)
  await expect(content.getByText("Not published yet")).toHaveCount(0)
})
