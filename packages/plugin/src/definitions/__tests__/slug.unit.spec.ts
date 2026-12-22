import { isValidSlug, suggestSlug } from "../slug"

describe("isValidSlug", () => {
  it.each(["about", "about-us", "2026", "a-1-b"])("accepts %j", (slug) => {
    expect(isValidSlug(slug)).toBe(true)
  })

  it.each([
    "",
    "About",
    "about us",
    "about/team",
    "/about",
    "-about",
    "about-",
    "about--us",
    "par-mūms",
    "about\n",
    "a".repeat(256),
  ])("refuses %j", (slug) => {
    expect(isValidSlug(slug)).toBe(false)
  })
})

describe("suggestSlug", () => {
  it.each([
    ["About us", "about-us"],
    ["Par mums: ķēžu žāvētājs", "par-mums-kezu-zavetajs"],
    ["Crème brûlée & café", "creme-brulee-cafe"],
    ["Straße, Øl, Łódź, Þór, Æble", "strasse-ol-lodz-thor-aeble"],
    ["What’s new in 2026?", "whats-new-in-2026"],
    ["  -- Sale! --  ", "sale"],
    ["Hello 👋 world", "hello-world"],
  ])("makes a valid slug from %j", (title, slug) => {
    expect(suggestSlug(title)).toBe(slug)
    expect(isValidSlug(slug)).toBe(true)
  })

  it("shortens a long title to a valid slug", () => {
    const slug = suggestSlug(`${"a".repeat(254)} b`)
    expect(slug).toBe("a".repeat(254))
    expect(isValidSlug(slug)).toBe(true)
  })

  it("is empty when nothing can be converted", () => {
    expect(suggestSlug("关于我们")).toBe("")
  })
})
