import { Client } from "@medusajs/js-sdk"
import { createContentClient, type StoreClient } from "../content-client.js"

const BASE = "https://store.example.com"

/** The helpers with Medusa's SDK, and the requests that it sends. */
function setUp(
  answer: { status?: number; json?: object } = {},
  request?: Parameters<typeof createContentClient>[1]
) {
  const fetched = jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () =>
      Response.json(answer.json ?? {}, { status: answer.status ?? 200 })
    )
  const client = new Client({ baseUrl: BASE, publishableKey: "pk_1" })
  return {
    content: createContentClient(client, request),
    asked: () =>
      fetched.mock.calls.map(([url]) => String(url).replace(BASE, "")),
    init: () => fetched.mock.calls[0][1]!,
  }
}

afterEach(() => jest.restoreAllMocks())

describe("the content client", () => {
  it("asks each route of the Store API", async () => {
    const { content, asked } = setUp()
    const lv = { locale: "lv-LV" }
    await content.getHomepage()
    await content.getHomepage({ locale: "" })
    await content.getEntry("page", "help/shipping", lv)
    await content.listEntries("post", { ...lv, limit: 10, offset: 0, category: "a/b" })
    await content.getProductContent("prod_1", lv)
    await content.getCollectionContent("pcol_1")
    await content.getCategoryContent("pcat_1")
    await content.getSettings(lv)
    await content.getMenu("header", lv)
    await content.getRedirect("/old.html?id=1", lv)
    await content.getPreview("sfentry_1", "token", lv)
    expect(asked()).toEqual(
      [
        "home",
        "home",
        "entries/page/help%2Fshipping?locale=lv-LV",
        "entries/post?limit=10&offset=0&category=a%2Fb&locale=lv-LV",
        "products/prod_1?locale=lv-LV",
        "collections/pcol_1",
        "categories/pcat_1",
        "settings?locale=lv-LV",
        "menus/header?locale=lv-LV",
        "redirects?path=%2Fold.html%3Fid%3D1&locale=lv-LV",
        "preview/sfentry_1?locale=lv-LV",
      ].map((path) => `/store/content/${path}`)
    )
  })

  it("gives back what is in the answer", async () => {
    const json = {
      entry: { id: "sfentry_1" },
      menu: { id: "sfentry_2" },
      redirect: { url: "/a", is_typed: true },
      count: 3,
    }
    const { content } = setUp({ json })
    expect(await content.getHomepage()).toEqual(json.entry)
    expect(await content.getMenu("header")).toEqual(json.menu)
    expect(await content.getRedirect("/b")).toEqual(json.redirect)
    expect(await content.listEntries("post")).toEqual(json)
    expect(await content.getPreview("sfentry_1", "token")).toEqual(json.entry)
  })

  it("gives back null for what is not there", async () => {
    const { content } = setUp({ status: 404 })
    expect(await content.getEntry("page", "a")).toBeNull()
    expect(await content.listEntries("unknown")).toBeNull()
    expect(await content.getMenu("header")).toBeNull()
    expect(await content.getRedirect("/a")).toBeNull()
  })

  it("throws for any other problem", async () => {
    const { content } = setUp({ status: 500, json: { message: "Broken" } })
    await expect(content.getHomepage()).rejects.toMatchObject({ status: 500 })
    await expect(content.getPreview("a", "b")).rejects.toMatchObject({
      status: 500,
    })
    const offline: StoreClient = {
      fetch: () => Promise.reject(new TypeError("fetch failed")),
    }
    await expect(
      createContentClient(offline).getHomepage()
    ).rejects.toThrow("fetch failed")
  })

  it("sends what is for every request, but no cache with a preview", async () => {
    const request = {
      cache: "force-cache",
      next: { revalidate: 60 },
      headers: { a: "b" },
      query: { sales_channel_id: "sc_1" },
    } as const
    const live = setUp({}, request)
    await live.content.getHomepage()
    expect(live.init().cache).toBe("force-cache")
    expect(new Headers(live.init().headers).get("a")).toBe("b")
    const [livePath] = live.asked()
    jest.restoreAllMocks()
    const draft = setUp({}, request)
    await draft.content.getPreview("sfentry_1", "secret")
    const headers = new Headers(draft.init().headers)
    expect(draft.init().cache).toBe("no-store")
    expect(draft.init()).not.toHaveProperty("next")
    expect(headers.get("a")).toBe("b")
    // Or the draft would be shown for other channels than the live page.
    for (const path of [livePath, draft.asked()[0]]) {
      expect(path).toContain("?sales_channel_id=sc_1")
    }
    expect(headers.get("x-storefront-studio-preview-token")).toBe("secret")
  })

  it("says why there is no preview", async () => {
    expect(await setUp({ status: 401 }).content.getPreview("a", "b")).toBe(
      "refused"
    )
    expect(await setUp({ status: 404 }).content.getPreview("a", "b")).toBe(
      "missing"
    )
  })

  it.each(["a\nb", "ā"])("does not send the token %j", async (token) => {
    jest.restoreAllMocks()
    const { content, asked } = setUp()
    expect(await content.getPreview("a", token)).toBe("refused")
    expect(asked()).toEqual([])
  })
})
