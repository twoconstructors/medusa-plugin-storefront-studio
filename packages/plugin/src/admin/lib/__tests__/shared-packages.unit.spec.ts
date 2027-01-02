import { realpathSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"

const root = join(__dirname, "../../../..")
const { peerDependencies } = require(join(root, "package.json")) as {
  peerDependencies: Record<string, string>
}

/** The folder of a package as what is in `from` gets it. */
function folderOf(name: string, from: string): string | undefined {
  const paths = createRequire(join(from, "x.js")).resolve.paths(name) ?? []
  for (const path of paths) {
    try {
      return realpathSync(join(path, name))
    } catch {
      // Not in this one.
    }
  }
  return undefined
}

describe("what the plugin shares with Medusa's dashboard", () => {
  const dashboard = folderOf("@medusajs/dashboard", root) ?? ""
  const { dependencies } = require(join(dashboard, "package.json")) as {
    dependencies: Record<string, string>
  }
  const shared = Object.keys(peerDependencies).filter(
    (name) => name in dependencies
  )

  it("has the packages with a context of their own", () => {
    expect(shared).toEqual(
      expect.arrayContaining([
        "@tanstack/react-query",
        "react-hook-form",
        "react-i18next",
        "react-router-dom",
      ])
    )
  })

  // With a second copy, a form of ours has none of what Medusa's parts of it look for.
  it.each(shared)("has one copy of %s", (name) => {
    const own = folderOf(name, root)
    expect(own).toBeDefined()
    expect(own).toBe(folderOf(name, dashboard))
  })
})
