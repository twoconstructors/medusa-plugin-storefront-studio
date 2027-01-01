import type { Addresses } from "../live"
import { nextOldAddresses, NO_ADDRESSES } from "../old-addresses"

const at = (slug: string, german?: string): Addresses => ({
  slug,
  translations: german === undefined ? {} : { "de-DE": { slug: german } },
})

describe("nextOldAddresses", () => {
  it.each([
    ["nothing when it goes live", NO_ADDRESSES, at("a", "b"), []],
    ["nothing when it stays", at("a", "b"), at("a", "b"), []],
    ["the original's", at("a"), at("b"), [" a"]],
    ["that of a language", at("a", "b"), at("a", "c"), ["de-DE b"]],
    ["both when it goes offline", at("a", "b"), NO_ADDRESSES, [" a", "de-DE b"]],
    ["one that gets its own", at("a"), at("a", "b"), ["de-DE a"]],
    ["one that loses its own", at("a", "b"), at("a", ""), ["de-DE b"]],
    ["a language that is taken out", at("a", "b"), at("a"), ["de-DE b"]],
    ["not one that is still there", at("a"), at("b", "a"), [" a"]],
  ])("keeps %s", (_name, previous, now, kept) => {
    const rows = nextOldAddresses([], previous, now, "2027-01-01")
    expect(rows.map(({ locale, slug }) => `${locale ?? ""} ${slug}`)).toEqual(
      kept
    )
  })

  it("takes out what is used again, and has each only once", () => {
    const old = (id: string, locale: string | null, slug: string) => ({
      id,
      locale,
      slug,
      stopped_at: "2026-01-01",
    })
    const rows = [
      old("1", null, "a"),
      old("2", "de-DE", "a"),
      old("3", null, "b"),
      old("4", "fr-FR", "c"),
    ]
    expect(nextOldAddresses(rows, at("b"), at("a"), "2027-01-01")).toEqual([
      { locale: null, slug: "b", stopped_at: "2027-01-01" },
      rows[3],
    ])
  })

  it("keeps an original that is used again for a language with its own", () => {
    const row = { id: "1", locale: null, slug: "a", stopped_at: "2026-01-01" }
    expect(
      nextOldAddresses([row], at("b", "c"), at("a", "c"), "2027-01-01")
    ).toEqual([
      { locale: null, slug: "b", stopped_at: "2027-01-01" },
      { locale: "de-DE", slug: "a", stopped_at: "2026-01-01" },
    ])
    // With the day on which it stopped last.
    const older = { ...row, id: "2", locale: "de-DE", stopped_at: "2025-01-01" }
    expect(
      nextOldAddresses([older, row], at("b", "c"), at("a", "c"), "2027-01-01")
    ).toContainEqual({ locale: "de-DE", slug: "a", stopped_at: "2026-01-01" })
  })
})
