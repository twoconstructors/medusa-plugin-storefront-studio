/// <reference types="jest" />
import type {
  DefinitionDescription,
  DraftBlock,
  DraftContent,
  FieldKind,
} from "../../../../definitions"
import { itemsOf, withItems, withKey, type EditedBlock } from "../blocks"
import { changesOf, groupChanges } from "../changes"
import { itemDefinition } from "../../texts/definitions"
import { plainTextOf } from "../plain-rich-text"
import { isSameDraft } from "../same-draft"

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
    translatable: true,
  })),
  together: [],
})

const PAGE = define("page", { seo_title: "text", hidden: "boolean" })
const HERO = define("hero", { heading: "text", image: "image", link: "link" })

const hero = (fields: DraftBlock["fields"], id?: string): DraftBlock => ({
  ...(id !== undefined && { id }),
  type: "hero",
  locales: null,
  fields,
  translations: {},
})

const CONTENT = {
  title: "About",
  slug: "about",
  sales_channel_ids: null,
  fields: { seo_title: "", hidden: false },
  translations: {},
  blocks: [],
} satisfies DraftContent

const doc = (...content: object[]) => JSON.stringify({ type: "doc", content })
const text = (text: string, href?: string) => ({
  type: "text",
  text,
  ...(href && { marks: [{ type: "link", attrs: { href } }] }),
})
const paragraph = (...content: object[]) => ({ type: "paragraph", content })
const list = (type: string, ...items: object[][]) => ({
  type,
  content: items.map((content) => ({ type: "listItem", content })),
})

describe("changesOf", () => {
  it("lists the page's own changes, and none of what is the same", () => {
    const stored = { ...CONTENT, blocks: [withKey(hero({ heading: "A" }))] }
    expect(changesOf({ content: stored, stored }, PAGE, [HERO])).toEqual([])
    const content = {
      ...stored,
      title: "",
      slug: "us",
      sales_channel_ids: ["sc_1"],
      fields: { seo_title: "Us", hidden: true },
    }
    expect(changesOf({ content, stored }, PAGE, [HERO])).toMatchObject([
      { kind: "title", text: "" },
      { kind: "slug", text: "us" },
      { kind: "channels" },
      { kind: "field", field: { name: "seo_title" }, text: "Us" },
      { kind: "switch", field: { name: "hidden" }, isOn: true },
    ])
  })

  it("tells a block that was added, removed, changed and moved apart", () => {
    const [a, b, c] = ["A", "B", "C"].map((heading) => withKey(hero({ heading })))
    const added = withKey(hero({ heading: "New", image: "image_1", link: "" }))
    const changed = { ...c, fields: { heading: "Cc" } }
    const stored = { ...CONTENT, blocks: [a, b, c] }

    const all = { ...CONTENT, blocks: [changed, added, a] }
    expect(changesOf({ content: all, stored }, PAGE, [HERO])).toEqual([
      expect.objectContaining({ kind: "field", block: changed, text: "Cc" }),
      { kind: "added", block: added },
      expect.objectContaining({ kind: "field", block: added, text: "New" }),
      // By its id. The list shows its name.
      expect.objectContaining({ kind: "field", block: added, text: "image_1" }),
      { kind: "removed", block: b },
      { kind: "order" },
    ])
    // The others only close the gap.
    const without = { ...CONTENT, blocks: [b, c] }
    expect(changesOf({ content: without, stored }, PAGE, [HERO])).toEqual([
      { kind: "removed", block: a },
    ])
  })

  it("lists that a block is limited to languages, and that it is not any more", () => {
    const block = withKey(hero({ heading: "A" }))
    const limited = { ...block, locales: ["lv-LV"] }
    const changesFrom = (before: EditedBlock[], now: EditedBlock) =>
      changesOf(
        {
          content: { ...CONTENT, blocks: [now] },
          stored: { ...CONTENT, blocks: before },
        },
        PAGE,
        [HERO]
      )
    expect(changesFrom([block], limited)).toEqual([
      { kind: "blockLanguages", block: limited },
    ])
    expect(changesFrom([limited], block)).toEqual([
      { kind: "blockLanguages", block },
    ])
    expect(changesFrom([limited], limited)).toEqual([])
    // Such as a copy that is not stored yet.
    expect(changesFrom([], limited).slice(0, 2)).toEqual([
      { kind: "added", block: limited },
      { kind: "blockLanguages", block: limited },
    ])
  })

  it("lists the channels only when they are others, in whatever order", () => {
    const changesIn = (now: string[] | null, before: string[] | null) =>
      changesOf(
        {
          content: { ...CONTENT, blocks: [], sales_channel_ids: now },
          stored: { ...CONTENT, blocks: [], sales_channel_ids: before },
        },
        PAGE,
        []
      )
    const changed = [{ kind: "channels" }]
    expect(changesIn(["b", "a"], ["a", "b"])).toEqual([])
    expect(changesIn(["b"], ["a", "b"])).toEqual(changed)
    expect(changesIn(["b", "c"], ["a", "b"])).toEqual(changed)
    // All of them, and none.
    expect(changesIn(null, [])).toEqual(changed)
    expect(changesIn([], null)).toEqual(changed)
    expect(changesIn(null, null)).toEqual([])
  })

  it("are one group for each block in each language, and one for each setting", () => {
    const [a, b] = ["A", "B"].map((heading) =>
      withKey(hero({ heading, link: "/" }))
    )
    const stored = { ...CONTENT, blocks: [a, b] }
    const german = { heading: { value: "Aa", original: "A" } }
    const content = {
      ...stored,
      title: "Us",
      fields: { seo_title: "Us", hidden: true },
      translations: {
        de: {
          fields: {},
          slug: "",
          is_enabled: true,
          title: { value: "Wir", original: "Us" },
        },
      },
      blocks: [
        {
          ...a,
          fields: { heading: "Aa", link: "/a" },
          locales: ["de"],
          translations: { de: german, lv: german },
        },
        { ...b, fields: { heading: "B", link: "/b" } },
      ],
    } as never
    const groups = groupChanges(changesOf({ content, stored }, PAGE, [HERO]))
    expect(
      groups.map((group) => [
        "block" in group[0] && group[0].block?.key,
        "locale" in group[0] ? group[0].locale : undefined,
        ...group.map(({ kind }) => kind),
      ])
    ).toEqual([
      [false, undefined, "title"],
      [undefined, undefined, "field"],
      [undefined, undefined, "switch"],
      [a.key, undefined, "blockLanguages", "field", "field"],
      [b.key, undefined, "field"],
      [false, "de", "title"],
      [a.key, "de", "field"],
      [a.key, "lv", "field"],
    ])
  })

  it("lists a choice only when it is another one", () => {
    const type = define("hero", { side: "select" })
    type.fields[0].options = [
      { value: "left", label: "Left" },
      { value: "right", label: "Right" },
    ]
    const changesIn = (before: DraftBlock["fields"], now: DraftBlock["fields"]) => {
      const block = withKey(hero(before))
      const stored = { ...CONTENT, blocks: [block] }
      const content = { ...stored, blocks: [withKey(hero(now), block)] }
      return changesOf({ content, stored }, PAGE, [type])
    }
    expect(changesIn({}, { side: "left" })).toEqual([])
    expect(changesIn({ side: "right" }, { side: "left" })).toMatchObject([
      { kind: "field", field: { name: "side" }, text: "left" },
    ])

    const added = withKey(hero({ side: "left" }))
    const content = { ...CONTENT, blocks: [added] }
    const stored = { ...CONTENT, blocks: [] }
    expect(changesOf({ content, stored }, PAGE, [type])).toEqual([
      { kind: "added", block: added },
    ])
  })

  describe("in a list", () => {
    const FAQ = define("faq", { heading: "text", questions: "list" })
    FAQ.fields[1].fields = define("item", { question: "text", answer: "textarea" })
      .fields
    const item = (question: string, answer = "") => ({
      fields: { question, answer },
      translations: {},
    })
    const faq = withKey({
      ...hero({ heading: "", questions: [item("A"), item("B"), item("C")] }),
      type: "faq",
    })
    const [a, b, c] = itemsOf(faq, "questions")
    const changesIn = (now: EditedBlock, ...stored: EditedBlock[]) =>
      changesOf(
        {
          content: { ...CONTENT, blocks: [now] },
          stored: { ...CONTENT, blocks: stored },
        },
        PAGE,
        [FAQ]
      )

    it("tells an item that was added, removed, changed and moved apart", () => {
      const { key } = withKey(faq)
      const added = { ...item("D", "So."), key }
      const changed = { ...c, fields: { question: "Cc", answer: "" } }
      const now = withItems(faq, "questions", [changed, added, a])
      const definition = itemDefinition(FAQ, FAQ.fields[1])
      const own = { definition, block: now }
      expect(changesIn(now, faq)).toEqual([
        expect.objectContaining({ kind: "field", ...own, item: changed, text: "Cc" }),
        { kind: "added", ...own, item: added },
        expect.objectContaining({ kind: "field", ...own, item: added, text: "D" }),
        expect.objectContaining({ kind: "field", ...own, item: added, text: "So." }),
        { kind: "removed", ...own, item: b },
        { kind: "itemOrder", definition: FAQ, field: FAQ.fields[1], block: now },
      ])
      expect(changesIn(faq, faq)).toEqual([])
      expect(changesIn(withItems(faq, "questions", [b, c]), faq)).toMatchObject([
        { kind: "removed", item: a },
      ])
    })

    it("counts how deep an item of a tree is as its place", () => {
      const TREE = define("faq", { heading: "text", questions: "list" })
      const [, list] = TREE.fields
      list.depth_field = "depth"
      list.fields = [
        { ...FAQ.fields[0], name: "question" },
        { ...FAQ.fields[0], name: "depth", kind: "number", translatable: false },
      ]
      const at = (depth: number) =>
        withItems(faq, "questions", [
          a,
          { ...b, fields: { question: "B", depth } },
        ])
      const now = at(1)
      expect(
        changesOf(
          {
            content: { ...CONTENT, blocks: [now] },
            stored: { ...CONTENT, blocks: [at(0)] },
          },
          PAGE,
          [TREE]
        )
      ).toEqual([
        { kind: "itemOrder", definition: TREE, field: list, block: now },
      ])
    })

    it("has the translations of an item, in a language that only it names", () => {
      const text = (value: string, original = "A") => ({ value, original })
      const withGerman = (question: object, answer?: object) =>
        withItems(faq, "questions", [
          {
            ...a,
            translations: { de: { question, ...(answer && { answer }) } },
          } as typeof a,
          b,
          c,
        ])
      const stored = withGerman(text("Alt"), text("Ja"))
      const typed = withGerman(text("Neu"))
      const [item] = itemsOf(typed, "questions")
      expect(changesIn(typed, stored)).toMatchObject([
        { kind: "field", locale: "de", item, text: "Neu" },
        { kind: "field", locale: "de", item, field: { name: "answer" }, text: "" },
      ])
      const old = withGerman(text("Alt", "Aa"), text("Ja"))
      const kept = withGerman({ ...text("Alt"), replaces: "X" }, text("Ja"))
      for (const [block, before, kind] of [
        [stored, old, "confirmed"],
        [old, stored, "unconfirmed"],
        [kept, stored, "kept"],
        [stored, kept, "unkept"],
      ] as const) {
        expect(changesIn(block, before)).toMatchObject([
          { kind, locale: "de", item: { key: a.key } },
        ])
      }
    })

    it("has only the texts of the items in a block that was added", () => {
      expect(changesIn(faq)).toMatchObject([
        { kind: "added", block: faq },
        { kind: "field", item: a, text: "A" },
        { kind: "field", item: b, text: "B" },
        { kind: "field", item: c, text: "C" },
      ])
    })
  })
})

describe("changesOf, in other languages", () => {
  const text = (value: string, original: string) => ({ value, original })
  const inLanguage = (parts: object) => ({ is_enabled: true, slug: "", fields: {}, ...parts })

  it("lists what was typed, emptied and marked as correct, by language", () => {
    const block = withKey(hero({ heading: "A", link: "/a" }))
    const stored = {
      ...CONTENT,
      translations: {
        lv: inLanguage({ title: text("Par", "Old") }),
        de: inLanguage({ fields: { seo_title: text("Wir", "Us") } }),
      },
      blocks: [block],
    }
    const changed = {
      ...block,
      translations: { de: { link: text("/de", "/a") } },
    }
    const content = {
      ...stored,
      title: "Us",
      translations: {
        lv: inLanguage({ title: text("Par", "Us") }),
        de: inLanguage({ title: text("Wir", "Us") }),
      },
      blocks: [changed],
    }
    expect(changesOf({ content, stored }, PAGE, [HERO])).toMatchObject([
      { kind: "title", text: "Us" },
      { kind: "title", locale: "de", text: "Wir" },
      {
        kind: "field",
        locale: "de",
        block: changed,
        field: { name: "link" },
        text: "/de",
      },
      { kind: "field", locale: "de", field: { name: "seo_title" }, text: "" },
      { kind: "confirmed", locale: "lv" },
    ])
  })

  it("lists a text that was kept over the one in Medusa", () => {
    const withTitle = (title: object) => ({
      ...CONTENT,
      blocks: [],
      translations: { de: inLanguage({ title }) },
    })
    const stored = withTitle(text("Wir", "Us"))
    const content = withTitle({ ...text("Wir", "Us"), replaces: "Uns" })
    expect(changesOf({ content, stored }, PAGE, [HERO])).toMatchObject([
      { kind: "kept", locale: "de" },
    ])
    expect(
      changesOf({ content, stored: { ...CONTENT, blocks: [] } }, PAGE, [HERO])
    ).toMatchObject([{ kind: "title", locale: "de", text: "Wir" }])
  })

  it("lists what an undo takes back when the text stays the same", () => {
    const withTitle = (title?: object) => ({
      ...CONTENT,
      title: "Us",
      blocks: [],
      translations: { de: inLanguage(title ? { title } : {}) },
    })
    const correct = withTitle(text("Wir", "Us"))
    const outdated = withTitle(text("Wir", "We"))
    const kept = withTitle({ ...text("Wir", "Us"), replaces: "Uns" })
    const keptEmpty = withTitle({ ...text("", "Us"), replaces: "Uns" })
    for (const [content, stored, kind] of [
      [outdated, correct, "unconfirmed"],
      [correct, outdated, "confirmed"],
      [correct, kept, "unkept"],
      [withTitle(), keptEmpty, "unkept"],
      [keptEmpty, withTitle(), "kept"],
      // It was confirmed beside the stored title, because the new one is refused.
      [{ ...correct, title: "No!" }, outdated, "confirmed"],
    ] as const) {
      expect(changesOf({ content, stored }, PAGE, [HERO])).toContainEqual(
        expect.objectContaining({ kind, locale: "de" })
      )
    }
  })

  it("lists addresses and switches, but no language that has nothing", () => {
    const stored = {
      ...CONTENT,
      blocks: [],
      translations: { lv: inLanguage({ slug: "par", is_enabled: false }) },
    }
    const content = {
      ...stored,
      translations: {
        lv: inLanguage({}),
        de: inLanguage({ slug: "wir", is_enabled: false }),
        fr: inLanguage({}),
      },
    }
    expect(changesOf({ content, stored }, PAGE, [HERO])).toEqual([
      { kind: "language", locale: "de", isOn: false },
      { kind: "slug", locale: "de", text: "wir" },
      { kind: "language", locale: "lv", isOn: true },
      { kind: "slug", locale: "lv", text: "" },
    ])
  })
})

describe("plainTextOf", () => {
  it("keeps lines, lists and the addresses of links", () => {
    expect(
      plainTextOf(
        doc(
          { type: "heading", attrs: { level: 2 }, content: [text("Us")] },
          paragraph(text("One"), { type: "hardBreak" }, text("two")),
          list(
            "orderedList",
            [
              paragraph(text("First")),
              list("bulletList", [paragraph(text("a"))], [paragraph(text("b"))]),
            ],
            [paragraph(text("Second"))]
          ),
          paragraph(
            text("See "),
            text("our "),
            text("shop", "/shop"),
            text(" or "),
            text("https://a.b", "https://a.b")
          )
        )
      )
    ).toBe(
      "Us\n\nOne\ntwo\n\n1. First\n   - a\n   - b\n2. Second\n\nSee our shop (/shop) or https://a.b"
    )
  })

  it("gives an empty text for none, and what it cannot read as it is", () => {
    expect(plainTextOf("")).toBe("")
    expect(plainTextOf("{")).toBe("{")
  })
})

describe("isSameDraft", () => {
  const sent: DraftContent = {
    ...CONTENT,
    title: "  ",
    translations: { de: { is_enabled: false, slug: "x", fields: {} } },
    blocks: [hero({ heading: "A" }, "b1"), hero({ link: " /shop " })],
  }
  /** As the server makes it, with the keys in the order of the database. */
  const stored: DraftContent = {
    ...sent,
    title: "",
    translations: { de: { fields: {}, slug: "x", is_enabled: false } },
    blocks: [
      hero({ image: "", heading: "A" }, "b1"),
      hero({ heading: "", link: "/shop" }, "b2"),
    ],
  }

  it("knows what the server made of a draft", () => {
    expect(isSameDraft(stored, sent)).toBe(true)
  })

  it("knows it by the items of a list too, also without their ids", () => {
    const item = (id: string | undefined, question: string) => ({
      ...(id !== undefined && { id }),
      fields: { question },
      translations: {},
    })
    const faq = (questions?: DraftBlock["fields"][string]): DraftContent => ({
      ...CONTENT,
      blocks: [hero({ heading: "", ...(questions && { questions }) }, "b1")],
    })
    const kept = faq([item("a", "Why?"), item("b", "How?")])
    expect(isSameDraft(kept, faq([item("a", "Why?"), item(undefined, "How?")])))
      .toBe(true)
    // The server fills in a list that was missing.
    expect(isSameDraft(faq([]), faq())).toBe(true)
    for (const other of [
      faq([item("a", "Why?"), item("c", "How?")]),
      faq([item("b", "How?"), item("a", "Why?")]),
      faq([item("a", "Why?"), item(undefined, "Who?")]),
      faq([item("a", "Why?")]),
      faq([]),
      faq(),
    ]) {
      expect(isSameDraft(kept, other)).toBe(false)
    }
  })

  it("sees every other difference", () => {
    const [first, second] = stored.blocks
    const others: Partial<DraftContent>[] = [
      { title: "B" },
      { sales_channel_ids: [] },
      { fields: { ...stored.fields, hidden: true } },
      { translations: {} },
      { blocks: [first] },
      { blocks: [second, first] },
      { blocks: [{ ...first, id: "b3" }, second] },
      { blocks: [{ ...first, locales: ["de"] }, second] },
      { blocks: [first, { ...second, type: "rich_text" }] },
    ]
    for (const other of others) {
      expect(isSameDraft({ ...stored, ...other }, sent)).toBe(false)
    }
  })
})

describe("the own fields of a store's type", () => {
  const SHOP = define("shop_location", { phone: "text", open: "boolean" })

  it("have a change for what is gone, and for a value that does not fit", () => {
    const stored = { ...CONTENT, fields: { phone: "1", open: true, fax: "2" } }
    const content = { ...CONTENT, fields: { phone: "1", open: "yes" } }
    expect(changesOf({ content, stored }, SHOP, [])).toMatchObject([
      { kind: "leftover", name: "open", value: "yes" },
      { kind: "leftover", name: "fax", field: undefined },
    ])
    // Not of ours, whose forms do not show it.
    expect(changesOf({ content: stored, stored: CONTENT }, PAGE, [])).toEqual([])
  })
})
