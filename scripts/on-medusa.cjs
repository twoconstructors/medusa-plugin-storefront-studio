// Runs the tests on another version of Medusa, in a copy of the workspace, so that
// this one keeps its packages and its lockfile.
//   node scripts/on-medusa.cjs <version> [command]
// `latest` is the newest version on npm.
// The command is `pnpm gate` when there is none. The copy has what is in the working
// tree now, also what is not committed, and stays for the next run, which is faster.
const { execFileSync, spawnSync } = require("node:child_process")
const {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} = require("node:fs")
const { tmpdir } = require("node:os")
const { join } = require("node:path")

/** All of the working tree's files that Git does not ignore. */
function filesOf(root) {
  const files = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  )
  return [...new Set(files.split("\0"))].filter(
    // Another repository in this one is listed as its folder, and is not part of it.
    (file) => file && !file.endsWith("/") && existsSync(join(root, file))
  )
}

/** Makes `copy` the same as `root`, but leaves what Git ignores there, such as builds. */
function copyWorkspace(root, copy) {
  if (!existsSync(join(copy, ".git"))) {
    mkdirSync(copy, { recursive: true })
    // `scripts/build.cjs` asks Git for the files.
    execFileSync("git", ["init", "--quiet"], { cwd: copy })
  }
  const files = filesOf(root)
  const isThere = new Set(files)
  for (const file of filesOf(copy).filter((file) => !isThere.has(file))) {
    rmSync(join(copy, file))
  }
  for (const file of files) {
    // It can have been a folder, which is still there without its files.
    if (statSync(join(copy, file), { throwIfNoEntry: false })?.isDirectory()) {
      rmSync(join(copy, file), { recursive: true })
    }
    cpSync(join(root, file), join(copy, file))
  }
  const settings = "apps/store/.env"
  const own = existsSync(join(root, settings)) ? settings : `${settings}.template`
  cpSync(join(root, own), join(copy, settings))
}

/**
 * The `package.json` with that version of Medusa, and with what its dashboard shares
 * with the plugin in the dashboard's versions. What the plugin asks of a store, its
 * peer dependencies, stays.
 */
function onMedusa(manifest, version, dashboard) {
  const changed = (dependencies = {}) =>
    Object.fromEntries(
      Object.entries(dependencies).map(([name, range]) => [
        name,
        name.startsWith("@medusajs/") || SHARED.includes(name)
          ? (dashboard[name] ?? version)
          : range,
      ])
    )
  return {
    ...manifest,
    dependencies: changed(manifest.dependencies),
    devDependencies: changed(manifest.devDependencies),
  }
}
const SHARED = [
  "@hookform/resolvers",
  "@tanstack/react-query",
  "react-hook-form",
  "react-i18next",
  "react-router-dom",
  "zod",
]

/** What npm knows about a package. One line for the shell, which Windows needs. */
const view = (line) =>
  JSON.parse(
    execFileSync(`npm view ${line} --json`, { shell: true, encoding: "utf8" })
  )

function main([asked, ...command]) {
  const version = asked === "latest" ? view("@medusajs/medusa@latest version") : asked
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
    console.error("Usage: node scripts/on-medusa.cjs <version>|latest [command]")
    return 1
  }
  const root = join(__dirname, "..")
  const copy = join(tmpdir(), `storefront-studio-on-medusa-${version}`)
  const run = (line) =>
    spawnSync(line, { cwd: copy, shell: true, stdio: "inherit" }).status ?? 1

  const dashboard = view(`@medusajs/dashboard@${version} dependencies`)
  console.log(`Medusa ${version} in ${copy}`)
  copyWorkspace(root, copy)
  for (const dir of ["packages/plugin", "apps/store"]) {
    const file = join(copy, dir, "package.json")
    const manifest = JSON.parse(readFileSync(file, "utf8"))
    const changed = onMedusa(manifest, version, dashboard)
    writeFileSync(file, `${JSON.stringify(changed, null, 2)}\n`)
  }
  return run("pnpm install --no-frozen-lockfile") || run(command.join(" ") || "pnpm gate")
}

module.exports = { copyWorkspace, onMedusa }

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2))
}
