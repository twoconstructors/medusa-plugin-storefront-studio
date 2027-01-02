/// <reference types="jest" />
import type { DefinitionDescription } from "../../../definitions"
import { withKey } from "../draft/blocks"
import { blockFieldPath, translationPath, type EditedContent } from "../draft/draft-parts"
import { nextMissing, placesOf } from "../draft/places"

const define = (type: string, name: string): DefinitionDescription => ({
  type,
  label: type,
  description: null,
  fields: [
    { name, kind: "text", label: name, required: false, translatable: true },
  ],
  together: [],
  is_addressed: false,
})
const HERO = define("hero", "heading")
const hero = withKey({
  type: "hero",
  locales: null,
  fields: { heading: "Hi" },
  translations: {},
})
const HEADING = blockFieldPath(hero.key, "heading")
const CONTENT: EditedContent = {
  title: "",
  slug: "",
  sales_channel_ids: null,
  fields: { text: "Linen" },
  translations: {},
  blocks: [hero],
}
const pathsIn = (type: string) =>
  placesOf(CONTENT, define(type, "text"), [HERO]).map(({ path }) => path)

describe("the places of a product's description", () => {
  it("are its own fields and then its blocks, without what the product has", () => {
    const paths = pathsIn("product")
    expect(paths[0]).toBe("fields.text")
    expect(paths).toContain(HEADING)
    for (const path of ["title", "slug", "sales_channel_ids"]) {
      expect(paths).not.toContain(path)
    }
  })

  it("have those for search engines last in a page and in a store's type", () => {
    const type = define("shop", "text")
    const fields = [...define("shop", "seo_title").fields, ...type.fields]
    expect(
      placesOf(CONTENT, { ...type, is_addressed: true, fields }, [HERO]).map(
        ({ path }) => path
      )
    ).toEqual([
      "title",
      "slug",
      "fields.text",
      HEADING,
      "sales_channel_ids",
      "fields.seo_title",
    ])
  })

  it("lead to the next missing text from top to bottom", () => {
    const next = (after?: string) =>
      nextMissing(CONTENT, define("product", "text"), [HERO], "de", after)?.path
    const first = translationPath("fields.text", "de")
    expect(next()).toBe(first)
    expect(next(first)).toBe(translationPath(HEADING, "de"))
  })
})
