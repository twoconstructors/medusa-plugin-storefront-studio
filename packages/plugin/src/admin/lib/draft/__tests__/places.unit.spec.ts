/// <reference types="jest" />
import type { DefinitionDescription, FieldKind } from "../../../../definitions"
import { countTexts } from "../../../../definitions/translation-counts"
import { itemsOf, withKey, type EditedItem } from "../blocks"
import {
  blockFieldPath,
  itemFieldPath,
  translationPath,
  withParts,
  type EditedContent,
} from "../draft-parts"
import { countBlock, countItem, nextMissing } from "../places"

const define = (
  type: string,
  kinds: Record<string, FieldKind>
): DefinitionDescription => ({
  type,
  label: type,
  description: null,
  fields: Object.entries(kinds).map(([name, kind]) => ({
    name,
    kind,
    label: name,
    required: false,
    translatable: kind !== "boolean",
  })),
  together: [],
})

const PAGE = define("page", { seo_title: "text", seo_text: "textarea" })
const HERO = define("hero", {
  image: "image",
  heading: "text",
  link: "link",
  text: "rich_text",
  is_wide: "boolean",
})

const hero = (locales: string[] | null = null) =>
  withKey({
    type: "hero",
    locales,
    fields: { image: "i", heading: "Hi", link: "/a", text: "", is_wide: true },
    translations: {},
  })
const [shown, notShown, last] = [hero(), hero(["original"]), hero(["de"])]
const CONTENT: EditedContent = {
  title: "About",
  slug: "about",
  sales_channel_ids: null,
  fields: { seo_title: "Us", seo_text: " " },
  translations: {},
  blocks: [shown, notShown, last],
}

const german = (path: string) => translationPath(path, "de")
const TITLE = german("title")
const [FIRST, , LAST] = CONTENT.blocks.map(({ key }) =>
  german(blockFieldPath(key, "heading"))
)
const SEO = german("fields.seo_title")

const next = (content: EditedContent, after?: string) =>
  nextMissing(content, PAGE, [HERO], "de", after)

describe("nextMissing", () => {
  it("goes from top to bottom over what counts, and then starts again", () => {
    const visited: string[] = []
    let after: string | undefined
    for (let index = 0; index < 5; index++) {
      after = next(CONTENT, after)?.path
      visited.push(after ?? "")
    }
    expect(visited).toEqual([TITLE, FIRST, LAST, SEO, TITLE])
    // As many as are counted.
    const [{ missing }] = countTexts(CONTENT, ["de"], {
      type: PAGE,
      blockTypes: [HERO],
    })
    expect(missing).toBe(4)
  })

  it("goes on from a place that is not missing, and ends with the last one", () => {
    const text = { value: "X", original: "Old" }
    const some = withParts(CONTENT, { [FIRST]: text, [SEO]: text })
    expect(next(some, FIRST)).toMatchObject({
      path: LAST,
      block: last,
      locale: "de",
    })
    expect(next(some, SEO)?.path).toBe(TITLE)
    expect(next(some, "title")?.path).toBe(TITLE)
    expect(next(withParts(some, { [TITLE]: text, [LAST]: text }))).toBeUndefined()
  })
})

describe("in a list", () => {
  const FAQ = define("faq", { heading: "text", questions: "list" })
  FAQ.fields[1] = {
    ...FAQ.fields[1],
    translatable: false,
    fields: define("item", { question: "text", answer: "textarea" }).fields,
  }
  const faq = withKey({
    type: "faq",
    locales: null,
    fields: {
      heading: "Help",
      questions: [
        { fields: { question: "A", answer: "" }, translations: {} },
        {
          fields: { question: "B", answer: "Yes" },
          translations: { de: { question: { value: "B", original: "Old" } } },
        },
      ],
    },
    translations: {},
  })
  const content: EditedContent = { ...CONTENT, blocks: [faq, last] }
  const [a, b] = itemsOf(faq, "questions")
  const list = blockFieldPath(faq.key, "questions")

  it("goes from the block into its items, and out of them again", () => {
    const visited: string[] = []
    let after: string | undefined
    for (let index = 0; index < 6; index++) {
      const place = nextMissing(content, PAGE, [FAQ, HERO], "de", after)
      after = place?.path
      visited.push(after ?? "")
    }
    expect(visited).toEqual([
      TITLE,
      german(blockFieldPath(faq.key, "heading")),
      german(itemFieldPath(list, a.key, "question")),
      german(itemFieldPath(list, b.key, "answer")),
      LAST,
      SEO,
    ])
    expect(
      nextMissing(content, PAGE, [FAQ, HERO], "de", visited[1])
    ).toMatchObject({ block: faq, item: a, definition: { type: "faq.items.questions" } })
  })

  it("counts the texts of one item, where its block is shown", () => {
    const count = (item: EditedItem, block = faq) =>
      countItem(block, "questions", item, FAQ, "de")
    expect(count(a)).toMatchObject({ total: 1, missing: 1, outdated: 0 })
    expect(count(b)).toMatchObject({ total: 2, missing: 1, outdated: 1 })
    expect(count(b, { ...faq, locales: ["original"] })).toMatchObject({
      total: 0,
    })
    // As many as in the block, beside its heading.
    expect(countBlock(faq, [FAQ], "de")).toMatchObject({ total: 4, missing: 3 })
  })
})

describe("countBlock", () => {
  it("counts a block's texts only where it is shown", () => {
    expect(countBlock(shown, [HERO], "de")).toMatchObject({
      total: 1,
      missing: 1,
    })
    expect(countBlock(notShown, [HERO], "de")).toMatchObject({ total: 0 })
  })
})
