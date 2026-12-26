/// <reference types="jest" />
/** What the editor does with a block whose products it cannot change yet. */
import {
  blockTypes,
  contentTypes,
  describeDefinition,
  type BlockValues,
  type DraftContent,
} from "../../../definitions"
import {
  copyOf,
  hasContent,
  newBlock,
  summaryOf,
  withKey,
  withoutKeys,
  type EditedBlock,
} from "../blocks"
import { changesOf } from "../changes"
import { hasControl, isInUse } from "../definitions"
import { differingValues, type EditedContent } from "../draft-parts"
import { isSameDraft } from "../same-draft"

const GRID = describeDefinition(blockTypes.get("product_grid")!)
const PAGE = describeDefinition(contentTypes.get("page")!)
const field = (name: string) =>
  GRID.fields.find((field) => field.name === name)!

const grid = (fields: BlockValues, known?: EditedBlock) =>
  withKey(
    {
      id: "sfproductgrid_1",
      type: "product_grid",
      locales: null,
      fields,
      translations: {},
    },
    known
  )
const pageWith = (block: EditedBlock): EditedContent => ({
  title: "Shop",
  slug: "shop",
  sales_channel_ids: null,
  fields: {},
  translations: {},
  blocks: [block],
})

describe("a product grid", () => {
  it("starts with a limit and without products, which is no content", () => {
    const block = newBlock(GRID)
    expect(block.fields).toEqual({
      heading: "",
      source: "products",
      products: [],
      collection: "",
      limit: 8,
    })
    const has = (fields: BlockValues) =>
      hasContent({ ...block, fields: { ...block.fields, ...fields } }, GRID)
    expect(has({})).toBe(false)
    expect(has({ limit: 4 })).toBe(true)
    expect(has({ products: ["prod_1"] })).toBe(true)
    expect(has({ collection: "pcol_1" })).toBe(true)
  })

  it("keeps its products and its limit, also in a copy", () => {
    const fields = { products: ["prod_2", "prod_1"], limit: 4 }
    const block = grid(fields)
    expect(withoutKeys(block).fields).toEqual(fields)
    expect(withoutKeys(copyOf(block)).fields).toEqual(fields)
    expect(summaryOf(GRID, block)).toBe("")
  })

  it("has only its heading and its source in the form", () => {
    expect(GRID.fields.filter(hasControl).map(({ name }) => name)).toEqual([
      "heading",
      "source",
    ])
    const stored = pageWith(grid({ heading: "New", products: [], limit: 8 }))
    const [before] = stored.blocks
    const now = { heading: "Newer", products: ["prod_1"], limit: 4 }
    const content = pageWith(grid(now, before))
    expect(changesOf({ content, stored }, PAGE, [GRID])).toMatchObject([
      { kind: "field", field: { name: "heading" }, text: "Newer" },
    ])
  })

  it("needs the products or the collection, by its source", () => {
    const inUse = (name: string, values: BlockValues) =>
      isInUse(GRID, field(name), values)
    expect(inUse("products", {})).toBe(true)
    expect(inUse("collection", {})).toBe(false)
    expect(inUse("products", { source: "collection" })).toBe(false)
    expect(inUse("collection", { source: "collection" })).toBe(true)
    expect(inUse("limit", { source: "collection" })).toBe(true)
  })
})

describe("chosen products", () => {
  it.each([
    [["prod_1"], ["prod_2", "prod_1"]],
    [["prod_1", "prod_2"], ["prod_2", "prod_1"]],
    // Without any, they look like a list without items.
    [["prod_1"], []],
    [[], ["prod_1"]],
  ])("that were %j are not the same as %j", (before, products) => {
    const stored = pageWith(grid({ products: before }))
    const [block] = stored.blocks
    const content = pageWith(grid({ products }, block))
    expect(differingValues(content, stored)).toEqual([
      `blocks.${block.key}.fields.products`,
    ])
    const draft = ({ blocks, ...own }: EditedContent): DraftContent => ({
      ...own,
      blocks: blocks.map(withoutKeys),
    })
    expect(isSameDraft(draft(stored), draft(content))).toBe(false)
    expect(isSameDraft(draft(content), draft(content))).toBe(true)
  })
})
