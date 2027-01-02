/// <reference types="jest" />
import { withShortNames } from "../short-names"

describe("withShortNames", () => {
  const named = (code: string, name: string) => ({ code, name })

  it("leaves out the country, but not where two would be called the same", () => {
    expect(
      withShortNames({
        languages: [
          named("lv-LV", "Latvian (Latvia)"),
          named("de-DE", "German (Germany)"),
          named("de-AT", "German (Austria)"),
          named("en-GB", "English (United Kingdom)"),
          named("x", "Klingon"),
        ],
        original: named("en-US", "English (United States)"),
      })
    ).toEqual({
      languages: [
        named("lv-LV", "Latvian"),
        named("de-DE", "German (Germany)"),
        named("de-AT", "German (Austria)"),
        named("en-GB", "English (United Kingdom)"),
        named("x", "Klingon"),
      ],
      original: named("en-US", "English (United States)"),
    })
  })

  it("does without the language of the original", () => {
    expect(
      withShortNames({
        languages: [named("lv-LV", "Latvian (Latvia)")],
        original: null,
      })
    ).toEqual({ languages: [named("lv-LV", "Latvian")], original: null })
  })
})
