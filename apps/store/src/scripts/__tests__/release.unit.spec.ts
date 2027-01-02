/** Both packages are released together, by the steps in `docs/releasing.md`. */
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"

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
    "packages/plugin/README.md",
    "packages/storefront/README.md",
    "docs/guides/developers.md",
    "docs/guides/editors.md",
    "docs/releasing.md",
  ])("have no broken links: %s", (path) => {
    expect(brokenLinksIn(path)).toEqual([])
  })
})
