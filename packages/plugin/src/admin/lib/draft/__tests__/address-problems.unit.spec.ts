import type { ContentError } from "../../../../definitions"
import { addressesElsewhere, addressesInUse } from "../address-problems"
import type { EditedContent } from "../draft-parts"

const DE = "translations.de-DE.slug"
const LV = "translations.lv-LV.slug"
const CODES = ["de-DE", "lv-LV"]

const contentWith = (slugs: Record<string, string>) =>
  ({
    title: "About",
    slug: "about",
    fields: {},
    sales_channel_ids: null,
    blocks: [],
    translations: Object.fromEntries(
      Object.entries(slugs).map(([locale, slug]) => [
        locale,
        { is_enabled: true, slug, title: null, fields: {} },
      ])
    ),
  }) as unknown as EditedContent
const error = (path: string, code = "slug_in_use"): ContentError =>
  ({ path, code, message: "" }) as ContentError
const errorsAt = (...paths: string[]) =>
  Object.fromEntries(paths.map((path) => [path, error(path)]))

const pathsFor = (
  options: Partial<Parameters<typeof addressesElsewhere>[0]>
) =>
  addressesElsewhere({
    content: contentWith({}),
    errors: {},
    listed: [],
    codes: CODES,
    language: undefined,
    isFieldShown: true,
    ...options,
  }).map(({ place }) => place?.path)

describe("addressesElsewhere", () => {
  it("has those that the form does not show", () => {
    const errors = errorsAt("slug", DE, LV)
    const content = contentWith({ "de-DE": "wir", "lv-LV": "mes" })
    expect(pathsFor({ content, errors })).toEqual([DE, LV])
    expect(pathsFor({ content, errors, language: "de-DE" })).toEqual([
      "slug",
      LV,
    ])
    expect(pathsFor({ content, errors, isFieldShown: false })).toEqual([
      "slug",
      DE,
      LV,
    ])
  })

  it("names the original once for the languages that have its address", () => {
    const errors = errorsAt("slug", DE, LV)
    const content = contentWith({ "lv-LV": "mes" })
    expect(pathsFor({ content, errors })).toEqual([LV])
    // Only the language has something else there.
    expect(pathsFor({ errors: errorsAt(DE) })).toEqual([DE])
  })

  it("leaves out what is listed already, and what stops no publish", () => {
    const listed = [{ error: error(DE), place: { path: DE, locale: "de-DE" } }]
    expect(pathsFor({ errors: errorsAt(DE), listed })).toEqual([])
    expect(
      pathsFor({ errors: { [DE]: error(DE, "hidden_address") } })
    ).toEqual([])
  })
})

it("knows in which languages the address is in use", () => {
  const errors = { ...errorsAt("slug", DE), [LV]: error(LV, "invalid_slug") }
  expect([...addressesInUse(errors, CODES)]).toEqual([undefined, "de-DE"])
})
