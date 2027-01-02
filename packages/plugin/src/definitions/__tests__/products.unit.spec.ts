/** Numbers, products and collections, and a field that counts only sometimes. */
import { checkDraft, checkForPublish, toStoreFields } from "../content"
import {
  define,
  type ContentTypeDefinition,
  type Definition,
} from "../define"
import { describeDefinition } from "../describe"
import { field } from "../fields"
import { listsIn } from "../items"
import { productReferences } from "../products"
import { blockTypes, contentTypes, fillRegistry } from "../registry"

const page = contentTypes.get("page") as ContentTypeDefinition
const productGrid = blockTypes.get("product_grid") as Definition

/**
 * No block of the plugin has products in a list, or a switch that a field depends
 * on. The models are those of others: only what is translatable is read from them.
 */
const looks = define({
  type: "looks",
  label: "Looks",
  model: "StorefrontStudioFaq",
  fields: {
    looks: field.list({
      itemLabel: "Look",
      model: "StorefrontStudioHero",
      fields: {
        has_products: field.boolean(),
        products: field.products({
          required: true,
          onlyWhen: { field: "has_products", value: true },
        }),
        collection: field.collection(),
      },
    }),
  },
})
beforeAll(() =>
  fillRegistry([{ definition: looks, module: "blocks", models: [] }])
)
afterAll(() => fillRegistry([]))

const grid = (fields: Record<string, any>) => ({ id: "g", type: "product_grid", fields })
const CHOSEN = { source: "products", products: ["prod_1"] }

/** The path and code of each error. */
const problems = (block: object, check = checkDraft) =>
  check(page, { title: "Shop", slug: "shop", blocks: [block] }).errors.map(
    ({ path, code }) => `${path} ${code}`
  )
const contentOf = (...blocks: object[]) => {
  const { content, errors } = checkDraft(page, { blocks })
  expect(errors).toEqual([])
  return content!
}

describe("a draft", () => {
  it("has the default of a number, and no products", () => {
    const empty = {
      heading: "",
      source: "products",
      products: [],
      collection: "",
      limit: 8,
    }
    const { blocks } = contentOf(
      { type: "product_grid" },
      grid({ limit: null, products: null, collection: " " })
    )
    expect(blocks.map(({ fields }) => fields)).toEqual([empty, empty])
  })

  it("keeps the products in their order, and what does not count", () => {
    const fields = {
      heading: "New",
      source: "collection",
      products: ["prod_2", "prod_1"],
      collection: "pcol_1",
      limit: 100,
    }
    const { blocks } = contentOf(grid(fields))
    expect(blocks[0]!.fields).toEqual(fields)
    // Not the array that came in.
    expect(blocks[0]!.fields.products).not.toBe(fields.products)
  })

  it.each([0, 101, -1, 1.5, NaN, Infinity, "8", "", true, [8]])(
    "refuses %p as the limit",
    (limit) => {
      expect(problems(grid({ limit }))).toEqual([
        "blocks.g.fields.limit invalid_number",
      ])
    }
  )

  it.each([
    ["prod_1", "invalid_type"],
    [[1], "invalid_type"],
    [[""], "invalid_type"],
    [["a\u0000"], "invalid_type"],
    [[{ id: "prod_1" }], "invalid_type"],
    [["p".repeat(101), "p".repeat(101)], "invalid_id"],
    [["prod_1", "prod_2", "prod_1"], "duplicate_id"],
    [Array.from({ length: 101 }, (_, n) => `prod_${n}`), "too_many_items"],
  ])("refuses %j as products", (products, code) => {
    const expected = [`blocks.g.fields.products ${code}`]
    expect(problems(grid({ products }))).toEqual(expected)
    // Also where they do not count.
    expect(problems(grid({ products, source: "collection" }))).toEqual(expected)
  })

  it("refuses a collection that is no text, or whose id is too long", () => {
    expect(problems(grid({ collection: ["pcol_1"] }))).toEqual([
      "blocks.g.fields.collection invalid_type",
    ])
    expect(problems(grid({ collection: "p".repeat(101) }))).toEqual([
      "blocks.g.fields.collection invalid_id",
    ])
    const longest = "p".repeat(100)
    expect(
      problems(grid({ products: [longest], collection: longest }))
    ).toEqual([])
  })

  it.each(["products", "collection", "limit", "source"])(
    "has no translation of %s",
    (name) => {
      const block = {
        ...grid(CHOSEN),
        translations: { "de-DE": { [name]: { value: "x" } } },
      }
      expect(problems(block)).toEqual([
        `blocks.g.translations.de-DE.${name} not_translatable`,
      ])
    }
  )
})

describe("a publish", () => {
  it("needs only the field that counts", () => {
    const missing = (fields: object) => problems(grid(fields), checkForPublish)
    expect(missing({})).toEqual(["blocks.g.fields.products required"])
    expect(missing({ collection: "pcol_1" })).toEqual([
      "blocks.g.fields.products required",
    ])
    expect(missing({ ...CHOSEN, source: "collection" })).toEqual([
      "blocks.g.fields.collection required",
    ])
    expect(missing(CHOSEN)).toEqual([])
    expect(missing({ source: "collection", collection: "pcol_1" })).toEqual([])
  })

  it("goes by the default when the choice itself is refused", () => {
    expect(problems(grid({ source: "both" }), checkForPublish)).toEqual([
      "blocks.g.fields.source invalid_option",
      "blocks.g.fields.products required",
    ])
  })

  it("does so in an item of a list", () => {
    const block = {
      id: "l",
      type: "looks",
      fields: { looks: [{}, { fields: { has_products: true } }] },
    }
    expect(problems(block, checkForPublish)).toEqual([
      "blocks.l.fields.looks.1.fields.products required",
    ])
  })
})

describe("the Store API form", () => {
  const row = {
    heading: "New",
    source: "products",
    products: ["prod_2", "prod_1"],
    collection: "pcol_1",
    limit: 1,
  }
  const answer = (change: object) =>
    toStoreFields(productGrid, { ...row, ...change }, {
      images: new Map(),
      targets: new Map(),
    })

  it("has every chosen product, or the collection", () => {
    expect(answer({})).toEqual({
      heading: "New",
      source: "products",
      products: [{ id: "prod_2" }, { id: "prod_1" }],
      collection: null,
      limit: 1,
    })
    expect(answer({ source: "collection" })).toEqual({
      heading: "New",
      source: "collection",
      products: [],
      collection: { id: "pcol_1" },
      limit: 1,
    })
  })

  it("has the empty form of what does not pass", () => {
    expect(answer({ products: ["a", "a"], limit: 0 })).toMatchObject({
      products: [],
      limit: 8,
    })
    // As the source that it is returned with says.
    expect(answer({ source: "gone" })).toMatchObject({
      source: "products",
      products: [{ id: "prod_2" }, { id: "prod_1" }],
      collection: null,
    })
  })
})

it("products are no list of items, with or without any", () => {
  expect(listsIn(grid({ products: [] }))).toEqual([])
  expect(listsIn(grid({ products: ["prod_1"] }))).toEqual([])
})

describe("productReferences", () => {
  it("finds what counts, with the path of its field", () => {
    const both = { products: ["prod_1", "prod_2"], collection: "pcol_1" }
    const content = contentOf(
      grid(both),
      { type: "product_grid", fields: { ...both, source: "collection" } },
      { type: "product_grid" },
      { type: "hero", fields: { heading: "prod_9" } },
      {
        id: "l",
        type: "looks",
        fields: {
          looks: [
            { id: "a", fields: { ...both, has_products: true } },
            { id: "b", fields: both },
          ],
        },
      }
    )
    const ids = ["prod_1", "prod_2"]
    const list = "blocks.l.fields.looks"
    expect(productReferences("page", content)).toEqual([
      { kind: "products", ids, path: "blocks.g.fields.products" },
      { kind: "collection", ids: ["pcol_1"], path: "blocks.1.fields.collection" },
      { kind: "products", ids, path: `${list}.a.fields.products` },
      {
        kind: "collection",
        ids: ["pcol_1"],
        path: `${list}.a.fields.collection`,
      },
      {
        kind: "collection",
        ids: ["pcol_1"],
        path: `${list}.b.fields.collection`,
      },
    ])
    // Its type is not there any more, so nobody shows its products.
    const gone = { ...content.blocks[0]!, type: "gone" }
    expect(productReferences("page", { ...content, blocks: [gone] })).toEqual([])
  })
})

describe("the description", () => {
  it("has the range of a number, and what a field depends on", () => {
    const own = { translatable: false }
    expect(describeDefinition(productGrid).fields.slice(2)).toEqual([
      {
        ...own,
        name: "products",
        kind: "products",
        label: "Chosen products",
        required: true,
        only_when: { field: "source", value: "products" },
      },
      {
        ...own,
        name: "collection",
        kind: "collection",
        label: "Collection",
        required: true,
        only_when: { field: "source", value: "collection" },
      },
      {
        ...own,
        name: "limit",
        kind: "number",
        label: "Limit",
        description: "How many products to show at most",
        required: true,
        min: 1,
        max: 100,
        default: 8,
      },
    ])
  })
})
