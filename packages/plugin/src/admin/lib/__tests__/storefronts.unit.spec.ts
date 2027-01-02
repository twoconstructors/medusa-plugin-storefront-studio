/// <reference types="jest" />
import {
  isHomepageOf,
  livePageOf,
  liveRecordOf,
  pageAddress,
  previewAddress,
  showsChannels,
  storefrontToShow,
  visibilityOfProduct,
  type Storefront,
} from "../storefronts"

const storefront = (parts: Partial<Storefront> = {}): Storefront => ({
  name: "Shop",
  url: "https://shop.example/lv",
  sales_channel_ids: null,
  preview_path: "/preview",
  page_path: "/:slug",
  product_path: "/products/:handle",
  paths: {
    collection: "/collections/:handle",
    category: "/categories/:handle",
  },
  ...parts,
})

describe("showsChannels", () => {
  it.each([
    ["all channels", null, "a page in all", null, true],
    ["all channels", null, "a page in one", ["a"], true],
    ["all channels", null, "a page in none", [], false],
    ["one channel", ["a"], "a page in all", null, true],
    ["one channel", ["a"], "a page in it", ["b", "a"], true],
    ["one channel", ["a"], "a page in another", ["b"], false],
    ["one channel", ["a"], "a page in none", [], false],
  ])("a storefront of %s (%j), and %s (%j)", (_s, own, _p, ids, expected) => {
    expect(showsChannels(storefront({ sales_channel_ids: own }), ids)).toBe(
      expected
    )
  })
})

describe("storefrontToShow", () => {
  it.each([
    ["the first, to begin with", [0, 1], {}, 0],
    ["the one it was on, which nobody chose", [0, 1], { last: 1 }, 1],
    ["the chosen one, once it is back", [0, 1], { chosen: 0, last: 1 }, 0],
    ["the one it was on, without the chosen one", [1, 2], { chosen: 0, last: 2 }, 2],
    ["the first, without both", [1, 2], { chosen: 0, last: 0 }, 1],
    ["none, when none shows the entry", [], { chosen: 0, last: 0 }, undefined],
  ])("is %s", (_name, shown, before, expected) => {
    const found = storefrontToShow(
      shown.map((index) => ({ index })),
      before
    )
    expect(found?.index).toBe(expected)
  })
})

describe("isHomepageOf", () => {
  const homepages = [
    { entry_id: "default", sales_channel_id: null },
    { entry_id: "own", sales_channel_id: "a" },
  ]

  it.each([
    ["its channel's own", ["a"], "own", true],
    ["the default, when its channel has its own", ["a"], "default", false],
    ["the default, when its channel has none", ["b"], "default", true],
    ["another channel's own", ["b"], "own", false],
    // The Store API answers a key with several channels with the default.
    ["the default, with several channels", ["a", "b"], "default", true],
    ["one channel's own, with several", ["a", "b"], "own", false],
    ["the default, with all channels", null, "default", true],
  ])("is %s", (_name, sales_channel_ids, entryId, expected) => {
    expect(
      isHomepageOf(storefront({ sales_channel_ids }), entryId, homepages)
    ).toBe(expected)
  })

  it("is none when there is no homepage", () => {
    expect(isHomepageOf(storefront(), "default", [])).toBe(false)
  })
})

describe("livePageOf", () => {
  const all = storefront()
  const one = storefront({ url: "https://a.example", sales_channel_ids: ["a"] })
  const page = { id: "sfentry_1", live: { slug: "about" } }
  const known = { storefronts: [one, all], channelIds: null, homepages: [] }

  it.each([
    ["the first that shows it", known, "https://a.example/about"],
    [
      "the next one, when the first does not show its channels",
      { ...known, channelIds: ["b"] },
      "https://shop.example/lv/about",
    ],
    [
      "the storefront's own address, for its homepage",
      {
        ...known,
        homepages: [{ entry_id: page.id, sales_channel_id: "a" }],
      },
      "https://a.example",
    ],
  ])("is on %s", (_name, options, address) => {
    expect(livePageOf(page, options)).toEqual({ address })
  })

  const offline = { ...page, live: null }
  it.each([
    ["notLive", "is not live", offline, known],
    ["notLive", "is not live, whatever is known", offline, { ...known, storefronts: [] }],
    ["noStorefront", "has no storefront", page, { ...known, storefronts: [] }],
    [
      "notShown",
      "is in no storefront's channels",
      page,
      { ...known, storefronts: [one], channelIds: ["b"] },
    ],
    [
      "unknown",
      "has storefronts that are not loaded",
      page,
      { ...known, storefronts: undefined },
    ],
    [
      "unknown",
      "has channels that are not loaded",
      page,
      { ...known, channelIds: undefined },
    ],
  ])("is %s when it %s", (reason, _name, entry, options) => {
    expect(livePageOf(entry, options)).toEqual({ reason })
  })
})

describe("liveRecordOf", () => {
  const all = storefront()
  const one = storefront({
    url: "https://a.example",
    sales_channel_ids: ["a"],
    product_path: "/p/:handle/:handle.html",
  })
  const towel = {
    kind: "product",
    handle: "towel",
    ...visibilityOfProduct({ status: "published", sales_channel_ids: ["a"] }),
  } as const
  const shirts = {
    kind: "category",
    handle: "shirts",
    hidden: undefined,
    channels: null,
  } as const

  it.each([
    [
      "the first that shows it, where that has its products",
      towel,
      [one, all],
      "https://a.example/p/towel/towel.html",
    ],
    [
      "the next one, when the first does not show its channels",
      { ...towel, channels: ["b"] },
      [one, all],
      "https://shop.example/lv/products/towel",
    ],
    [
      "an address that takes any handle",
      { ...towel, handle: "50%/$& ā" },
      [all],
      "https://shop.example/lv/products/50%25%2F%24%26%20%C4%81",
    ],
    [
      "the first of all, for a category, which has no channels",
      shirts,
      [one, all],
      "https://a.example/categories/shirts",
    ],
    [
      "the same for a collection",
      { ...shirts, kind: "collection" as const, handle: "summer" },
      [all],
      "https://shop.example/lv/collections/summer",
    ],
  ])("is on %s", (_name, record, storefronts, address) => {
    expect(liveRecordOf(record, storefronts)).toEqual({ address })
  })

  it.each([
    [
      "notPublished",
      "is a draft, whatever is known",
      {
        ...towel,
        ...visibilityOfProduct({ status: "draft", sales_channel_ids: null }),
      },
      undefined,
    ],
    [
      "inactiveAbove",
      "is a category below a hidden one",
      { ...shirts, hidden: "inactiveAbove" as const },
      [all],
    ],
    ["unknown", "has storefronts that are not loaded", towel, undefined],
    ["noStorefront", "has no storefront", towel, []],
    [
      "channelsHidden",
      "has channels that the user may not see",
      { ...towel, channels: "unknown" as const },
      [all],
    ],
    [
      "notShown",
      "is in no storefront's channels",
      { ...towel, channels: ["b"] },
      [one],
    ],
    [
      "notShown",
      "is in no channel",
      { ...towel, channels: [] },
      [one, all],
    ],
  ])("is %s when it %s", (reason, _name, record, storefronts) => {
    expect(liveRecordOf(record, storefronts)).toEqual({ reason })
  })
})

describe("the addresses", () => {
  it("has a page below the storefront's address, and a homepage at it", () => {
    expect(
      pageAddress(storefront(), { slug: "about/team", isHomepage: false })
    ).toBe("https://shop.example/lv/about/team")
    expect(pageAddress(storefront(), { slug: "home", isHomepage: true })).toBe(
      "https://shop.example/lv"
    )
  })

  it("has an entry of another type at the path of its type", () => {
    const at = (paths: Record<string, string>) =>
      pageAddress(storefront({ paths: { collection: "", category: "", ...paths } }), {
        type: "shop",
        slug: "riga",
        isHomepage: false,
      })
    expect(at({ page: "/:slug", shop: "/shops/:slug" })).toBe(
      "https://shop.example/lv/shops/riga"
    )
    // Such as one whose definition is gone.
    expect(at({})).toBe("https://shop.example/lv/riga")
  })

  it("has the preview page below it too, with what it needs", () => {
    expect(
      previewAddress(storefront({ preview_path: "/a/b" }), {
        type: "page",
        id: "sfentry_1",
        token: "x+y",
      })
    ).toBe("https://shop.example/lv/a/b?type=page&id=sfentry_1&token=x%2By")
  })

  it("has the language in it, but not for the original", () => {
    const page = { type: "page", id: "1", token: "x" }
    expect(previewAddress(storefront(), { ...page, locale: "lv-LV" })).toBe(
      "https://shop.example/lv/preview?type=page&id=1&token=x&locale=lv-LV"
    )
    expect(previewAddress(storefront(), { ...page, locale: undefined })).toBe(
      "https://shop.example/lv/preview?type=page&id=1&token=x"
    )
  })
})
