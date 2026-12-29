/// <reference types="jest" />
import type { DescribedLink } from "../link-targets"
import { linkIn, nameIn, type NamedItem } from "../menu-names"

const about: DescribedLink = {
  link: "page:1",
  kind: "page",
  status: "available",
  name: "About",
  url: "/about",
  sales_channel_ids: null,
  locales: { de: { name: "Über uns", url: "/ueber-uns", is_enabled: true } },
}
const linen: DescribedLink = {
  ...about,
  link: "collection:1",
  kind: "collection",
  name: "Linen",
  locales: { de: { name: "Leinen", url: "/leinen", is_enabled: true } },
}
const names = {
  find: (link: string) => [about, linen].find((one) => one.link === link),
}
const item = (
  label: string,
  link: string,
  german: Record<string, string> = {}
): NamedItem => ({
  label,
  link,
  translations: {
    de: Object.fromEntries(
      Object.entries(german).map(([name, value]) => [name, { value, original: "" }])
    ),
  },
})

describe("the name of an item of a menu", () => {
  it.each([
    ["its label", item("Company", "page:1"), "Company", "Company"],
    ["its translated label", item("Shop", "", { label: "Laden" }), "Shop", "Laden"],
    ["what it leads to", item(" ", "page:1"), "About", "Über uns"],
    [
      "what it leads to in the language",
      item("", "page:1", { link: "collection:1" }),
      "About",
      "Leinen",
    ],
    [
      "the original's target, for a typed address",
      item("", "page:1", { link: "/hier" }),
      "About",
      "Über uns",
    ],
    ["nothing", item("", "page:2"), "", ""],
  ])("is %s", (_, named, original, german) => {
    expect(nameIn(named, names)).toBe(original)
    expect(nameIn(named, names, "de")).toBe(german)
  })

  it("has the link of the original where the language has none", () => {
    expect(linkIn(item("", "page:1"), "de")).toBe("page:1")
    expect(linkIn(item("", "page:1", { link: "" }), "de")).toBe("page:1")
    expect(linkIn(item("", "page:1", { link: "/hier" }), "de")).toBe("/hier")
  })
})
