// Installs the packed packages in empty folders, as somebody gets them from npm, and
// loads each entry of their `exports`. Here, in the workspace, a file that is not
// packed is still found, and so is a package that nobody names as a dependency.
//   pnpm test:package
const { readdirSync, readFileSync, realpathSync, writeFileSync } = require("node:fs")
const { createRequire } = require("node:module")
const { join } = require("node:path")
const { spawnSync } = require("node:child_process")
const {
  PLUGIN,
  REACT,
  ROOT,
  emptyFolder,
  manifestOf,
  pack,
  run,
  write,
} = require("./packed.cjs")

/** Every file of a package that one of its `exports` names, with how it is asked for. */
function entriesOf(name, { exports }, files) {
  return Object.entries(exports).flatMap(([entry, target]) => {
    const path = (typeof target === "string" ? target : target.default).slice(2)
    const [start, end] = path.split("*")
    if (end === undefined) {
      return [`${name}${entry.slice(1)}`]
    }
    return files
      .filter((file) => file.startsWith(start) && file.endsWith(end))
      .map((file) => file.slice(start.length, file.length - end.length))
      // Node lets a `*` stand for a path too. Those are the package's own files.
      .filter((part) => part !== "" && !part.includes("/"))
      .map((part) => `${name}${entry.slice(1).replace("*", part)}`)
  })
}

const filesIn = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(folder.length + 1)
        .replaceAll("\\", "/")
    )
    .filter((file) => !file.startsWith("node_modules/"))

/** What must never be packed. */
const UNWANTED = /(^|\/)(__tests__|integration-tests|\.env[^/]*)(\/|$)|\.spec\./

const LOADED_BY_FOLDER =
  /^\.medusa\/server\/src\/(api|jobs|links|loaders|subscribers|modules|workflows)\/.*\.js$/

/** Installs one package and what it needs, and returns what is wrong with it. */
function check(name, address, { dependencies = {}, types }) {
  const folder = emptyFolder(`package-${name}`)
  write(folder, {
    "package.json": {
      name: "empty-folder",
      private: true,
      dependencies: { [name]: address, ...dependencies },
    },
    // pnpm gives a package only what it names itself. npm would hide that.
    ".npmrc": "auto-install-peers=true\nnode-linker=isolated\nhoist=false\n",
    "types.ts": types,
    "tsconfig.json": {
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: "nodenext",
        target: "es2022",
        jsx: "react-jsx",
        skipLibCheck: true,
        types: [],
      },
      files: ["types.ts"],
    },
  })
  run("pnpm install --ignore-workspace --ignore-scripts", folder)

  const installed = join(folder, "node_modules", name)
  const files = filesIn(installed)
  const entries = entriesOf(name, manifestOf(installed), files)
  console.log(`${name}: ${files.length} files, ${entries.length} entries`)
  const problems = files
    .filter((file) => UNWANTED.test(file))
    .map((file) => `${file} should not be packed`)
  for (const entry of entries) {
    const error = load(folder, entry)
    console.log(`  ${error ? "✘" : "✓"} ${entry}`)
    if (error) {
      problems.push(`${entry} cannot be loaded: ${error}`)
    }
  }
  // Medusa finds the routes, jobs, subscribers and migrations by their folders.
  const byFolder = files.filter((file) => LOADED_BY_FOLDER.test(file))
  problems.push(...loadAll(installed, byFolder))
  const typed = spawnSync("pnpm exec tsc -p .", {
    cwd: folder,
    shell: true,
    encoding: "utf8",
  })
  if (typed.status !== 0) {
    problems.push(`the types are wrong: ${typed.stdout}${typed.stderr}`)
  }
  return problems
}

/**
 * Loads an entry in a process of its own, so that none helps another. Node cannot
 * load the admin: Medusa's own components are written for a bundler. So there each
 * package that the admin imports has to be found from where the admin is.
 */
function load(folder, entry) {
  if (entry === `${PLUGIN}/admin`) {
    const installed = join(folder, "node_modules", PLUGIN)
    const path = join(installed, manifestOf(installed).exports["./admin"].import)
    const { resolve } = createRequire(realpathSync(path))
    const missing = importsOf(readFileSync(path, "utf8")).filter((name) => {
      try {
        return !resolve(name)
      } catch {
        return true
      }
    })
    return missing.length
      ? `it imports ${missing.join(", ")}, which is not there`
      : undefined
  }
  const script = join(folder, "load.mjs")
  writeFileSync(
    script,
    entry.endsWith(".json")
      ? `import(${JSON.stringify(entry)}, { with: { type: "json" } })`
      : `const all = await import(${JSON.stringify(entry)})
if (!Object.keys(all).length) throw new Error("It exports nothing.")
process.exit(0)`
  )
  const { status, stderr } = spawnSync(process.execPath, [script], {
    cwd: folder,
    encoding: "utf8",
  })
  return status === 0
    ? undefined
    : (/^\w*Error.*$/m.exec(stderr)?.[0] ?? stderr.trim())
}

/** Loads files of a package in one process, and returns those that fail. */
function loadAll(installed, files) {
  const script = `const failed = []
for (const file of ${JSON.stringify(files)}) {
  try { require(${JSON.stringify(installed)} + "/" + file) }
  catch (error) { failed.push(file + " cannot be loaded: " + error.message.split("\\n")[0]) }
}
console.log("\\n" + JSON.stringify(failed))
process.exit(0)`
  const { stdout } = spawnSync(process.execPath, ["-e", script], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
  return JSON.parse(stdout.trim().split("\n").at(-1))
}

/** The packages that a built module imports, also those imported later. */
const importsOf = (code) => [
  ...new Set(
    [...code.matchAll(/^import\b[^"']*["']([^"']+)["']|\bimport\(["']([^"']+)["']\)/gm)].map(
      ([, always, later]) => always ?? later
    )
  ),
]

const versionIn = (dir, name) => {
  const { dependencies, devDependencies } = manifestOf(join(ROOT, dir))
  return { ...dependencies, ...devDependencies }[name]
}

function main() {
  const packed = pack()
  const typescript = versionIn("packages/plugin", "typescript")
  const react = versionIn("packages/storefront", "@types/react")
  const problems = [
    ...check(PLUGIN, packed[PLUGIN], {
      dependencies: { typescript },
      types: `import { defineBlock, field } from "${PLUGIN}/blocks"
import { defineContentType } from "${PLUGIN}/content-types"
import { storefrontStudioCreateEntryWorkflow } from "${PLUGIN}/workflows"
field.text({ required: true })
// @ts-expect-error: a typed option, and not any
field.text({ required: "yes" })
export { defineBlock, defineContentType, storefrontStudioCreateEntryWorkflow }
`,
    }),
    ...check(REACT, packed[REACT], {
      dependencies: { typescript, "@types/react": react },
      types: `export * from "${REACT}"
export * from "${REACT}/preview"
`,
    }),
  ]
  console.log(
    problems.length
      ? `\n${problems.map((problem) => `✘ ${problem}`).join("\n")}`
      : "\nBoth packages can be installed and loaded."
  )
  return problems.length ? 1 : 0
}

module.exports = { entriesOf, importsOf }

if (require.main === module) {
  process.exitCode = main()
}
