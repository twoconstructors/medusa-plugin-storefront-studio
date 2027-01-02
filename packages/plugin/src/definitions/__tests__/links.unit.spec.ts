import {
  parseFieldLink,
  parseLink,
  parseTarget,
  withoutDomain,
} from "../links"

describe("parseLink", () => {
  it.each([
    "https://example.com",
    "http://example.com/a?b=c#d",
    "HTTPS://example.com",
    "/",
    "/contact",
    "/a//b?next=//c",
    "mailto:shop@example.com",
    "tel:+371 20 000 000",
  ])("accepts %j", (link) => {
    expect(parseLink(link)).toBe(link)
  })

  it("removes spaces around the link", () => {
    expect(parseLink("  /contact ")).toBe("/contact")
  })

  it.each([
    "",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "ftp://example.com",
    "//host",
    "///host",
    "/\\host",
    "/\t/host",
    "\\\\host",
    "https:/host",
    "https:///host",
    "https://",
    "https://exa mple.com",
    "mailto:",
    "tel:",
    "contact",
    "example.com",
    "#top",
  ])("refuses %j", (link) => {
    expect(parseLink(link)).toBeNull()
  })
})

describe("a link to a target", () => {
  it.each(["page", "product", "collection", "category"])(
    "names a %s in a field",
    (kind) => {
      expect(parseFieldLink(` ${kind}:id_1 `)).toBe(`${kind}:id_1`)
      expect(parseTarget(`${kind}:id_1`)).toEqual({ kind, id: "id_1" })
    }
  )

  it("names an entry of any type by what its id starts with", () => {
    const link = "shop_location:sfentry_01ABC"
    expect(parseFieldLink(` ${link}`)).toBe(link)
    expect(parseTarget(link)).toEqual({
      kind: "shop_location",
      id: "sfentry_01ABC",
    })
    // An address, although its name begins like an id.
    expect(parseTarget("mailto:sfentry_a@example.com")).toBeUndefined()
    expect(parseFieldLink("mailto:sfentry_a@example.com")).not.toBeNull()
    expect(parseLink(link)).toBeNull()
  })

  it.each([
    "shop_location:prod_1",
    "Shop:sfentry_1",
    "shop-location:sfentry_1",
    `shop_location:sfentry_${"a".repeat(93)}`,
    "page:",
    "page: id",
    "Page:id",
    "post:id",
    "page:a b",
    "page:a\0",
    `page:${"a".repeat(101)}`,
  ])("is not %j", (link) => {
    expect(parseFieldLink(link)).toBeNull()
    expect(parseTarget(link)).toBeUndefined()
  })

  it("cannot be in a rich text, and no address is one", () => {
    expect(parseLink("page:id_1")).toBeNull()
    expect(parseTarget("/page:id")).toBeUndefined()
    expect(parseTarget(null)).toBeUndefined()
  })
})

describe("withoutDomain", () => {
  it.each([
    ["https://old.example/shop/towel.html?id=12#top", "/shop/towel.html?id=12"],
    [" HTTP://old.example:8080?id=1", "/?id=1"],
    ["https://old.example", "/"],
    ["/towel", "/towel"],
    ["old.example/towel", "old.example/towel"],
  ])("makes of %s", (text, expected) => {
    expect(withoutDomain(text)).toBe(expected)
  })
})
