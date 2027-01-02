// What the checks of the packed packages share: packing them as `pnpm publish` does,
// and a folder with nothing of this workspace in it.
const { spawnSync } = require("node:child_process")
const { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } = require("node:fs")
const { tmpdir } = require("node:os")
const { join } = require("node:path")

const ROOT = join(__dirname, "..")
const PLUGIN = "medusa-plugin-storefront-studio"
const REACT = "medusa-storefront-studio-react"

/** Runs a command line, which Windows needs to find `pnpm`. Throws when it fails. */
function run(line, cwd = ROOT, env = {}) {
  console.log(`> ${line}`)
  const { status } = spawnSync(line, {
    cwd,
    shell: true,
    stdio: "inherit",
    env: { ...process.env, MEDUSA_DISABLE_TELEMETRY: "1", ...env },
  })
  if (status !== 0) {
    throw new Error(`"${line}" failed.`)
  }
}

/** An empty folder outside of the workspace. What an earlier run left there goes. */
function emptyFolder(name) {
  const folder = join(tmpdir(), `storefront-studio-${name}`)
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  mkdirSync(folder, { recursive: true })
  return folder
}

const write = (folder, files) => {
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(
      join(folder, name),
      typeof content === "string" ? content : JSON.stringify(content, null, 2)
    )
  }
}

const manifestOf = (folder) =>
  JSON.parse(readFileSync(join(folder, "package.json"), "utf8"))

/** Packs both packages, and gives back the address of each file for an install. */
function pack() {
  const folder = emptyFolder("packed")
  run("pnpm build:packages")
  for (const dir of ["plugin", "storefront"]) {
    run(`pnpm pack --pack-destination "${folder}"`, join(ROOT, "packages", dir))
  }
  const files = readdirSync(folder)
  return Object.fromEntries(
    [PLUGIN, REACT].map((name) => {
      const file = files.find((file) => file.startsWith(`${name}-`))
      return [name, `file:${join(folder, file).replaceAll("\\", "/")}`]
    })
  )
}

module.exports = { PLUGIN, REACT, ROOT, emptyFolder, manifestOf, pack, run, write }
