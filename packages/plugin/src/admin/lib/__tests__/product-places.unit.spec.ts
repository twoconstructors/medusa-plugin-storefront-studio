/// <reference types="jest" />
import type { DefinitionDescription } from "../../../definitions"
import { withKey } from "../blocks"
import { blockFieldPath, translationPath, type EditedContent } from "../draft-parts"
import { nextMissing, placesOf } from "../places"

const define = (type: string, name: string): DefinitionDescription => ({
  type,
  label: type,
  description: null,
  fields: [
    { name, kind: "text", label: name, required: false, translatable: true },
  ],
  together: [],
  is_addressed: type === "page",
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

  it("are in another order for a page, whose fields are for search engines", () => {
    const paths = pathsIn("page")
    expect(paths.slice(0, 2)).toEqual(["title", "slug"])
    expect(paths.at(-1)).toBe("fields.text")
  })

  it("lead to the next missing text from top to bottom", () => {
    const next = (after?: string) =>
      nextMissing(CONTENT, define("product", "text"), [HERO], "de", after)?.path
    const first = translationPath("fields.text", "de")
    expect(next()).toBe(first)
    expect(next(first)).toBe(translationPath(HEADING, "de"))
  })
})
