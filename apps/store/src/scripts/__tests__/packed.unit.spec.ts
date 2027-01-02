/** What `pnpm test:package` and `pnpm test:update` look for, without an install. */
const { entriesOf, importsOf } = require("../../../../../scripts/test-package.cjs")
const { differences, valueOf } = require("../../../../../scripts/test-update.cjs")

describe("The entries of a package", () => {
  it("are all that its exports name, but no path below them", () => {
    const exports = {
      "./package.json": "./package.json",
      ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
      "./*": "./src/*.js",
      "./modules/*": "./src/modules/*/index.js",
    }
    const files = [
      "src/blocks.js",
      "src/blocks.d.ts",
      "src/api/route.js",
      "src/modules/studio/index.js",
      "src/modules/studio/service.js",
    ]
    expect(entriesOf("plugin", { exports }, files)).toEqual([
      "plugin/package.json",
      "plugin",
      "plugin/blocks",
      "plugin/modules/studio",
    ])
  })

  it("import what stands at the start of a line, and what is loaded later", () => {
    const code = `import { a } from "one";
import * as b from 'two/three';
import "four";
const c = () => import("five");
const text = "an import from \\"six\\"";`
    expect(importsOf(code)).toEqual(["one", "two/three", "four", "five"])
  })
})

describe("An update", () => {
  const before = { title: "About", blocks: [{ id: "a", text: "Hi" }], end: null }

  it("may add to an answer", () => {
    const after = { ...before, blocks: [{ ...before.blocks[0], more: 1 }], more: 1 }
    expect(differences(before, after)).toEqual([])
  })

  it.each([
    [{ title: "About us" }, '.title was "About" and is "About us"'],
    [{ title: undefined }, '.title was "About" and is undefined'],
    [{ blocks: [] }, ".blocks had 1 and has 0"],
    [{ blocks: null }, ".blocks is gone"],
    [{ end: "today" }, '.end was null and is "today"'],
  ])("may not change it to %j", (change, difference) => {
    expect(differences(before, { ...before, ...change })).toEqual([difference])
  })

  it("is not tested with a kind of field that nobody fills", () => {
    expect(() => valueOf({ name: "place", kind: "map" }, {})).toThrow('kind "map"')
  })
})
