/**
 * What the example storefront does with an address that a page had before, and with
 * one that an editor typed a redirect for.
 */
import type { APIResponse } from "@playwright/test"
import { ENTRIES } from "./editor"
import { hero } from "./preview"
import { expect, setLocales, test as base } from "./test"

const DE = "de-DE"

const test = base.extend<{
  /** Asks the storefront for a path, and follows no redirect. */
  ask: (path: string) => Promise<APIResponse>
  /** Creates a page that is live, and gives back its id. */
  create: (draft: object) => Promise<string>
  /** Publishes the page with another address. */
  move: (id: string, change: object) => Promise<void>
}>({
  ask: async ({ request }, use) => {
    await use((path) =>
      request.get(`${process.env.BROWSER_TEST_STOREFRONT_URL}${path}`, {
        maxRedirects: 0,
      })
    )
  },
  create: async ({ post }, use) => {
    await use(async (draft) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About",
        blocks: [hero("About us")],
        ...draft,
      })
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
      return entry.id
    })
  },
  move: async ({ get, post }, use) => {
    await use(async (id, change) => {
      const { entry } = await get(`${ENTRIES}/${id}`)
      const { revision, title, blocks } = entry.draft
      // A save has the whole draft.
      await post(`${ENTRIES}/${id}`, { revision, title, blocks, ...change })
      await post(`${ENTRIES}/${id}/publish`, { revision: revision + 1 })
    })
  },
})

const expectRedirect = (answer: APIResponse, to: string) => {
  expect(answer.status()).toBe(308)
  expect(answer.headers().location).toBe(to)
  // A page can go back to an old address, which a browser would never ask for.
  expect(answer.headers()["cache-control"]).toContain("no-store")
}

test("an old address leads to the page, as long as it is published", async ({
  page,
  ask,
  create,
  move,
  post,
}) => {
  const id = await create({ slug: "about" })
  await move(id, { slug: "about/team" })

  expectRedirect(await ask("/about"), "/about/team")
  await page.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/about`)
  await expect(page).toHaveURL(/\/about\/team$/)
  await expect(page.getByRole("heading", { name: "About us" })).toBeVisible()

  // Back again, and the other way round.
  await move(id, { slug: "about" })
  expect((await ask("/about")).status()).toBe(200)
  expectRedirect(await ask("/about/team"), "/about")

  await post("/admin/content/placements", {
    role: "homepage",
    entry_id: id,
    sales_channel_id: null,
  })
  expectRedirect(await ask("/about/team"), "/")

  const other = await create({ slug: "contact" })
  await move(other, { slug: "contact-us" })
  expectRedirect(await ask("/contact"), "/contact-us")
  await post(`${ENTRIES}/${other}/unpublish`, {})
  expect((await ask("/contact")).status()).toBe(404)
})

test("an old address leads to the page in its language", async ({
  ask,
  create,
  move,
  get,
  post,
}) => {
  await setLocales(get, post, DE)
  try {
    const id = await create({
      slug: "about",
      translations: { [DE]: { slug: "wir" } },
    })
    await move(id, {
      slug: "about-us",
      translations: { [DE]: { slug: "firma/wir" } },
    })

    expectRedirect(await ask("/de/wir"), "/de/firma/wir")
    expectRedirect(await ask("/de/about"), "/de/firma/wir")
    expectRedirect(await ask("/about"), "/about-us")
    expect((await ask("/wir")).status()).toBe(404)

    // The storefront takes `de` for the language, and would go round in circles.
    const first = await create({ slug: "kontakt" })
    const second = await create({ slug: "team" })
    await move(first, { slug: "de/team" })
    await move(second, { slug: "de/kontakt" })
    for (const path of ["/de/kontakt", "/de/team", "/kontakt"]) {
      expect((await ask(path)).status(), path).toBe(404)
    }
  } finally {
    await setLocales(get, post)
  }
})

test("a page can be at an address like that of a translated product", async ({
  page,
  ask,
  create,
  move,
}) => {
  const id = await create({ slug: "about/products/care" })

  await page.goto(
    `${process.env.BROWSER_TEST_STOREFRONT_URL}/about/products/care`
  )
  await expect(page.getByRole("heading", { name: "About us" })).toBeVisible()
  await expect(page).toHaveTitle("About")
  await move(id, { slug: "care" })
  expectRedirect(await ask("/about/products/care"), "/care")
  expect((await ask("/about/products/nothing")).status()).toBe(404)
})

for (const path of [
  "about/collections/care",
  "about/categories/care",
  "about/blog",
  "about/blog/care",
  "about/blog/categories/care",
  "about/locations",
  "about/locations/care",
]) {
  test(`a page can be at ${path}`, async ({ page, ask, create, move }) => {
    const id = await create({ slug: path })

    await page.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/${path}`)
    await expect(page.getByRole("heading", { name: "About us" })).toBeVisible()
    await expect(page).toHaveTitle("About")
    await move(id, { slug: "care" })
    expectRedirect(await ask(`/${path}`), "/care")
    expect((await ask(`/${path}-not`)).status()).toBe(404)
  })
}

for (const [type, path] of [
  ["post", "/blog"],
  ["post_category", "/blog/categories"],
  ["shop_location", "/locations"],
]) {
  test(`an old address of a ${type} leads to it`, async ({
    ask,
    get,
    post,
  }) => {
    const shop = { address: "Brivibas 1", phone: "", summary: "" }
    const fields = type === "shop_location" ? shop : {}
    const { entry } = await post(ENTRIES, {
      type,
      title: "Old",
      slug: "old",
      fields,
    })
    await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
    expect((await ask(`${path}/old`)).status()).toBe(200)
    const { entry: stored } = await get(`${ENTRIES}/${entry.id}`)
    await post(`${ENTRIES}/${entry.id}`, {
      revision: stored.draft.revision,
      title: "New",
      slug: "new/one",
      fields: stored.draft.fields,
    })
    await post(`${ENTRIES}/${entry.id}/publish`, {
      revision: stored.draft.revision + 1,
    })

    expectRedirect(await ask(`${path}/old`), `${path}/new/one`)
    expect((await ask(`${path}/new/one`)).status()).toBe(200)
    expect((await ask(`${path}/nothing`)).status()).toBe(404)
  })
}

const REDIRECTS = "/admin/content/redirects"

test("a typed redirect leads on from any address of the storefront", async ({
  ask,
  create,
  post,
}) => {
  const page = await create({ slug: "redirect-target" })
  const target = { reference: "page", reference_id: page }
  const other = { url: "https://example.com/a?b=1#c" }
  await post(REDIRECTS, { path: "/shop/old.html?id=12", ...target })
  for (const path of [
    "/products/old",
    "/collections/old",
    "/categories/old",
    "/blog/old",
    "/blog/categories/old",
    "/locations/old",
    "/größe",
  ]) {
    await post(REDIRECTS, { path, ...other })
    expectRedirect(await ask(encodeURI(path)), other.url)
  }

  expectRedirect(
    await ask("/shop/old.html?utm_source=a%2Fb&id=12"),
    "/redirect-target"
  )
  expect((await ask("/shop/old.html?id=13")).status()).toBe(404)
  const long = encodeURIComponent("ä".repeat(1800))
  expect((await ask(`/shop/nothing?x=${long}`)).status()).toBe(404)
  await post(REDIRECTS, { path: "/latvian", url: "/par-mūms" })
  expectRedirect(await ask("/latvian"), "/par-m%C5%ABms")
  // What is there is not led away from.
  await post(REDIRECTS, { path: "/redirect-target", ...other })
  expect((await ask("/redirect-target")).status()).toBe(200)
})

test("a typed redirect is for every language, or for an address with one", async ({
  ask,
  create,
  get,
  post,
}) => {
  await setLocales(get, post, DE)
  try {
    const page = await create({
      slug: "typed-about",
      translations: { [DE]: { slug: "typed-ueber" } },
    })
    const target = { reference: "page", reference_id: page }
    await post(REDIRECTS, { path: "/old-about", ...target })
    await post(REDIRECTS, { path: "/de/alt.html", ...target })
    await post(REDIRECTS, { path: "/old-path", url: "/new-path" })
    await post(REDIRECTS, { path: "/old-german", url: "/de/typed-ueber" })
    await post(REDIRECTS, { path: "/de/english", url: "/english" })

    expectRedirect(await ask("/old-about"), "/typed-about")
    expectRedirect(await ask("/de/old-about"), "/de/typed-ueber")
    expectRedirect(await ask("/de/alt.html"), "/de/typed-ueber")
    expect((await ask("/alt.html")).status()).toBe(404)
    expectRedirect(await ask("/de/old-path"), "/de/new-path")
    expectRedirect(await ask("/old-german"), "/de/typed-ueber")
    expectRedirect(await ask("/de/english"), "/english")

    // The store cannot know that these come back with a language.
    for (const [path, url] of [
      ["/self", "/de/self"],
      ["/eins", "/de/zwei"],
      ["/zwei", "/eins"],
    ]) {
      await post(REDIRECTS, { path, url })
    }
    for (const path of ["/self", "/de/self", "/eins", "/de/zwei", "/de/eins"]) {
      expect((await ask(path)).status(), path).toBe(404)
    }
  } finally {
    await setLocales(get, post)
  }
})
