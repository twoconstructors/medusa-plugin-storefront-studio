import {
  findConflicts,
  ownAddress,
  parseAddress,
  pathsTo,
  pickRedirect,
  wholeAddress,
  type StoredRedirect,
} from "../redirects"

const textOf = (text: string) => {
  const address = parseAddress(text)
  return address && wholeAddress(address)
}

/** `/a?x=1 -> /b`, for all channels or one. */
const redirect = (
  text: string,
  sales_channel_id: string | null = null
): StoredRedirect => {
  const [from, url] = text.split(" -> ")
  return {
    id: `${text} ${sales_channel_id}`,
    ...parseAddress(from!)!,
    reference: null,
    reference_id: null,
    url: url!,
    sales_channel_id,
  }
}

describe("parseAddress", () => {
  it.each([
    ["/shop/towel.html?id=12", "/shop/towel.html?id=12"],
    [" /about/ ", "/about"],
    ["/about//?", "/about"],
    ["/?p=12", "/?p=12"],
    ["/%C3%BCber-uns", "/über-uns"],
    ["/%c3%bcber-uns", "/über-uns"],
    ["/u\u0308ber-uns", "/über-uns"],
    ["/u%CC%88ber-uns", "/über-uns"],
    ["/%61bout", "/about"],
    ["/a b", "/a%20b"],
    ["/a%2fb", "/a%2Fb"],
    ["/100%", "/100%25"],
    ["/caf%e9", "/caf%E9"],
    ["/%C3%A4%FF", "/ä%FF"],
    ["/%41%ff%e2%82", "/A%FF%E2%82"],
    ["/%F0%9F%98%80", "/%F0%9F%98%80"],
    ["/a%00", "/a%00"],
    ["/Towel", "/Towel"],
    ["/p?b=2&a=1&&b=2", "/p?a=1&b=2"],
    ["/p?q=a+b", "/p?q=a%20b"],
    ["/p?u=a/b?c=d", "/p?u=a%2Fb%3Fc%3Dd"],
    ["/p?sale=", "/p?sale"],
  ])("reads %j as %j", (text, address) => {
    expect(textOf(text)).toBe(address)
    // What is stored is read as the same.
    expect(textOf(address)).toBe(address)
  })

  it.each([
    "",
    "about",
    "//example.com",
    "https://example.com/about",
    "/a#b",
    "/a\\b",
    "/a\tb",
    "/a/../b",
    "/./a",
    "/%2e%2e/b",
    "/\ud800",
  ])("refuses %j", (text) => {
    expect(parseAddress(text)).toBeNull()
  })

  it("takes an address as a form or a storefront encodes it", () => {
    const query = new URLSearchParams({ q: "Größe (m)", u: "a/b", "x y": "~" })
    expect(textOf(`/p?${query}`)).toBe(textOf("/p?q=Größe (m)&u=a/b&x y=~"))
  })
})

describe("pickRedirect", () => {
  const pick = (redirects: StoredRedirect[], query: string, channel?: string) =>
    pickRedirect(redirects, query, channel ?? null)?.url

  it("ignores what a redirect does not name, and takes the closest", () => {
    const all = ["/p -> /one", "/p?a=1 -> /two", "/p?a=1&b=2 -> /three"].map(
      (text) => redirect(text)
    )

    expect(pick(all, "")).toBe("/one")
    expect(pick(all, "utm=x")).toBe("/one")
    expect(pick(all, "a=1&utm=x")).toBe("/two")
    expect(pick(all, "a=1&b=2&utm=x")).toBe("/three")
    expect(pick(all.slice(1), "a=2")).toBeUndefined()
  })

  it("prefers the channel's own, but not to one that names more", () => {
    const all = [
      redirect("/p -> /all"),
      redirect("/p -> /own", "web"),
      redirect("/p?a=1 -> /more"),
    ]

    expect(pick(all, "", "web")).toBe("/own")
    expect(pick(all, "", "outlet")).toBe("/all")
    expect(pick(all, "")).toBe("/all")
    expect(pick(all, "a=1", "web")).toBe("/more")
    const other = redirect("/p?b=2 -> /own", "web")
    expect(pick([...all, other], "a=1&b=2", "web")).toBe("/own")
  })
})

const SITES = [
  { url: "https://shop.example.com", sales_channel_ids: null },
  { url: "https://shop.example.com/lv", sales_channel_ids: ["web"] },
  { url: "https://outlet.example.com", sales_channel_ids: ["outlet"] },
]

describe("ownAddress", () => {
  it.each([
    ["/about#team", "/about"],
    ["https://shop.example.com/about?a=1", "/about?a=1"],
    ["https://SHOP.example.com:443/about", "/about"],
    ["http://shop.example.com/about", "/about"],
    ["/x/../about", "/about"],
    ["https://shop.example.com/lv/about", "/about"],
    ["https://shop.example.com/lvx", "/lvx"],
    ["https://outlet.example.com/about", null],
    ["https://shop.example.com", "/"],
    ["https://shop.example.com?a=1", "/?a=1"],
    ["https://shop.example.com.evil.com/about", null],
    ["https://example.com/about", null],
    [null, null],
  ])("finds in %j the address %j", (url, address) => {
    const own = ownAddress(url, SITES, "web")
    expect(own && wholeAddress(own)).toBe(address)
  })
})

describe("findConflicts", () => {
  const codes = (changed: StoredRedirect[], before: StoredRedirect[] = []) =>
    findConflicts(changed, before, SITES).map(
      ({ index, path, code }) => `${index} ${path} ${code}`
    )

  it("finds an address that is there twice in a channel", () => {
    const one = redirect("/a -> /b")

    expect(codes([redirect("/a/ -> /c")], [one])).toEqual([
      "0 path address_in_use",
    ])
    expect(codes([redirect("/a -> /c", "web")], [one])).toEqual([])
    expect(codes([redirect("/a?x -> /c")], [one])).toEqual([])
    expect(codes([{ ...one, url: "/c" }], [one])).toEqual([])
    expect(codes([one, redirect("/a -> /c")])).toEqual([
      "0 path address_in_use",
      "1 path address_in_use",
    ])
    // Two that swap their addresses.
    const other = redirect("/c -> /d")
    expect(
      codes(
        [
          { ...one, path: "/c" },
          { ...other, path: "/a" },
        ],
        [one, other]
      )
    ).toEqual(["0 path address_in_use", "1 path address_in_use"])
  })

  it.each([
    ["itself", "/a -> /a", []],
    ["itself with parameters", "/a -> /a?x=1", []],
    ["itself on the whole site", "/a -> https://shop.example.com/a/", []],
    ["one that leads back", "/a -> /b", ["/b -> /a"]],
    ["several that lead back", "/a -> /b", ["/b -> /c", "/c -> /a#top"]],
    ["a circle without it", "/a -> /b", ["/b -> /c", "/c -> /b"]],
  ])("refuses a circle: %s", (_name, text, others) => {
    expect(
      codes(
        [redirect(text)],
        others.map((other) => redirect(other))
      )
    ).toEqual(["0 url circle"])
  })

  it("lets a way end", () => {
    const others = ["/b -> /c", "/c -> https://example.com/a"]
    expect(
      codes(
        [redirect("/a -> /b"), redirect("/p?id=1 -> /p")],
        others.map((other) => redirect(other))
      )
    ).toEqual([])
  })

  it("knows which channels a storefront is for", () => {
    const text = "/a -> https://outlet.example.com/a"

    expect(codes([redirect(text, "web")])).toEqual([])
    expect(codes([redirect(text, "outlet")])).toEqual(["0 url circle"])
    expect(codes([redirect(text)])).toEqual(["0 url circle"])
  })

  it("looks at every channel in which the redirect counts", () => {
    const back = redirect("/b -> /a", "web")

    expect(codes([redirect("/a -> /b")], [back])).toEqual(["0 url circle"])
    expect(codes([redirect("/a -> /b", "outlet")], [back])).toEqual([])
    // The channel has one of its own, which leads out.
    expect(
      codes([redirect("/a -> /b")], [back, redirect("/a -> /c", "web")])
    ).toEqual([])
  })
})

describe("pathsTo", () => {
  const sites = [
    { url: "https://web.com/shop", sales_channel_ids: ["web"] },
    { url: "https://web.com", sales_channel_ids: ["outlet"] },
    { url: "https://all.com", sales_channel_ids: null },
  ]

  it.each([
    ["/b/?x=1", ["/b"]],
    // A storefront can begin at a path, so this is another address in each channel.
    ["https://web.com/shop/b", ["/b", "/shop/b"]],
    ["https://all.com/b", ["/b"]],
    ["https://other.com/b", []],
    [null, []],
  ])("has the path of %s in every channel", (url, paths) => {
    expect(pathsTo(url, sites)).toEqual(paths)
  })
})
