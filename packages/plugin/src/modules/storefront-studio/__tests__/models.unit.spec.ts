import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

const MODELS = join(__dirname, "../models")

/** A store on Medusa 2.23 does not start with one that calls `skipDeletedAtIndex`. */
it.each(readdirSync(MODELS).filter((file) => file !== "index.ts"))(
  "%s is made with `defineModel`",
  (file) => {
    const code = readFileSync(join(MODELS, file), "utf8")
    expect(code).toContain("defineModel(")
    expect(code).not.toMatch(/\.define\(|skipDeletedAtIndex/)
  }
)
