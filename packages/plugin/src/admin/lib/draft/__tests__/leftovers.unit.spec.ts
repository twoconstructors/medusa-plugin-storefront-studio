/// <reference types="jest" />
/** What a draft still has although its definition does not allow it any more. */
import type {
  ContentError,
  DefinitionDescription,
  FieldDescription,
  FieldKind,
} from "../../../../definitions"
import {
  itemsOf,
  summaryOf,
  withKey,
  type EditedBlock,
  type EditedItem,
} from "../blocks"
import { changesOf } from "../changes"
import { isInUse, labelFromName } from "../../texts/definitions"
import {
  blockFieldPath,
  blockTypePath,
  itemFieldPath,
  leftoverPath,
  ownFieldPath,
  partOf,
  translationPath,
  withParts,
  type EditedContent,
} from "../draft-parts"
import {
  asOwner,
  leftoversOf,
  misfitErrors,
  misfitsIn,
  withoutLeftover,
} from "../leftovers"
import { isUnshowable, misfitOf } from "../misfits"
import { outdatedPaths } from "../outdated"
import { errorsByPath, problemsOf } from "../problems"

const field = (
  name: string,
  kind: FieldKind,
  more: Partial<FieldDescription> = {}
): FieldDescription => ({
  name,
  kind,
  label: name,
  required: false,
  translatable: ["text", "textarea", "rich_text", "link", "image"].includes(kind),
  ...more,
})
const define = (
  type: string,
  ...fields: FieldDescription[]
): DefinitionDescription => ({
  type,
  label: type,
  description: null,
  fields,
  together: [],
})

const PAGE = define("page", field("seo_title", "text"))
const TEAM = define(
  "team",
  field("heading", "text"),
  field("body", "rich_text"),
  field("code", "text", { translatable: false }),
  field("wide", "boolean"),
  field("people", "list", {
    fields: [field("name", "text"), field("site", "link")],
  })
)
const TYPES = [TEAM]
const LOCALES = ["de-DE"]
const text = (value: string) => ({ value, original: "" })

const team = (
  fields: Record<string, unknown>,
  translations: EditedBlock["translations"] = {}
) =>
  withKey({
    id: "team_1",
    type: "team",
    locales: null,
    fields: fields as EditedBlock["fields"],
    translations,
  })
const pageWith = (...blocks: EditedBlock[]): EditedContent => ({
  title: "Us",
  slug: "us",
  sales_channel_ids: null,
  fields: { seo_title: "" },
  translations: {},
  blocks,
})

describe("a value that does not fit", () => {
  it("is found as on the server, but one that is missing fits", () => {
    const wide = field("wide", "boolean")
    expect(misfitOf(wide, "yes")).toMatchObject({ code: "invalid_type" })
    expect(misfitOf(wide, true)).toBeUndefined()
    expect(misfitOf(wide, null)).toBeUndefined()
    const size = field("size", "number", { min: 1, max: 4, default: 2 })
    expect(misfitOf(size, 5)).toMatchObject({ code: "invalid_number" })
    expect(misfitOf(size, 4)).toBeUndefined()
    const side = field("side", "select", {
      options: [{ value: "left", label: "Left" }],
    })
    expect(misfitOf(side, "right")).toMatchObject({ code: "invalid_option" })
    expect(misfitOf(field("body", "rich_text"), "Plain")).toMatchObject({
      code: "invalid_rich_text",
    })
    const people = field("people", "list", { fields: [] })
    expect(misfitOf(people, "Ada")).toMatchObject({ code: "invalid_type" })
    expect(misfitOf(people, ["prod_1"])).toMatchObject({ code: "invalid_type" })
    expect(misfitOf(people, [{ fields: {}, translations: {} }])).toBeUndefined()
  })

  it("stands above its control only when that cannot show it", () => {
    const shows = (kind: FieldKind, value: unknown) =>
      !isUnshowable(field("a", kind), value)
    expect(shows("text", 4)).toBe(true)
    expect(shows("link", "no link")).toBe(true)
    expect(shows("number", "four")).toBe(true)
    expect(shows("text", true)).toBe(false)
    expect(shows("text", ["prod_1"])).toBe(false)
    expect(shows("boolean", "yes")).toBe(false)
    expect(shows("rich_text", "Plain")).toBe(false)
    expect(shows("products", "Plain")).toBe(false)
    expect(shows("list", ["prod_1"])).toBe(false)
    // There is nothing to show of what is empty, whatever kind it is from.
    expect(shows("boolean", "")).toBe(true)
    expect(shows("text", [])).toBe(true)
  })

  it("counts as an empty one for the fields that depend on it", () => {
    const items = field("items", "products", {
      only_when: { field: "wide", value: false },
    })
    const type = define("grid", field("wide", "boolean"), items)
    expect(isInUse(type, items, { wide: true })).toBe(false)
    expect(isInUse(type, items, { wide: "yes" })).toBe(true)
  })

  it("is no summary of its block", () => {
    expect(summaryOf(TEAM, team({ heading: true, body: "Plain" }))).toBe("")
  })
})

describe("leftovers", () => {
  it("are the fields that are gone, unless they are empty", () => {
    const block = team(
      { heading: "Us", motto: "Go", old: "", wide: true },
      { "de-DE": { motto: text("Los"), heading: text("Wir") } }
    )
    const [motto, ...others] = leftoversOf(block, TEAM, LOCALES)
    expect(motto).toEqual({
      name: "motto",
      value: "Go",
      texts: [{ locale: "de-DE", text: "Los" }],
    })
    expect(others).toEqual([])

    const path = blockFieldPath(block.key, "motto")
    const content = withParts(pageWith(block), withoutLeftover(motto, path))
    // As an empty text it would be a new field, which the server refuses.
    expect(content.blocks[0].fields).toEqual({ heading: "Us", old: "", wide: true })
    expect(content.blocks[0].translations["de-DE"]).toEqual({
      heading: text("Wir"),
    })
    expect(labelFromName("job_title")).toBe("Job title")
  })

  it("are translations that no language's form shows", () => {
    const block = team(
      { heading: "Us", code: "A1", body: "" },
      {
        "de-DE": { code: text("B2"), body: text("Plain") },
        "fr-FR": { body: text("Plain"), heading: text("Nous") },
      }
    )
    const leftovers = leftoversOf(block, TEAM, LOCALES)
    expect(leftovers.map(({ name, texts }) => [name, texts])).toEqual([
      ["code", [{ locale: "de-DE", text: "B2" }]],
      // That in German is in the German form.
      ["body", [{ locale: "fr-FR", text: "Plain" }]],
    ])
    const path = blockFieldPath(block.key, "code")
    const content = withParts(pageWith(block), withoutLeftover(leftovers[0], path))
    expect(partOf(content, path)).toBe("A1")
    expect(partOf(content, translationPath(path, "de-DE"))).toBeNull()
  })
})

describe("what an entry of the store's type still has in its own fields", () => {
  const SHOP = define(
    "shop",
    field("phone", "text", { translatable: false }),
    field("hours", "list", {
      fields: [field("days", "text", { translatable: false })],
    })
  )
  const own = (value: string) => ({
    is_enabled: true,
    slug: "",
    fields: { phone: text(value) },
  })
  const content: EditedContent = {
    ...pageWith(),
    fields: {
      phone: "1",
      fax: "2",
      hours: [
        {
          key: "i1",
          fields: { days: "Mon", hours: "9-5" },
          translations: { "de-DE": { days: text("Mo") } },
        },
      ],
    },
    translations: { "de-DE": own("3") },
  }

  it("is left over like that of a block", () => {
    const leftovers = leftoversOf(asOwner(content), SHOP, LOCALES)
    expect(leftovers.map(({ name }) => name)).toEqual(["phone", "fax"])
    const fax = leftovers[1]
    const path = ownFieldPath("fax")
    expect(
      withParts(content, withoutLeftover(fax, path)).fields
    ).not.toHaveProperty("fax")
  })

  it("stops a publish and an undo, also in a list", () => {
    const phone = translationPath(ownFieldPath("phone"), "de-DE")
    const days = translationPath(
      itemFieldPath(ownFieldPath("hours"), "i1", "days"),
      "de-DE"
    )
    const places = misfitsIn(content, SHOP, [], LOCALES).map(
      ({ place }) => place.path
    )
    expect(places).toEqual([phone, days])
    expect(outdatedPaths(content, SHOP, [])).toEqual(
      expect.arrayContaining([
        phone,
        days,
        ownFieldPath("fax"),
        itemFieldPath(ownFieldPath("hours"), "i1", "hours"),
      ])
    )
  })
})

describe("what a publish would refuse", () => {
  const block = team(
    {
      heading: "Us",
      motto: "Go",
      wide: "yes",
      people: [{ fields: { name: "Ada", site: "none" }, translations: {} }],
    },
    { "de-DE": { code: text("B2") } }
  )
  const [ada] = itemsOf(block, "people")
  const path = (name: string) => blockFieldPath(block.key, name)
  const site = itemFieldPath(path("people"), ada.key, "site")
  const gone = withKey({ ...team({ quote: "Hi" }), type: "quote", id: "quote_1" })
  const stored = pageWith(block, gone)
  const misfits = misfitsIn(stored, PAGE, TYPES, LOCALES)

  it("is told before the publish, at the place where it is shown", () => {
    const errors = misfitErrors(misfits, stored, stored)
    expect(
      Object.entries(errors).map(([path, { code }]) => [path, code])
    ).toEqual([
      [path("wide"), "invalid_type"],
      [site, "invalid_link"],
      [blockTypePath(gone.key), "unknown_block"],
      // The field that is gone does not stop it.
      [leftoverPath(path("code")), "not_translatable"],
    ])
  })

  it("is told only of what is still as it is stored", () => {
    const content = withParts(
      { ...stored, blocks: [block] },
      { [path("wide")]: true, [site]: "https://" }
    )
    expect(Object.keys(misfitErrors(misfits, content, stored))).toEqual([
      leftoverPath(path("code")),
    ])
  })

  it("is in the list after one was refused, and leads to its place", () => {
    const at = (path: string, code: ContentError["code"]): ContentError => ({
      path,
      code,
      message: "",
    })
    const errors = [
      at("blocks.quote_1.type", "unknown_block"),
      at("blocks.team_1.fields.wide", "invalid_type"),
      at("blocks.team_1.fields.people.0", "invalid_type"),
      at("blocks.team_1.translations.de-DE.code", "not_translatable"),
    ]
    const problemsIn = (content: EditedContent) =>
      problemsOf(
        { content, unpublished: { errors, content: stored } },
        PAGE,
        TYPES,
        LOCALES,
        []
      )
    expect(Object.keys(errorsByPath(problemsIn(stored)))).toEqual([
      path("wide"),
      path("people"),
      blockTypePath(gone.key),
      leftoverPath(path("code")),
    ])
    const [code] = leftoversOf(block, TEAM, LOCALES).filter(
      ({ name }) => name === "code"
    )
    const settled = withParts(
      { ...stored, blocks: [block] },
      { [path("wide")]: true, ...withoutLeftover(code, path("code")) }
    )
    expect(problemsIn(settled).map(({ place }) => place?.path)).toEqual([
      path("people"),
    ])
  })
})

describe("the changes that are not saved", () => {
  const changes = (before: EditedBlock, parts: Parameters<typeof withParts>[1]) => {
    const stored = pageWith(before)
    const content = withParts(stored, parts)
    return changesOf({ content, stored }, PAGE, TYPES)
  }

  it("name what was taken out", () => {
    const block = team(
      { motto: "Go", heading: "Us" },
      { "de-DE": { motto: text("Los"), code: text("B2") } }
    )
    const [motto, code] = leftoversOf(block, TEAM, LOCALES)
    const path = (name: string) => blockFieldPath(block.key, name)
    const all = changes(block, {
      ...withoutLeftover(motto, path("motto")),
      ...withoutLeftover(code, path("code")),
    })
    expect(all).toHaveLength(3)
    expect(all).toMatchObject([
      { kind: "leftover", name: "motto", field: undefined, locale: undefined },
      { kind: "leftover", name: "motto", locale: "de-DE" },
      { kind: "leftover", name: "code", field: { name: "code" }, locale: "de-DE" },
    ])
    expect(all.some((change) => "value" in change)).toBe(false)
  })

  it("name what replaced a value of another kind", () => {
    const wide = team({ wide: "yes" })
    expect(
      changes(wide, { [blockFieldPath(wide.key, "wide")]: false })
    ).toMatchObject([{ kind: "switch", field: { name: "wide" }, isOn: false }])
    const people = team({ people: "Ada" })
    const path = blockFieldPath(people.key, "people")
    expect(changes(people, { [path]: [] })).toMatchObject([
      { kind: "leftover", field: { name: "people" } },
    ])
  })

  it("have all that a new block of a gone type has", () => {
    const block = withKey({ ...team({ quote: "Hi" }), type: "quote" })
    const people: EditedItem[] = []
    const content = pageWith({ ...block, fields: { ...block.fields, people } })
    expect(
      changesOf({ content, stored: pageWith() }, PAGE, TYPES)
    ).toMatchObject([
      { kind: "added" },
      { kind: "leftover", name: "quote", value: "Hi" },
    ])
  })
})
