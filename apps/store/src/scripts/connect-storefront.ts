/**
 * Gives the test storefront a publishable API key of this store: creates
 * `apps/storefront/.env` from its template, or replaces a key in it that the
 * store does not have, such as one from before `pnpm db:reset`.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const KEY = /^MEDUSA_PUBLISHABLE_KEY=(.*)$/m

export default async function connectStorefront({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const file = join(process.cwd(), "../storefront/.env")
  const content = readFileSync(
    existsSync(file) ? file : `${file}.template`,
    "utf8"
  )

  const keys = await container
    .resolve(Modules.API_KEY)
    .listApiKeys({ type: "publishable" }, { order: { created_at: "ASC" } })
  const tokens = keys
    .filter(({ revoked_at }) => !revoked_at)
    .map(({ token }) => token)
  if (tokens.length === 0) {
    logger.warn("The store has no publishable API key for the storefront.")
    return
  }
  if (tokens.includes(KEY.exec(content)?.[1]?.trim() ?? "")) {
    logger.info("The storefront has a publishable API key already.")
    return
  }

  const line = `MEDUSA_PUBLISHABLE_KEY=${tokens[0]}`
  writeFileSync(
    file,
    KEY.test(content) ? content.replace(KEY, line) : `${content}\n${line}\n`
  )
  logger.info("Wrote the publishable API key to apps/storefront/.env.")
}
