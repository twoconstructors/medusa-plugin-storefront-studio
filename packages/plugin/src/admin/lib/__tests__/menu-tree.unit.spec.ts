/// <reference types="jest" />
import {
  aboveOf,
  branchAt,
  itemsWith,
  nearestPlace,
  nextPlace,
  positionOf,
  rowsOf,
  rowsWith,
  stepOf,
  type Row,
  type TreeMove,
} from "../menu-tree"

/** `"a >b >>c"` are three items, each below the one before it. */
const itemsIn = (tree: string) =>
  tree.split(" ").map((one) => {
    const key = one.replace(/>/g, "")
    return {
      key,
      fields: { label: key, depth: one.length - key.length },
      translations: {},
    }
  })
const treeOf = (tree: string) => rowsOf(itemsIn(tree), "depth")
const show = (rows: Row[]) =>
  rows.map(({ item, depth }) => ">".repeat(depth) + item.key).join(" ")
const branch = (tree: string, key: string) => branchAt(treeOf(tree), key)!

const TREE = "shop >shirts >table >>cloths >>runner >bath about"

describe("the tree of a menu", () => {
  it("shows no item two levels deeper than the one above it", () => {
    expect(show(treeOf(">>a >>b >>c >>>>d"))).toBe("a >b >>c >>d")
  })

  it("takes a branch out with all that is below it", () => {
    const { own, rest, place } = branch(TREE, "table")
    expect(show(own)).toBe(">table >>cloths >>runner")
    expect(show(rest)).toBe("shop >shirts >bath about")
    expect(place).toEqual({ index: 2, depth: 1 })
    expect(branchAt(treeOf(TREE), "gone")).toBeUndefined()
  })

  it.each<[string, TreeMove, string]>([
    ["table", "up", "shop >table >>cloths >>runner >shirts >bath about"],
    ["table", "down", "shop >shirts >bath >table >>cloths >>runner about"],
    ["about", "up", "about shop >shirts >table >>cloths >>runner >bath"],
    ["about", "in", "shop >shirts >table >>cloths >>runner >bath >about"],
    ["bath", "in", "shop >shirts >table >>cloths >>runner >>bath about"],
    ["table", "out", "shop >shirts >bath table >cloths >runner about"],
    ["cloths", "out", "shop >shirts >table >>runner >cloths >bath about"],
  ])("moves %s %s", (key, move, expected) => {
    const it = branch(TREE, key)
    const place = stepOf(it, move)
    expect(typeof place === "string" ? place : show(rowsWith(it, place))).toBe(
      expected
    )
  })

  it.each<[string, TreeMove, string]>([
    ["shop", "up", "isFirst"],
    ["shirts", "up", "isFirst"],
    ["about", "down", "isLast"],
    ["runner", "down", "isLast"],
    ["shirts", "in", "nothingAbove"],
    ["table", "in", "isDeep"],
    ["runner", "in", "isDeep"],
    ["about", "out", "isOut"],
  ])("does not move %s %s", (key, move, reason) => {
    expect(stepOf(branch(TREE, key), move)).toBe(reason)
  })

  it("keeps a dragged branch where it fits", () => {
    const table = branch(TREE, "table")
    // Three levels at most, and never as the parent of what follows.
    expect(nearestPlace(table, { index: 4, depth: 9 })).toEqual({
      index: 4,
      depth: 1,
    })
    expect(nearestPlace(table, { index: 1, depth: 0 })).toEqual({
      index: 1,
      depth: 1,
    })
    expect(nearestPlace(table, { index: 0, depth: 2 })).toEqual({
      index: 0,
      depth: 0,
    })
    const shop = branch("a >b >>c shop >d >>e z", "shop")
    // Between b and c it would take c over, so it stays on the way back.
    expect(nearestPlace(shop, { index: 2, depth: 0 })).toEqual({
      index: 3,
      depth: 0,
    })
  })

  it("steps over the places in which it does not fit", () => {
    const shop = branch("a >b >>c shop >d >>e z", "shop")
    expect(nextPlace(shop, 3, -1, 0)).toEqual({ index: 0, depth: 0 })
    expect(nextPlace(shop, 0, -1, 0)).toBeUndefined()
    expect(nextPlace(shop, 3, 1, 0)).toEqual({ index: 4, depth: 0 })
    expect(nextPlace(shop, 4, 1, 0)).toBeUndefined()
  })

  it("finds a place for every branch wherever it is dragged", () => {
    const rows = treeOf(TREE)
    for (const { item } of rows) {
      const it = branchAt(rows, item.key)!
      for (let index = -1; index <= rows.length; index++) {
        for (const depth of [-1, 0, 1, 2, 3]) {
          const moved = rowsWith(it, nearestPlace(it, { index, depth }))
          // Each keeps what is below it, and nothing is read as less deep.
          expect(show(rowsOf(itemsWith(moved, "depth"), "depth"))).toBe(
            show(moved)
          )
          const after = branchAt(moved, item.key)!
          expect(after.own.map(({ item }) => item.key)).toEqual(
            it.own.map(({ item }) => item.key)
          )
        }
      }
    }
  })

  it("changes only the items whose depth is another", () => {
    const rows = treeOf(TREE)
    const it = branchAt(rows, "bath")!
    const items = itemsWith(rowsWith(it, { index: 5, depth: 2 }), "depth")
    expect(items[5].fields).toEqual({ label: "bath", depth: 2 })
    expect(items[0]).toBe(rows[0].item)
  })

  it("tells where an item is", () => {
    const rows = treeOf(TREE)
    expect(aboveOf(rows, "runner")).toEqual(["table", "shop"])
    expect(aboveOf(rows, "about")).toEqual([])
    expect(positionOf(rows, "table")).toEqual({
      position: 2,
      count: 3,
      parent: "shop",
    })
    expect(positionOf(rows, "about")).toEqual({
      position: 2,
      count: 2,
      parent: undefined,
    })
  })
})
