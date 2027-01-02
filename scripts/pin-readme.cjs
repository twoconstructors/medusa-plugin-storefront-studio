// A package's README on npm belongs to one version, and so must what it links to. npm
// leads a link such as `../../docs/reference/options.md` to the default branch, where
// the documents are already those of a later version. So a package is packed with links
// to the tag of its release, and the README in the repository keeps its own.
//   node ../../scripts/pin-readme.cjs pin|restore    in the folder of a package
const { existsSync, readFileSync, statSync, writeFileSync } = require("node:fs")
const { dirname, join, posix, relative } = require("node:path")

const REPOSITORY = "https://github.com/twoconstructors/medusa-plugin-storefront-studio"
const LINK = /\]\(([^)\s]+)\)/g
const PINNED = new RegExp(`^${REPOSITORY}/(?:blob|tree)/v\\d[^/]*/([^#]+)(#.+)?$`)

/** `folder` is that of the package, from `root`, such as `packages/plugin`. */
function pinLinks(text, { root, folder, version }) {
  return text.replace(LINK, (link, target) => {
    const [path, anchor] = target.split("#")
    if (!path || /^[a-z]+:/.test(path)) {
      return link
    }
    const file = posix.join(folder, path).replace(/\/$/, "")
    if (!existsSync(join(root, file))) {
      throw new Error(`${folder}/README.md links to ${path}, which does not exist.`)
    }
    const kind = statSync(join(root, file)).isDirectory() ? "tree" : "blob"
    const address = `${REPOSITORY}/${kind}/v${version}/${file}`
    return `](${address}${anchor ? `#${anchor}` : ""})`
  })
}

/** The opposite, from any version, also after a pack that was cut off. */
function restoreLinks(text, { folder }) {
  return text.replace(LINK, (link, target) => {
    const [, file, anchor = ""] = PINNED.exec(target) ?? []
    return file ? `](${posix.relative(folder, file)}${anchor})` : link
  })
}

function main([action]) {
  const change = { pin: pinLinks, restore: restoreLinks }[action]
  if (!change) {
    console.error("Usage: node scripts/pin-readme.cjs pin|restore")
    return 1
  }
  const root = dirname(__dirname)
  const folder = relative(root, process.cwd()).replaceAll("\\", "/")
  const { version } = JSON.parse(readFileSync("package.json", "utf8"))
  const text = readFileSync("README.md", "utf8")
  writeFileSync("README.md", change(text, { root, folder, version }))
  return 0
}

module.exports = { pinLinks, restoreLinks }

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2))
}
