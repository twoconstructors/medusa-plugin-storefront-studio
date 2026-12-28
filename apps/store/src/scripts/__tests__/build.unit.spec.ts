/** A build is reused only when a new one would be the same. */
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

const build = require("../../../../../scripts/build.cjs")

describe("Reusing a build", () => {
  let root: string
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const isBuilt = (env = {}) => build.isBuilt(root, "apps/store", env)

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "build-"))
    execFileSync("git", ["init", "-q"], { cwd: root })
    write(".gitignore", ".medusa/\n.env\nnode_modules/\n")
    write("pnpm-lock.yaml", "1")
    write("packages/plugin/package.json", '{ "name": "plugin" }')
    write("packages/plugin/src/index.ts", "1")
    write(
      "apps/store/package.json",
      '{ "name": "store", "dependencies": { "plugin": "workspace:*" } }'
    )
    write("apps/store/src/index.ts", "1")
    write("apps/store/.env", "A=1")
    write("apps/store/.medusa/server/index.js", "1")
    build.markBuilt(root, "apps/store", build.inputsOf(root, "apps/store", {}))
  })

  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it("reuses it when nothing changed", () => {
    expect(isBuilt()).toBe(true)
  })

  it.each([
    ["a file", "apps/store/src/index.ts"],
    ["a new file", "apps/store/src/new.ts"],
    ["a package that it uses", "packages/plugin/src/index.ts"],
    ["the lockfile", "pnpm-lock.yaml"],
    ["the local settings", "apps/store/.env"],
    ["what was built", "apps/store/.medusa/server/index.js"],
    ["a file beside what was built", "apps/store/.medusa/server/new.js"],
  ])("builds again after a change of %s", (_, path) => {
    write(path, "changed")
    expect(isBuilt()).toBe(false)
  })

  it.each(["apps/store/src/index.ts", "apps/store/.medusa/server"])(
    "builds again when %s is gone",
    (path) => {
      rmSync(join(root, path), { recursive: true })
      expect(isBuilt()).toBe(false)
    }
  )

  it("builds again with another variable that a build reads", () => {
    expect(isBuilt({ NODE_ENV: "production" })).toBe(false)
    expect(isBuilt({ EDITOR: "vim" })).toBe(true)
  })

  it.each([
    "apps/store/integration-tests/browser/a.spec.ts",
    "apps/store/.medusa/server/static/uploaded.jpg",
  ])("reuses it after a change of %s, which no build has", (path) => {
    write(path, "changed")
    expect(isBuilt()).toBe(true)
  })
})
