/// <reference types="jest" />
/** What the editor does with a block that names products or a collection. */
import {
  blockTypes,
  contentTypes,
  describeDefinition,
  type BlockValues,
  type ContentError,
  type DraftContent,
} from "../../../../definitions"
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
import { isDeciding, isInUse } from "../../texts/definitions"
import {
  blockFieldPath,
  differingValues,
  type EditedContent,
} from "../draft-parts"
import { errorsByPath, problemsOf } from "../problems"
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
    expect(withoutKeys(copyOf(block, GRID, block)).fields).toEqual(fields)
    expect(summaryOf(GRID, block)).toBe("")
  })

  it("lists its changes, with the ids of what is shown by its name", () => {
    const before = { heading: "New", products: ["prod_1", "prod_2"], limit: 8 }
    const stored = pageWith(grid(before))
    const [block] = stored.blocks
    const changes = (fields: BlockValues) =>
      changesOf(
        { content: pageWith(grid({ ...before, ...fields }, block)), stored },
        PAGE,
        [GRID]
      )
    expect(changes({})).toEqual([])
    expect(
      changes({
        source: "collection",
        products: ["prod_2", "prod_1"],
        collection: "pcol_1",
        limit: 4,
      })
    ).toMatchObject([
      { kind: "field", field: { name: "source" }, text: "collection" },
      { kind: "field", field: { name: "products" }, ids: ["prod_2", "prod_1"] },
      { kind: "field", field: { name: "collection" }, ids: ["pcol_1"] },
      { kind: "field", field: { name: "limit" }, text: "4" },
    ])
    // Emptied.
    expect(changes({ products: [] })).toMatchObject([{ text: "", ids: [] }])
    expect(changes({ limit: 4 })[0]).not.toHaveProperty("ids")
  })

  it("has one field that the others depend on", () => {
    const deciding = GRID.fields.filter((field) => isDeciding(GRID, field))
    expect(deciding.map(({ name }) => name)).toEqual(["source"])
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

describe("the problems of a product grid", () => {
  const refused = grid({
    source: "products",
    products: ["prod_1", "prod_10", "prod_2"],
    collection: "pcol_1",
  })
  const FIELDS = "blocks.sfproductgrid_1.fields"
  /** As the server words them. */
  const gone = (id: string) => ({
    path: `${FIELDS}.products`,
    code: "unknown_product" as const,
    message: `There is no product with the id "${id}".`,
  })
  const problems = (
    fields: BlockValues,
    errors: ContentError[] = [gone("prod_1"), gone("prod_10")]
  ) =>
    problemsOf(
      {
        content: pageWith(grid({ ...refused.fields, ...fields }, refused)),
        unpublished: { errors, content: pageWith(refused) },
      },
      PAGE,
      [GRID],
      [],
      []
    )
  const path = blockFieldPath(refused.key, "products")

  it("has one for each product that is gone, with a place of its own", () => {
    const both = problems({})
    expect(both.map(({ place }) => [place?.path, place?.product])).toEqual([
      [`${path}.prod_1`, "prod_1"],
      [`${path}.prod_10`, "prod_10"],
    ])
    expect(Object.keys(errorsByPath(both))).toEqual([
      `${path}.prod_1`,
      `${path}.prod_10`,
    ])
    // The same one twice is one.
    expect(problems({}, [gone("prod_1"), gone("prod_1")])).toHaveLength(1)
  })

  it("loses one only when that product is taken out", () => {
    const left = (products: string[]) =>
      problems({ products }).map(({ place }) => place?.product)
    expect(left(["prod_10", "prod_1"])).toEqual(["prod_1", "prod_10"])
    expect(left(["prod_1", "prod_2"])).toEqual(["prod_1"])
    expect(left(["prod_2", "prod_3"])).toEqual([])
  })

  it("loses those of the source that is not shown now", () => {
    expect(problems({ source: "collection" })).toEqual([])
    const required = {
      path: `${FIELDS}.products`,
      code: "required" as const,
      message: "",
    }
    expect(problems({}, [required])).toHaveLength(1)
    expect(problems({ source: "collection" }, [required])).toEqual([])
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
