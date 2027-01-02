/// <reference types="jest" />
import {
  blockTypes,
  contentTypes,
  describeDefinition,
  type FieldKind,
} from "../../../../definitions"
import { fieldRows } from "../field-rows"

const rowsOf = (kinds: Record<string, FieldKind>, together: string[][] = []) =>
  fieldRows({
    fields: Object.entries(kinds).map(([name, kind]) => ({
      name,
      kind,
      label: name,
      required: false,
      translatable: true,
    })),
    together,
  }).map((row) => row.map(({ name }) => name))

describe("fieldRows", () => {
  it("has the author and the date of a post in one row, as they are drawn", () => {
    expect(
      fieldRows(describeDefinition(contentTypes.get("post")!)).map((row) =>
        row.map(({ name }) => name)
      )
    ).toEqual([
      ["excerpt"],
      ["cover"],
      ["categories"],
      ["author", "date"],
      ["seo_title"],
      ["seo_description"],
      ["seo_image"],
      ["hide_from_search"],
    ])
  })

  it("lays the plugin's own blocks out as they are drawn", () => {
    const rows = Object.fromEntries(
      [...blockTypes].map(([type, definition]) => [
        type,
        fieldRows(describeDefinition(definition)).map((row) =>
          row.map(({ name }) => name)
        ),
      ])
    )
    expect(rows).toEqual({
      hero: [["heading"], ["text"], ["image"], ["button_label", "button_link"]],
      product_grid: [
        ["heading"],
        ["source"],
        ["products"],
        ["collection"],
        ["limit"],
      ],
      image_with_text: [
        ["image"],
        ["heading"],
        ["text"],
        ["image_side", "button_label"],
        ["button_link"],
      ],
      rich_text: [["content"]],
      faq: [["heading"], ["questions"]],
      contact_form: [["heading"], ["intro"], ["success_message"]],
      call_to_action: [["heading"], ["text"], ["button_label", "button_link"]],
    })
  })

  it("puts nothing high beside a choice, and never three in a row", () => {
    expect(rowsOf({ a: "select", b: "image" })).toEqual([["a"], ["b"]])
    expect(rowsOf({ a: "select", b: "date" })).toEqual([["a", "b"]])
    expect(rowsOf({ a: "text", b: "select" })).toEqual([["a"], ["b"]])
    expect(rowsOf({ a: "select", b: "select", c: "select" })).toEqual([
      ["a", "b"],
      ["c"],
    ])
  })

  it("puts nothing beside a field that others depend on", () => {
    const own = { required: true, translatable: false }
    const rows = fieldRows({
      fields: [
        { ...own, name: "side", kind: "select", label: "Side" },
        { ...own, name: "limit", kind: "number", label: "Limit" },
        { ...own, name: "source", kind: "select", label: "Source" },
        {
          ...own,
          name: "size",
          kind: "number",
          label: "Size",
          only_when: { field: "source", value: "a" },
        },
      ],
      together: [],
    })
    expect(rows.map((row) => row.map(({ name }) => name))).toEqual([
      ["side", "limit"],
      ["source"],
      ["size"],
    ])
  })

  it("puts nothing beside a list", () => {
    const kinds = { a: "select", b: "list", c: "text" } as const
    expect(rowsOf(kinds, [["b", "c"]])).toEqual([["a"], ["b"], ["c"]])
  })

  it("pairs two that belong together only when one follows the other", () => {
    const kinds = { a: "text", b: "text", c: "link" } as const
    expect(rowsOf(kinds, [["b", "c"]])).toEqual([["a"], ["b", "c"]])
    expect(rowsOf(kinds, [["a", "c"]])).toEqual([["a"], ["b"], ["c"]])
    expect(rowsOf(kinds, [["a", "b", "c"]])).toEqual([["a"], ["b"], ["c"]])
  })
})
