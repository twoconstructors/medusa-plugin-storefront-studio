import { readFileSync } from "node:fs"
import { join } from "node:path"

/** A parser keeps only the last of two, as when two branches add the same group. */
it("has no group of texts twice", () => {
  const text = readFileSync(join(__dirname, "../../i18n/json/en.json"), "utf8")
  const groups: string[] = []
  const seen = new Set<string>()
  const twice: string[] = []
  for (const line of text.split("\n")) {
    const [, key, opens] = /^\s*"([^"]+)": ?(\{$)?/.exec(line) ?? []
    if (key !== undefined) {
      const path = [...groups, key].join(".")
      if (seen.has(path)) {
        twice.push(path)
      }
      seen.add(path)
    }
    if (opens) {
      groups.push(key)
    } else if (/^\s*\},?$/.test(line)) {
      groups.pop()
    }
  }
  expect(seen.size).toBeGreaterThan(100)
  expect(twice).toEqual([])
})
