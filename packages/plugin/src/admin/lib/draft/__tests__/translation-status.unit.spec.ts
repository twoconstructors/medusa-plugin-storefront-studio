import { sumUp, type LanguageStatus } from "../translation-status"

const language = (
  locale: string,
  total: number,
  missing: number,
  outdated = 0,
  is_enabled = true
): LanguageStatus => ({ locale, is_enabled, total, missing, outdated })

describe("sumUp", () => {
  it.each<[string, LanguageStatus[], string, number, number, string[]]>([
    [
      "every text translated",
      [language("de-DE", 3, 0), language("fr-FR", 3, 0)],
      "ready",
      2,
      2,
      [],
    ],
    [
      "one language with a missing text",
      [language("de-DE", 3, 0), language("fr-FR", 3, 1)],
      "incomplete",
      1,
      2,
      ["fr-FR"],
    ],
    [
      "one language without any translation",
      [language("de-DE", 3, 0), language("fr-FR", 3, 3)],
      "incomplete",
      1,
      2,
      ["fr-FR"],
    ],
    [
      "only texts that are out of date",
      [language("de-DE", 3, 0, 3), language("fr-FR", 3, 0, 1)],
      "incomplete",
      0,
      2,
      ["de-DE", "fr-FR"],
    ],
    [
      "no translation at all",
      [language("de-DE", 3, 3), language("fr-FR", 1, 1)],
      "not_started",
      0,
      2,
      ["de-DE", "fr-FR"],
    ],
    [
      "a language that is off",
      [language("de-DE", 3, 0), language("fr-FR", 3, 3, 0, false)],
      "ready",
      1,
      1,
      [],
    ],
    [
      "all languages off",
      [language("de-DE", 3, 3, 0, false), language("fr-FR", 3, 1, 1, false)],
      "ready",
      0,
      0,
      [],
    ],
    ["no texts yet", [language("de-DE", 0, 0)], "ready", 1, 1, []],
  ])("sums up %s", (_, status, state, ready, on, needWork) => {
    const result = sumUp(status)

    expect(result).toMatchObject({ state, ready, on })
    expect(result.needWork.map(({ locale }) => locale)).toEqual(needWork)
  })
})
