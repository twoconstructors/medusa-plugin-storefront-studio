/// <reference types="jest" />
import { otherLocales, shownLocales, withLocale } from "../block-languages"

const CODES = ["de-DE", "lv-LV"]

describe("the languages of a block", () => {
  it("are all of them without a choice, with the original first", () => {
    expect(shownLocales(null, CODES)).toEqual(["original", ...CODES])
    expect(shownLocales(["lv-LV", "fr-FR", "original"], CODES)).toEqual([
      "original",
      "lv-LV",
    ])
    expect(shownLocales(["fr-FR"], CODES)).toEqual([])
  })

  it("are chosen by taking one out, and are all again with the last tick", () => {
    const one = withLocale(null, CODES, "de-DE", false)
    expect(one).toEqual(["original", "lv-LV"])
    const other = withLocale(one, CODES, "original", false)
    expect(other).toEqual(["lv-LV"])
    const both = withLocale(other, CODES, "de-DE", true)
    expect(both).toEqual(["de-DE", "lv-LV"])
    expect(withLocale(both, CODES, "original", true)).toBeNull()
  })

  it("keep one that the store has removed until all are ticked", () => {
    const locales = ["fr-FR", "original"]
    expect(otherLocales(locales, CODES)).toEqual(["fr-FR"])
    const more = withLocale(locales, CODES, "lv-LV", true)
    expect(more).toEqual(["original", "lv-LV", "fr-FR"])
    expect(withLocale(more, CODES, "original", false)).toEqual([
      "lv-LV",
      "fr-FR",
    ])
    expect(withLocale(more, CODES, "de-DE", true)).toBeNull()
  })

  it("can be got back in a store that has lost its own", () => {
    expect(shownLocales(["de-DE"], [])).toEqual([])
    expect(withLocale(["de-DE"], [], "original", true)).toBeNull()
  })
})
