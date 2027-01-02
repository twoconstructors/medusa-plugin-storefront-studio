/** A stored draft whose definitions are gone, have changed or are switched off. */
import {
  checkDraft,
  checkForPublish,
  type DraftBlock,
  type DraftContent,
} from "../content"
import {
  define,
  type ContentTypeDefinition,
  type Definition,
} from "../define"
import { describeBlock } from "../describe"
import { field } from "../fields"
import { imageReferences } from "../images"
import { productReferences } from "../products"
import { blockTypes, contentTypes, fillRegistry } from "../registry"

const page = contentTypes.get("page") as ContentTypeDefinition

/** The models are those of others: only what is translatable is read from them. */
const card = (
  fields: Definition["fields"],
  lineFields: Record<string, ReturnType<typeof field.text>> = {
    heading: field.text(),
    text: field.text(),
  }
) =>
  define({
    type: "card",
    label: "Card",
    model: "StorefrontStudioHero",
    fields: {
      ...fields,
      lines: field.list({
        itemLabel: "Line",
        model: "StorefrontStudioFaqItem",
        fields: lineFields,
      }),
    },
  })
const register = (definition?: Definition, disabled?: string[]) =>
  fillRegistry(
    definition ? [{ definition, module: "blocks", models: [] }] : [],
    disabled
  )
afterAll(() => fillRegistry([]))

const text = (value: string, original: string) => ({ value, original })
const inGerman = <Texts,>(texts: Texts) => ({ "de-DE": texts })

const stored: DraftContent = {
  title: "Shop",
  slug: "shop",
  sales_channel_ids: null,
  fields: {
    seo_title: "",
    seo_description: "",
    seo_image: "",
    hide_from_search: false,
  },
  translations: {},
  blocks: [
    {
      id: "card_1",
      type: "card",
      locales: null,
      fields: {
        heading: "Hello",
        text: "Welcome",
        lines: [
          {
            id: "line_1",
            fields: { question: "Why?", answer: "So." },
            translations: inGerman({ question: text("Warum?", "Why?") }),
          },
        ],
      },
      translations: inGerman({
        heading: text("Hallo", "Hello"),
        text: text("Willkommen", "Welcome"),
      }),
    },
  ],
}
const storedCard = stored.blocks[0]!
const FIELDS = { heading: field.text(), text: field.text() }
const LINE = { question: field.text(), answer: field.text() }

const problems = (found: { path: string; code: string }[]) =>
  found.map(({ path, code }) => `${path} ${code}`)
/** The outcome of a save of these blocks over a stored draft, or of a create. */
const save = (blocks: unknown[], before: DraftContent | null = stored) => {
  const { content, errors, warnings } = checkDraft(
    page,
    { ...stored, blocks },
    before ?? undefined
  )
  return {
    blocks: content?.blocks,
    errors: problems(errors),
    warnings: problems(warnings),
  }
}
const publish = () => {
  const { content, errors, warnings } = checkForPublish(page, stored)
  expect(warnings).toEqual([])
  return { blocks: content?.blocks, errors: problems(errors) }
}
const withFields = (fields: object, more: object = {}) => ({
  ...storedCard,
  ...more,
  fields: { ...storedCard.fields, ...fields },
})

describe("a draft that is saved as it is stored", () => {
  it.each<[string, Definition | undefined, string[], string[]]>([
    [
      "a type that is gone",
      undefined,
      ["blocks.card_1.type unknown_block"],
      ["blocks.card_1.type unknown_block"],
    ],
    [
      "a field that is gone, in the block and in an item",
      card({ heading: field.text() }, { answer: field.text() }),
      [
        "blocks.card_1.fields.text unknown_field",
        "blocks.card_1.fields.lines.line_1.fields.question unknown_field",
        "blocks.card_1.fields.lines.line_1.translations.de-DE.question unknown_field",
        "blocks.card_1.translations.de-DE.text unknown_field",
      ],
      [],
    ],
    [
      "a field of another kind, in the block and in an item",
      card(
        { heading: field.text(), text: field.link() },
        { ...LINE, question: field.richText() }
      ),
      [
        "blocks.card_1.fields.text invalid_link",
        "blocks.card_1.fields.lines.line_1.fields.question invalid_rich_text",
        "blocks.card_1.fields.lines.line_1.translations.de-DE.question invalid_rich_text",
        "blocks.card_1.translations.de-DE.text invalid_link",
      ],
      [
        "blocks.card_1.fields.text invalid_link",
        "blocks.card_1.fields.lines.line_1.fields.question invalid_rich_text",
        "blocks.card_1.fields.lines.line_1.translations.de-DE.question invalid_rich_text",
        "blocks.card_1.translations.de-DE.text invalid_link",
      ],
    ],
    [
      "a field that is the same in every language now",
      { ...card(FIELDS, LINE), model: "StorefrontStudioEntry" },
      [
        "blocks.card_1.translations.de-DE.heading not_translatable",
        "blocks.card_1.translations.de-DE.text not_translatable",
      ],
      [
        "blocks.card_1.translations.de-DE.heading not_translatable",
        "blocks.card_1.translations.de-DE.text not_translatable",
      ],
    ],
    [
      "a list that is another kind of field now",
      {
        ...card(FIELDS),
        fields: { ...FIELDS, lines: field.products() },
      },
      ["blocks.card_1.fields.lines invalid_type"],
      ["blocks.card_1.fields.lines invalid_type"],
    ],
  ])("keeps %s, and warns", (_name, definition, warned, refused) => {
    register(definition)

    // The database does not keep the order of the keys.
    const { translations, fields, ...rest } = structuredClone(storedCard)
    const { lines, ...others } = fields
    expect(
      save([{ translations, fields: { lines, ...others }, ...rest }])
    ).toEqual({ blocks: stored.blocks, errors: [], warnings: warned })

    // A publish refuses the same, with the same path and code.
    expect(publish().errors).toEqual(refused)
    // So does whoever sends it as something new.
    const { id: _id, ...unsaved } = storedCard
    for (const [block, before] of [
      [unsaved, stored],
      [{ ...storedCard, id: "card_2" }, stored],
      [storedCard, null],
    ] as const) {
      const { errors, warnings } = save([block], before)
      // A new translation is refused for the wording of its original too.
      expect(
        errors.filter((problem) => !problem.includes(".original "))
      ).toHaveLength(warned.length)
      expect(warnings).toEqual([])
    }
  })

  it("is published without the fields that are gone", () => {
    register(card({ heading: field.text() }, { answer: field.text() }))

    expect(publish().blocks).toEqual([
      {
        ...storedCard,
        fields: {
          heading: "Hello",
          lines: [
            {
              id: "line_1",
              fields: { answer: "So." },
              translations: { "de-DE": {} },
            },
          ],
        },
        translations: inGerman({ heading: text("Hallo", "Hello") }),
      },
    ])
  })
})

describe("a change of what a definition does not allow", () => {
  it("is refused, but it can be taken out or put right", () => {
    register(card({ heading: field.text(), text: field.link() }, LINE))
    const german = (translation?: object) => ({
      translations: inGerman(translation ? { text: translation } : {}),
    })

    expect(save([withFields({ text: "Bye" }, german())]).errors).toEqual([
      "blocks.card_1.fields.text invalid_link",
    ])
    const changed = german(text("Los", "Welcome"))
    expect(save([withFields({}, changed)]).errors).toEqual([
      "blocks.card_1.translations.de-DE.text invalid_link",
    ])
    expect(save([withFields({ text: "/shop" }, german())])).toMatchObject({
      errors: [],
      warnings: [],
    })
  })

  it("is refused for a field and a type that are gone", () => {
    register(card({ heading: field.text() }, LINE))
    expect(save([withFields({ text: "Bye" })]).errors).toEqual([
      "blocks.card_1.fields.text unknown_field",
    ])
    const { text: _text, ...left } = storedCard.fields
    const without = { ...storedCard, fields: left, translations: {} }
    expect(save([without])).toEqual({
      blocks: [without],
      errors: [],
      warnings: [],
    })

    register()
    for (const block of [
      withFields({ text: "Bye" }),
      { ...storedCard, locales: ["de-DE"] },
      { ...storedCard, translations: {} },
    ]) {
      expect(save([block]).errors).toEqual(["blocks.card_1.type unknown_block"])
    }
    const hero = { type: "hero", fields: { heading: "First" } }
    expect(save([hero, storedCard])).toMatchObject({
      blocks: [{ type: "hero" }, storedCard],
      errors: [],
    })
    expect(save([hero])).toMatchObject({ errors: [], warnings: [] })
  })

  it("is refused for an item in another block than it is stored in", () => {
    register(card(FIELDS, { answer: field.text() }))
    const other = { ...storedCard, id: "card_2", fields: { lines: [] } }
    const before = { ...stored, blocks: [storedCard, other] }
    const moved = [
      withFields({ lines: [] }),
      { ...other, fields: { lines: storedCard.fields.lines } },
    ]
    expect(save(moved, before).errors).toEqual([
      "blocks.card_2.fields.lines.line_1.fields.question unknown_field",
      "blocks.card_2.fields.lines.line_1.translations.de-DE.question unknown_field",
    ])
  })

  it("does not let an id be there twice, also in what is kept", () => {
    register()
    const other = (id: string): DraftBlock => ({ ...storedCard, id })
    const blocks = [storedCard, other("card_2")]
    expect(save(blocks, { ...stored, blocks }).errors).toEqual([
      "blocks.card_2.fields.lines.line_1.id duplicate_id",
    ])
  })
})

describe("a translation", () => {
  const send = (translation: object, fields: object = {}) => {
    register(card({ heading: field.text(), text: field.link() }, LINE))
    const { errors, warnings, blocks } = save([
      withFields(fields, { translations: inGerman({ text: translation }) }),
    ])
    return { errors, warnings, sent: blocks?.[0]!.translations["de-DE"]!.text }
  }
  const PATH = "blocks.card_1.translations.de-DE.text"

  it("can have a wording of the original from before the field changed", () => {
    // Neither needs a new translation to be published.
    for (const fields of [{}, { text: "/shop" }]) {
      const translation = text("/laden", "Welcome")
      const { errors, warnings, sent } = send(translation, fields)
      expect({ errors, sent }).toEqual({ errors: [], sent: translation })
      expect(warnings.join()).not.toContain(PATH)
    }
    expect(send(text("/laden", "Another")).errors).toEqual([
      `${PATH}.original invalid_link`,
    ])
  })

  it("stays when a publish has used up what it overwrites", () => {
    const { warnings, errors } = send({
      ...text("Willkommen", "Welcome"),
      replaces: "Hi",
    })
    expect(errors).toEqual([])
    expect(warnings).toContain(`${PATH} invalid_link`)

    register(card({ heading: field.text() }, LINE))
    const translations = inGerman({
      text: { ...text("Willkommen", "Welcome"), replaces: "Hi" },
    })
    expect(save([withFields({}, { translations })])).toMatchObject({
      errors: [],
      blocks: [
        { translations: inGerman({ text: text("Willkommen", "Welcome") }) },
      ],
    })
  })
})

describe("a block that is switched off", () => {
  const hero = (id?: string) => ({
    ...(id && { id }),
    type: "hero",
    fields: { heading: "Hello" },
  })
  const before = checkDraft(page, { ...stored, blocks: [hero("a")] }).content!

  it("cannot be new, but a stored one can be changed and published", () => {
    register(undefined, ["hero"])

    for (const id of [undefined, "b"]) {
      expect(save([hero("a"), hero(id)], before)).toMatchObject({
        errors: [`blocks.${id ?? 1}.type disabled_block`],
      })
    }
    expect(checkDraft(page, before).errors).toMatchObject([
      { path: "blocks.a.type", code: "disabled_block" },
    ])
    const changed = { ...hero("a"), fields: { heading: "Changed" } }
    expect(save([changed], before)).toMatchObject({
      blocks: [{ fields: { heading: "Changed" } }],
      errors: [],
      warnings: [],
    })
    expect(checkForPublish(page, before).errors).toEqual([])
  })

  it("is described, with the key that says so", () => {
    register(undefined, ["hero"])
    const enabled = [...blockTypes.values()]
      .map(describeBlock)
      .flatMap(({ type, is_enabled }) => (is_enabled ? [type] : []))
    expect(enabled).toHaveLength(blockTypes.size - 1)
    expect(enabled).not.toContain("hero")
  })
})

it("looks for no product and no image in a value of another kind", () => {
  register(
    card({ heading: field.products(), text: field.collection() }, LINE)
  )
  const long = { ...stored, blocks: [withFields({ text: "a".repeat(200) })] }
  expect(productReferences("page", long)).toEqual([])

  register(card({ heading: field.boolean() }, LINE))
  expect(imageReferences("page", stored)).toEqual([])
})
