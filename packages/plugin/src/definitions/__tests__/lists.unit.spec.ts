import {
  checkDraft,
  checkForPublish,
  storeImageIds,
  storeLinks,
  toStoreFields,
} from "../content"
import { define, listsOf, type ContentTypeDefinition } from "../define"
import { describeDefinition } from "../describe"
import { field } from "../fields"
import { imageReferences } from "../images"
import { linkReferences } from "../link-references"
import { withoutIds } from "../items"
import { blockTypes, contentTypes, fillRegistry } from "../registry"
import { withoutReplaces } from "../replaces"
import { countByLanguage } from "../translation-counts"

const page = contentTypes.get("page") as ContentTypeDefinition

/**
 * No block of the plugin has an image in a list. The models are those of others:
 * only what is translatable is read from them.
 */
const gallery = define({
  type: "gallery",
  label: "Gallery",
  model: "StorefrontStudioFaq",
  fields: {
    slides: field.list({
      itemLabel: "Slide",
      model: "StorefrontStudioHero",
      fields: {
        image: field.image({ required: true }),
        button_label: field.text(),
        button_link: field.link(),
      },
    }),
    heading: field.text(),
  },
})
beforeAll(() =>
  fillRegistry([{ definition: gallery, module: "blocks", models: [] }])
)
afterAll(() => fillRegistry([]))

type Question = {
  id?: unknown
  fields?: unknown
  translations?: unknown
  [key: string]: unknown
}
const faq = (questions: unknown, more: object = {}) => ({
  id: "faq_1",
  type: "faq",
  fields: { heading: "Help", questions },
  ...more,
})
const question = (id: string, more: Question = {}) => ({
  id,
  fields: { question: "Why?", answer: "So." },
  ...more,
})

const COMPLETE = { title: "Help", slug: "help" }
/** The path and code of each error. */
const problems = (blocks: unknown[], check = checkDraft) =>
  check(page, { ...COMPLETE, blocks }).errors.map(
    ({ path, code }) => `${path} ${code}`
  )
const contentOf = (blocks: unknown[]) => {
  const { content, errors } = checkDraft(page, { ...COMPLETE, blocks })
  expect(errors).toEqual([])
  return content!
}

describe("a list in a draft", () => {
  it("is stored with every field of each item, in its order", () => {
    const { blocks } = contentOf([
      faq([
        question("b", {
          translations: { "de-de": { question: { value: "Warum?" } } },
        }),
        { fields: { question: " " } },
        {},
      ]),
      { type: "faq" },
      { type: "faq", fields: { questions: null } },
    ])
    expect(blocks[0]!.fields).toEqual({
      heading: "Help",
      questions: [
        {
          id: "b",
          fields: { question: "Why?", answer: "So." },
          translations: {
            "de-DE": { question: { value: "Warum?", original: "Why?" } },
          },
        },
        { fields: { question: "", answer: "" }, translations: {} },
        { fields: { question: "", answer: "" }, translations: {} },
      ],
    })
    expect(blocks[1]!.fields.questions).toEqual([])
    expect(blocks[2]!.fields.questions).toEqual([])
  })

  it("is refused with the path of what is wrong, in a publish too", () => {
    const blocks = [
      faq([
        question("a", { note: "x", rank: 1 }),
        { fields: { question: 1, nope: "x" } },
        "Why?",
        question("c", {
          fields: [],
          translations: { "de-DE": { answer: { value: "a\u0000" }, nope: {} } },
        }),
        question("", { translations: { de_DE: {} } }),
      ]),
      { type: "faq", fields: { questions: { 0: {} } } },
    ]
    const expected = [
      "blocks.faq_1.fields.questions.a.note unknown_field",
      "blocks.faq_1.fields.questions.a.rank unknown_field",
      "blocks.faq_1.fields.questions.1.fields.nope unknown_field",
      "blocks.faq_1.fields.questions.1.fields.question invalid_type",
      "blocks.faq_1.fields.questions.2 invalid_type",
      "blocks.faq_1.fields.questions.c.fields invalid_type",
      "blocks.faq_1.fields.questions.c.translations.de-DE.nope unknown_field",
      "blocks.faq_1.fields.questions.c.translations.de-DE.answer invalid_text",
      "blocks.faq_1.fields.questions.4.id invalid_id",
      "blocks.faq_1.fields.questions.4.translations.de_DE invalid_locale",
      "blocks.1.fields.questions invalid_type",
    ]
    expect(problems(blocks)).toEqual(expected)
    // A publish goes through without a field that its definition does not have.
    const isGone = (problem: string) => problem.endsWith(".nope unknown_field")
    const published = problems(blocks, checkForPublish)
    expect(published).toEqual(
      expect.arrayContaining(expected.filter((problem) => !isGone(problem)))
    )
    expect(published.filter(isGone)).toEqual([])
  })

  it("refuses an id that is there twice, also in another block", () => {
    expect(
      problems([
        faq([question("a"), question("a"), question("faq_1")]),
        faq([question("a")], { id: "faq_2" }),
      ])
    ).toEqual([
      "blocks.faq_1.fields.questions.a.id duplicate_id",
      "blocks.faq_1.fields.questions.faq_1.id duplicate_id",
      "blocks.faq_2.fields.questions.a.id duplicate_id",
    ])
  })

  it("has at most 100 items, and no translation as a whole", () => {
    expect(problems([faq(Array(100).fill({}))])).toEqual([])
    expect(problems([faq(Array(101).fill({}))])).toEqual([
      "blocks.faq_1.fields.questions too_many_items",
    ])
    expect(
      problems([
        faq([], { translations: { "de-DE": { questions: { value: "x" } } } }),
      ])
    ).toEqual([
      "blocks.faq_1.translations.de-DE.questions not_translatable",
    ])
  })
})

describe("a list that is published", () => {
  it("needs an item when it is required, and what each item needs", () => {
    const check = (questions: unknown[]) =>
      problems([faq(questions)], checkForPublish)
    expect(check([])).toEqual(["blocks.faq_1.fields.questions required"])
    expect(check([question("a"), {}])).toEqual([
      "blocks.faq_1.fields.questions.1.fields.question required",
      "blocks.faq_1.fields.questions.1.fields.answer required",
    ])
    expect(check([question("a")])).toEqual([])
    expect(problems([{ type: "gallery" }], checkForPublish)).toEqual([])
    expect(
      problems(
        [{ type: "gallery", fields: { slides: [{ id: "s" }] } }],
        checkForPublish
      )
    ).toEqual(["blocks.0.fields.slides.s.fields.image required"])
  })

  it("does not say that it is empty when its items were refused", () => {
    expect(problems([faq(["x"])], checkForPublish)).toEqual([
      "blocks.faq_1.fields.questions.0 invalid_type",
    ])
  })
})

describe("the Store API form of a list", () => {
  const image = (name: string) => ({
    url: `/${name}.png`,
    alt: "",
    width: 1,
    height: 1,
  })
  const row = { id: "g", heading: "Shoes", slides: "a column of another" }
  const items = {
    slides: [
      {
        row: { id: "s2", image: "img_1", button_link: "/a", block_id: "g" },
        translations: { image: "img_2", button_label: "Mehr" },
      },
      { row: { id: "s1", image: "img_3", button_link: "javascript:x" } },
    ],
  }

  it("has the id and the fields of each item, each in the language or not", () => {
    const images = new Map([
      ["img_1", image("one")],
      ["img_2", image("two")],
    ])
    expect(
      toStoreFields(gallery, row, { images, targets: new Map() }, { heading: "Schuhe" }, items)
    ).toEqual({
      heading: "Schuhe",
      slides: [
        {
          id: "s2",
          fields: {
            image: image("two"),
            button_label: "Mehr",
            button_link: { url: "/a" },
          },
        },
        {
          id: "s1",
          // There is no such image, and no such link is safe.
          fields: { image: null, button_label: "", button_link: null },
        },
      ],
    })
    images.delete("img_2")
    expect(toStoreFields(gallery, row, { images, targets: new Map() }, {}, items)).toMatchObject({
      slides: [{ fields: { image: image("one") } }, {}],
    })
    expect(toStoreFields(gallery, row, { images, targets: new Map() })).toMatchObject({ slides: [] })
  })

  it("needs the images of its items", () => {
    expect(storeImageIds(gallery, row, {}, items)).toEqual([
      "img_2",
      "img_1",
      "img_3",
    ])
    expect(storeImageIds(gallery, row)).toEqual([])
  })
})

describe("what goes through content", () => {
  it("finds the images in a list, with their paths", () => {
    const content = contentOf([
      {
        id: "g",
        type: "gallery",
        fields: {
          slides: [
            {
              id: "s1",
              fields: { image: "img_1", button_label: "img_9" },
              translations: {
                "de-DE": { image: { value: "img_2" } },
                "fr-FR": { image: { value: "", replaces: "img_9" } },
              },
            },
            { fields: { image: "img_1" } },
            {},
          ],
        },
      },
      faq([question("a", { fields: { question: "img_9" } })]),
    ])
    expect(imageReferences("page", content)).toEqual([
      { id: "img_1", path: "blocks.g.fields.slides.s1.fields.image", locale: null },
      {
        id: "img_2",
        path: "blocks.g.fields.slides.s1.translations.de-DE.image",
        locale: "de-DE",
      },
      { id: "img_1", path: "blocks.g.fields.slides.1.fields.image", locale: null },
    ])
    // Its type is not there any more, so nobody shows its images.
    const gone = { ...content.blocks[0]!, type: "gone" }
    expect(imageReferences("page", { ...content, blocks: [gone] })).toEqual([])
  })

  it("finds the targets of links in the list of a store's block", () => {
    const content = contentOf([
      {
        id: "g",
        type: "gallery",
        fields: {
          slides: [
            {
              id: "s1",
              fields: { button_link: "page:sfentry_1" },
              translations: { "de-DE": { button_link: { value: "/de" } } },
            },
            { id: "s2", fields: { button_link: "/typed" } },
          ],
        },
      },
    ])
    expect(linkReferences("page", content)).toEqual([
      {
        value: "page:sfentry_1",
        kind: "page",
        id: "sfentry_1",
        path: "blocks.g.fields.slides.s1.fields.button_link",
        locale: null,
      },
    ])
    const slides = [
      { row: { id: "s1", button_link: "page:sfentry_1" } },
      { row: { id: "s2", button_link: "/typed" } },
    ]
    expect(storeLinks(gallery, {}, {}, { slides })).toEqual(["page:sfentry_1"])
    const targets = new Map([
      ["page:sfentry_1", { url: "/about", name: "About" }],
    ])
    const sources = { images: new Map(), targets }
    expect(
      toStoreFields(gallery, {}, sources, {}, { slides }).slides
    ).toMatchObject([
      { fields: { button_link: { url: "/about" } } },
      { fields: { button_link: { url: "/typed" } } },
    ])
  })

  it("counts the texts of the items where their block is shown", () => {
    const definitions = {
      type: describeDefinition(page),
      blockTypes: [...blockTypes.values()].map(describeDefinition),
    }
    const translations = {
      "de-DE": {
        question: { value: "Warum?" },
        answer: { value: "Darum.", original: "Because." },
      },
      // Named by an item only.
      "et-EE": { question: { value: "Miks?" } },
    }
    const counted = (locales: string[] | null) =>
      countByLanguage(
        contentOf([
          faq(
            [
              question("a", { translations }),
              { fields: { question: "How?", answer: "" } },
            ],
            { locales }
          ),
          {
            type: "gallery",
            fields: { slides: [{ fields: { image: "i", button_link: "/a" } }] },
          },
        ]),
        definitions
      ).map(({ locale, total, missing, outdated }) => [
        locale,
        total,
        missing,
        outdated,
      ])
    // The title, the heading, two questions and an answer.
    expect(counted(null)).toEqual([
      ["de-DE", 5, 3, 1],
      ["et-EE", 5, 4, 0],
      [null, 5, 5, 0],
    ])
    expect(counted(["et-EE"])).toEqual([
      ["de-DE", 1, 1, 0],
      ["et-EE", 5, 4, 0],
      [null, 1, 1, 0],
    ])
  })

  it("takes off the ids and what was decided about Medusa's texts", () => {
    const content = contentOf([
      faq([
        question("a", {
          translations: {
            "de-DE": {
              question: { value: "Warum?", replaces: "Wieso?" },
              answer: { value: "", replaces: "Darum." },
            },
          },
        }),
      ]),
    ])
    const [block] = withoutReplaces(content).blocks
    const item = {
      id: "a",
      fields: { question: "Why?", answer: "So." },
      translations: {
        "de-DE": { question: { value: "Warum?", original: "Why?" } },
      },
    }
    expect(block!.fields.questions).toEqual([item])

    const { id: _id, ...copy } = item
    expect(withoutIds(block!)).toEqual({
      type: "faq",
      locales: null,
      fields: { heading: "Help", questions: [copy] },
      translations: {},
    })
    // The original is as it was.
    expect(block!.id).toBe("faq_1")
    expect(block!.fields.questions).toEqual([item])
  })
})

describe("a list in a content type", () => {
  const settings = contentTypes.get("settings") as ContentTypeDefinition
  const link = (id: string, more: object = {}) => ({
    id,
    fields: { network: "x", link: "https://x.example.com" },
    ...more,
  })
  const german = (texts: object) => ({ translations: { "de-DE": texts } })

  it("has its items at the entry's own path", () => {
    const fields = {
      site_name: "Shop",
      social_links: [
        link("a", german({ link: { value: "nope" }, network: { value: "x" } })),
        link("a"),
        {},
      ],
    }
    const problemsIn = (check: typeof checkDraft) =>
      check(settings, { fields }).errors.map(
        ({ path, code }) => `${path} ${code}`
      )
    const expected = [
      "fields.social_links.a.translations.de-DE.network not_translatable",
      "fields.social_links.a.translations.de-DE.link invalid_link",
      "fields.social_links.a.id duplicate_id",
    ]
    expect(problemsIn(checkDraft).sort()).toEqual([...expected].sort())
    expect(problemsIn(checkForPublish).sort()).toEqual(
      [...expected, "fields.social_links.2.fields.link required"].sort()
    )
  })

  it("shares its ids with the blocks", () => {
    const type: ContentTypeDefinition = {
      ...page,
      fields: { links: settings.fields.social_links! },
    }
    const { errors } = checkDraft(type, {
      fields: { links: [link("a"), link("b")] },
      blocks: [faq([question("b")], { id: "a" })],
    })
    expect(errors.map(({ path, code }) => `${path} ${code}`).sort()).toEqual([
      "blocks.a.fields.questions.b.id duplicate_id",
      "blocks.a.id duplicate_id",
    ])
  })

  it("keeps what the stored draft has and no option allows any more", () => {
    const { content } = checkDraft(settings, {
      fields: { social_links: [link("a")] },
    })
    const old = {
      ...content!,
      fields: {
        ...content!.fields,
        social_links: [
          { id: "a", fields: { network: "gone", link: "" }, translations: {} },
        ],
      },
    }
    const again = checkDraft(settings, { fields: old.fields }, old)
    expect(again.errors).toEqual([])
    expect(again.warnings).toMatchObject([
      { path: "fields.social_links.a.fields.network", code: "invalid_option" },
    ])
    expect(again.content!.fields.social_links).toEqual(old.fields.social_links)
  })

  it("is counted, and loses what was decided about Medusa's texts", () => {
    const type: ContentTypeDefinition = {
      ...page,
      fields: { questions: blockTypes.get("faq")!.fields.questions! },
    }
    const { content } = checkDraft(type, {
      title: "Help",
      fields: {
        questions: [
          question(
            "a",
            german({ question: { value: "Warum?", replaces: "Wieso?" } })
          ),
        ],
      },
    })
    const counts = countByLanguage(content!, {
      type: describeDefinition(type),
      blockTypes: [],
    })
    // The title, the question and its answer. Only the question names German.
    expect(counts).toMatchObject([
      { locale: "de-DE", total: 3, missing: 2, outdated: 0 },
      { locale: null, total: 3, missing: 3, outdated: 0 },
    ])
    expect(withoutReplaces(content!).fields.questions).toMatchObject([
      german({ question: { value: "Warum?", original: "Why?" } }),
    ])
    expect(JSON.stringify(withoutReplaces(content!))).not.toContain("replaces")
  })
})

describe("the definition of a list", () => {
  it("is described with the fields of its items", () => {
    expect(describeDefinition(gallery).fields[0]).toEqual({
      name: "slides",
      kind: "list",
      label: "Slides",
      required: false,
      translatable: false,
      item_label: "Slide",
      fields: [
        {
          name: "image",
          kind: "image",
          label: "Image",
          required: true,
          translatable: true,
        },
        {
          name: "button_label",
          kind: "text",
          label: "Button label",
          required: false,
          translatable: true,
        },
        {
          name: "button_link",
          kind: "link",
          label: "Button link",
          required: false,
          translatable: true,
        },
      ],
    })
  })

  it("has a model that nothing else of the plugin has", () => {
    const own = [...blockTypes.values()].filter((type) => type !== gallery)
    const models = [...contentTypes.values(), ...own].flatMap((definition) => [
      definition.model,
      ...listsOf(definition).map(([, { model }]) => model),
    ])
    expect(new Set(models).size).toBe(models.length)
  })
})

describe("a list that is a tree", () => {
  const menu = contentTypes.get("menu") as ContentTypeDefinition
  const depthProblems = (...depths: unknown[]) =>
    checkDraft(menu, {
      fields: {
        items: depths.map((depth) => ({ fields: { label: "A", depth } })),
      },
    }).errors.map(({ path, code }) => `${path.split(".")[2]} ${code}`)

  it("goes down one level at a time, and up any number", () => {
    expect(depthProblems()).toEqual([])
    expect(depthProblems(undefined, 1, 2, 2, 0, 1, 0)).toEqual([])
    expect(depthProblems(1)).toEqual(["0 invalid_depth"])
    expect(depthProblems(0, 1, 0, 2, 2, 1)).toEqual(["3 invalid_depth"])
  })

  it("reports a refused depth once, and not those below it", () => {
    expect(depthProblems(0, "1", 2)).toEqual(["1 invalid_number"])
    expect(depthProblems(0, 3, 2)).toEqual(["1 invalid_number"])
  })
})
