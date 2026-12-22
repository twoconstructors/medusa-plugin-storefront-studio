// Creates apps/store/.env from its template, and never overwrites one.
import { copyFileSync, constants } from "node:fs"
import { fileURLToPath } from "node:url"

const envFile = fileURLToPath(new URL("../apps/store/.env", import.meta.url))

try {
  copyFileSync(`${envFile}.template`, envFile, constants.COPYFILE_EXCL)
  console.log("Created apps/store/.env")
} catch (error) {
  if (error.code !== "EEXIST") throw error
  console.log("Kept the existing apps/store/.env")
}
