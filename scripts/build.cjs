// Builds the workspace's packages or apps, except one whose last build is still
// right: made from the same files, settings and versions, and not changed since.
//   node scripts/build.cjs packages|apps [--force]
const { execFileSync, spawnSync } = require("node:child_process")
const { createHash } = require("node:crypto")
const {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} = require("node:fs")
const { join } = require("node:path")

/** What each build makes. Files that a running app or a type check writes there do not count. */
const OUTPUTS = {
  "packages/plugin": [".medusa/server"],
  "packages/storefront": ["dist"],
  "apps/store": [".medusa/server"],
  "apps/storefront": [".next/BUILD_ID", ".next/server", ".next/static"],
}
const WRITTEN_LATER = /\/\.medusa\/server\/static\//

/** Files of the whole workspace that every build depends on. */
const SHARED = [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  ".npmrc",
  "scripts/build.cjs",
]
/** Not in a build, or without effect on it. */
const NOT_BUILT =
  /\/(integration-tests|__tests__)\/|\.md$|\/(jest|playwright|eslint)\.config\.\w+$/
/** Variables that a build may read. Others would only cause needless builds. */
const VARIABLES = /^(NODE_ENV|MEDUSA_|NEXT_|BACKEND_URL|STOREFRONT_URL|DATABASE_URL|.*_CORS$)/

/** A hash of all that a build is made from, with that of its workspace packages. */
function inputsOf(root, dir, env = process.env) {
  const hash = createHash("sha256")
  const add = (path) => {
    const file = join(root, path)
    hash.update(`${path}\0`)
    hash.update(existsSync(file) ? readFileSync(file) : "gone")
    hash.update("\0")
  }
  hash.update(`${process.version} ${process.platform} ${process.arch}\0`)
  for (const name of Object.keys(env).filter((name) => VARIABLES.test(name)).sort()) {
    hash.update(`${name}=${env[name]}\0`)
  }
  SHARED.forEach(add)
  for (const folder of withDependencies(root, dir)) {
    const files = execFileSync(
      "git",
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", folder],
      { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
    )
    // Git ignores the files with the local settings.
    const settings = readdirSync(join(root, folder))
      .filter((name) => name.startsWith(".env"))
      .map((name) => `${folder}/${name}`)
    const paths = new Set([...files.split("\0").filter(Boolean), ...settings])
    ;[...paths].filter((path) => !NOT_BUILT.test(path)).sort().forEach(add)
  }
  return hash.digest("hex")
}

/** A hash of what a build made, by names, sizes and times; `null` when a part is gone. */
function outputsOf(root, dir) {
  const hash = createHash("sha256")
  const add = (path) => {
    const { mtimeMs, size } = statSync(join(root, path))
    hash.update(`${path} ${size} ${mtimeMs}\0`)
  }
  for (const output of OUTPUTS[dir]) {
    const path = `${dir}/${output}`
    if (!existsSync(join(root, path))) {
      return null
    }
    if (statSync(join(root, path)).isFile()) {
      add(path)
      continue
    }
    readdirSync(join(root, path), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        join(entry.parentPath, entry.name).slice(join(root, "/").length).replaceAll("\\", "/")
      )
      .filter((file) => !WRITTEN_LATER.test(`/${file}`))
      .sort()
      .forEach(add)
  }
  return hash.digest("hex")
}

function withDependencies(root, dir, found = new Set()) {
  if (!found.has(dir)) {
    found.add(dir)
    const { dependencies, devDependencies, peerDependencies } = manifest(root, dir)
    const names = Object.keys({ ...dependencies, ...devDependencies, ...peerDependencies })
    for (const other of Object.keys(OUTPUTS)) {
      if (existsSync(join(root, other)) && names.includes(manifest(root, other).name)) {
        withDependencies(root, other, found)
      }
    }
  }
  return [...found].sort()
}

const manifest = (root, dir) =>
  JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8"))

const stampOf = (root, dir) =>
  join(root, "node_modules/.cache/builds", `${dir.replace("/", "-")}.json`)

function isBuilt(root, dir, env) {
  const stamp = stampOf(root, dir)
  if (!existsSync(stamp)) {
    return false
  }
  const { inputs, outputs } = JSON.parse(readFileSync(stamp, "utf8"))
  return outputs === outputsOf(root, dir) && inputs === inputsOf(root, dir, env)
}

/** `inputs` are those from before the build, so that a change during it counts. */
function markBuilt(root, dir, inputs) {
  const outputs = outputsOf(root, dir)
  if (!outputs) {
    throw new Error(`The build of ${dir} did not make ${OUTPUTS[dir].join(", ")}.`)
  }
  mkdirSync(join(root, "node_modules/.cache/builds"), { recursive: true })
  writeFileSync(stampOf(root, dir), JSON.stringify({ inputs, outputs }))
}

function main([group, ...flags]) {
  const root = join(__dirname, "..")
  const dirs = Object.keys(OUTPUTS).filter((dir) => dir.startsWith(`${group}/`))
  if (!dirs.length || flags.some((flag) => flag !== "--force")) {
    console.error("Usage: node scripts/build.cjs packages|apps [--force]")
    return 1
  }
  const old = dirs.filter((dir) => flags.includes("--force") || !isBuilt(root, dir))
  for (const dir of dirs.filter((dir) => !old.includes(dir))) {
    console.log(`${dir}: nothing changed since its last build`)
  }
  if (!old.length) {
    return 0
  }
  // Without a stamp, a build that fails or is cut off is never taken for a good one.
  old.forEach((dir) => rmSync(stampOf(root, dir), { force: true }))
  const inputs = old.map((dir) => inputsOf(root, dir))
  // pnpm builds a package before what needs it, and the rest at the same time.
  const filters = old.map((dir) => `--filter ./${dir}`).join(" ")
  const { status } = spawnSync(`pnpm ${filters} build`, {
    cwd: root,
    shell: true,
    stdio: "inherit",
  })
  if (status !== 0) {
    return status ?? 1
  }
  old.forEach((dir, i) => markBuilt(root, dir, inputs[i]))
  return 0
}

module.exports = { inputsOf, isBuilt, markBuilt }

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2))
}
