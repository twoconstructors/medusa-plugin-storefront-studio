/** `pnpm test:medusa` tests what is in the working tree, on the version it is given. */
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

const { copyWorkspace, onMedusa } = require("../../../../../scripts/on-medusa.cjs")

describe("The copy of the workspace", () => {
  let folder: string
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
  const read = (path: string) => readFileSync(join(folder, path), "utf8")
  const copy = () => copyWorkspace(join(folder, "root"), join(folder, "copy"))

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "on-medusa-"))
    write("root/.gitignore", ".medusa/\n.env\n")
    write("root/apps/store/.env.template", "A=template")
    write("root/src/a.ts", "1")
    execFileSync("git", ["init", "-q"], { cwd: join(folder, "root") })
    execFileSync("git", ["add", "."], { cwd: join(folder, "root") })
  })

  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  it("has what is not committed, and not what Git ignores", () => {
    write("root/src/new.ts", "1")
    write("root/.medusa/built.js", "1")
    copy()
    expect(read("copy/src/new.ts")).toBe("1")
    expect(existsSync(join(folder, "copy/.medusa"))).toBe(false)
  })

  it("takes over every change, and keeps its own builds", () => {
    write("root/src/old.ts", "1")
    copy()
    write("copy/.medusa/built.js", "1")
    write("root/src/a.ts", "2")
    rmSync(join(folder, "root/src/old.ts"))
    copy()
    expect(read("copy/src/a.ts")).toBe("2")
    expect(existsSync(join(folder, "copy/src/old.ts"))).toBe(false)
    expect(read("copy/.medusa/built.js")).toBe("1")
  })

  it("takes over a folder that is now a file", () => {
    write("root/src/b/index.ts", "1")
    copy()
    rmSync(join(folder, "root/src/b"), { recursive: true })
    write("root/src/b", "2")
    copy()
    expect(read("copy/src/b")).toBe("2")
  })

  it("has the local settings, or else those of the template", () => {
    copy()
    expect(read("copy/apps/store/.env")).toBe("A=template")
    write("root/apps/store/.env", "A=own")
    copy()
    expect(read("copy/apps/store/.env")).toBe("A=own")
  })
})

describe("The versions in it", () => {
  const dashboard = { "@medusajs/ui": "4.3.0", "react-i18next": "18.0.0" }

  it("are Medusa's, and those of the dashboard where it has one", () => {
    const manifest = {
      name: "store",
      dependencies: { "@medusajs/medusa": "2.25.9", "@medusajs/ui": "4.3.16" },
      devDependencies: { "react-i18next": "18.0.1", jest: "^29.7.0" },
      peerDependencies: { "@medusajs/medusa": "^2.23.0" },
    }
    expect(onMedusa(manifest, "2.23.0", dashboard)).toEqual({
      name: "store",
      dependencies: { "@medusajs/medusa": "2.23.0", "@medusajs/ui": "4.3.0" },
      devDependencies: { "react-i18next": "18.0.0", jest: "^29.7.0" },
      peerDependencies: { "@medusajs/medusa": "^2.23.0" },
    })
  })
})
