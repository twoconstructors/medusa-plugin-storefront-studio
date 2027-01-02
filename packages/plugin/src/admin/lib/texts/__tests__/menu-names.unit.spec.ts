/// <reference types="jest" />
import type { DescribedLink } from "../../api/link-targets"
import { hiddenBy, linkIn, nameIn, type NamedItem } from "../menu-names"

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
/** It is a draft. */
const draft: DescribedLink = {
  ...about,
  link: "page:draft",
  name: "Draft",
  status: "not_live",
  locales: {},
}
/** Live, but off in German, and only in one channel. */
const off: DescribedLink = {
  ...about,
  link: "page:off",
  name: "Off",
  sales_channel_ids: ["sc_1"],
  locales: { de: { name: "Aus", url: "/aus", is_enabled: false } },
}
const names = {
  find: (link: string) =>
    [about, linen, draft, off].find((one) => one.link === link),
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
    [
      "the original's target, for one that is hidden",
      item("", "page:1", { link: "page:draft" }),
      "About",
      "Über uns",
    ],
    ["its target, also when that is hidden", item("", "page:draft"), "Draft", "Draft"],
    ["nothing", item("", "page:2"), "", ""],
  ])("is %s", (_, named, original, german) => {
    expect(nameIn(named, names)).toBe(original)
    expect(nameIn(named, names, { locale: "de" })).toBe(german)
  })

})

describe("the link of an item in a language", () => {
  it.each([
    ["the original's, without one", {}, "page:1"],
    ["the original's, for an empty one", { link: "" }, "page:1"],
    ["its own", { link: "/hier" }, "/hier"],
    ["the original's, for one that is hidden", { link: "page:off" }, "page:1"],
  ])("is %s", (_, german, link) => {
    const named = item("", "page:1", german)
    expect(linkIn(named, names, { locale: "de" })).toBe(link)
  })
})

describe("an item is hidden", () => {
  const de = { locale: "de" }
  it("not by a link of the language, while the original's can be reached", () => {
    const named = item("", "page:1", { link: "page:draft" })
    expect(hiddenBy(named, names, de)).toBeUndefined()
    expect(hiddenBy(item("", "page:draft"), names, {})).toBe("page:draft")
  })

  it("when nothing that can be reached gives it a name", () => {
    const typed = { link: "/hier" }
    expect(hiddenBy(item("", "page:off", typed), names, de)).toBe("page:off")
    expect(hiddenBy(item("Label", "page:off", typed), names, de)).toBeUndefined()
    // Without one that is hidden, it is only not ready yet.
    expect(hiddenBy(item("", "/typed"), names, {})).toBeUndefined()
    expect(hiddenBy(item("", ""), names, {})).toBeUndefined()
  })

  it("in a channel that its target is not in", () => {
    const named = item("", "page:off")
    expect(hiddenBy(named, names, {})).toBeUndefined()
    expect(hiddenBy(named, names, { channel: "sc_1" })).toBeUndefined()
    expect(hiddenBy(named, names, { channel: "sc_2" })).toBe("page:off")
    expect(hiddenBy(named, names, de)).toBe("page:off")
  })
})
