/** Both packages are released together, by the steps in `docs/releasing.md`. */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"

const { pinLinks, restoreLinks } = require("../../../../../scripts/pin-readme.cjs")

const ROOT = join(__dirname, "../../../../..")
const read = (path: string) => readFileSync(join(ROOT, path), "utf8")
const [plugin, react] = ["plugin", "storefront"].map((folder) =>
  JSON.parse(read(`packages/${folder}/package.json`))
)

describe("the packages for npm", () => {
  it("have the same version, which the changelog has too", () => {
    expect(react.version).toBe(plugin.version)
    const versions = read("CHANGELOG.md").match(/(?<=^## )\d\S+/gm)
    expect(versions?.[0]).toBe(plugin.version)
  })

  it.each([plugin, react])("can be published: $name", (manifest) => {
    expect(manifest.private).toBeUndefined()
    expect(manifest.license).toBe("MIT")
    expect(manifest.scripts.prepublishOnly).toBe(manifest.scripts.build)
  })
})

/** The address of a heading on GitHub. */
const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-")

const anchorsOf = (path: string) =>
  read(path)
    .split("\n")
    .flatMap((line) => /^#+ (.+)$/.exec(line)?.[1] ?? [])
    .map(anchorOf)

/** Links that lead to no file, or to no heading in it. */
const brokenLinksIn = (path: string) =>
  [...read(path).matchAll(/\]\(([^)\s]+)\)/g)]
    .map(([, link = ""]) => link)
    .filter((link) => !/^(https?|mailto):/.test(link))
    .filter((link) => {
      const [file, anchor] = link.split("#")
      const target = file ? join(dirname(path), file) : path
      const exists = existsSync(join(ROOT, target))
      return !exists || (anchor && !anchorsOf(target).includes(anchor))
    })

describe("the texts for whoever installs them", () => {
  it.each([
    "README.md",
    "CHANGELOG.md",
    "SECURITY.md",
    "packages/plugin/README.md",
    "packages/storefront/README.md",
    "docs/guides/developers.md",
    "docs/guides/editors.md",
    "docs/releasing.md",
    "docs/product-spec.md",
    ...readdirSync(join(ROOT, "docs/reference")).map((name) => `docs/reference/${name}`),
  ])("have no broken links: %s", (path) => {
    expect(brokenLinksIn(path)).toEqual([])
  })
})

describe("the reference", () => {
  it("has each workflow and the names of each event", () => {
    const folder = "packages/plugin/src/workflows"
    const names = readdirSync(join(ROOT, folder))
      .filter((name) => name.endsWith(".ts"))
      .flatMap((name) => [
        ...read(`${folder}/${name}`).matchAll(/^export const (storefrontStudio\w+Workflow|\w+Events)\b/gm),
      ])
      .map(([, name]) => name)
    expect(names.length).toBeGreaterThan(20)
    const page = read("docs/reference/events-and-workflows.md")
    expect(names.filter((name) => !new RegExp(`\\b${name}\\b`).test(page))).toEqual([])
  })
})

describe("the READMEs on npm", () => {
  const at = { root: ROOT, version: "1.2.3" }
  const TAG = "twoconstructors/medusa-plugin-storefront-studio/blob/v1.2.3"

  it.each(["packages/plugin", "packages/storefront"])(
    "lead to the documents of their version: %s",
    (folder) => {
      const text = read(`${folder}/README.md`)
      const pinned = pinLinks(text, { ...at, folder })
      expect(pinned).toContain(`](https://github.com/${TAG}/CHANGELOG.md)`)
      // None is left that npm would lead to the default branch.
      expect(pinned).not.toMatch(/\]\(\.\.?\//)
      expect(pinLinks(pinned, { ...at, folder })).toBe(pinned)
      expect(restoreLinks(pinned, { folder })).toBe(text)
    }
  )

  it("keep an anchor, and lead to a folder as one", () => {
    const folder = "packages/plugin"
    const pin = (link: string) => pinLinks(`[a](${link})`, { ...at, folder })
    expect(pin("#set-up")).toBe("[a](#set-up)")
    expect(pin("../storefront/README.md#menus")).toBe(
      `[a](https://github.com/${TAG}/packages/storefront/README.md#menus)`
    )
    expect(pin("../../apps/storefront")).toBe(
      `[a](https://github.com/${TAG.replace("blob", "tree")}/apps/storefront)`
    )
    expect(() => pin("../gone.md")).toThrow("../gone.md")
  })

  it.each([plugin, react])("are pinned when packed: $name", ({ scripts }) => {
    expect(scripts.prepack).toBe("node ../../scripts/pin-readme.cjs pin")
    expect(scripts.postpack).toBe("node ../../scripts/pin-readme.cjs restore")
  })
})

describe("going back a version", () => {
  it("takes as many runs as the guide says: one for each migration", () => {
    // `db:rollback` takes back one at a time. Version 0.1.0 came with 14. A new
    // migration belongs to the row of the version that is not released yet.
    const runs = [
      ...read("docs/guides/developers.md").matchAll(/^\| 0\.\d+\.x \| 0\.\d+\.x \| (\d+) \|/gm),
    ].map(([, count]) => Number(count))
    const migrations = readdirSync(
      join(ROOT, "packages/plugin/src/modules/storefront-studio/migrations")
    ).filter((name) => /^Migration\d+\.ts$/.test(name))
    expect(runs.reduce((sum, count) => sum + count, 14)).toBe(migrations.length)
  })
})
