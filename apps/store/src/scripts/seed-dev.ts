/**
 * Prepares a local store: the admin user, the storefront's API key and the demo
 * products. The base data (region, sales channel, shipping) comes from
 * `db:migrate`.
 *
 *   pnpm db:seed
 *
 * Safe to repeat: whatever exists already is left alone.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import connectStorefront from "./connect-storefront"
import seedDemoProducts from "./seed-demo-products"

const ADMIN_EMAIL = "admin@example.com"
const ADMIN_PASSWORD = "supersecret"

export default async function seedDev(args: ExecArgs) {
  await seedAdminUser(args)
  await connectStorefront(args)
  await buildSearchIndexes(args)
  await seedDemoProducts(args)
}

async function seedAdminUser({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const [existing] = await container
    .resolve(Modules.USER)
    .listUsers({ email: ADMIN_EMAIL })

  if (existing) {
    logger.info(`Admin user ${ADMIN_EMAIL} already exists.`)
    return
  }

  const { authIdentity, error } = await container
    .resolve(Modules.AUTH)
    .register("emailpass", {
      body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    })

  if (!authIdentity) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Could not create the admin user: ${error}`
    )
  }

  await createUserAccountWorkflow(container).run({
    input: {
      authIdentityId: authIdentity.id,
      userData: { email: ADMIN_EMAIL },
    },
  })
  logger.info(`Created admin user ${ADMIN_EMAIL}.`)
}

/**
 * The server fills the search indexes on its first start. Until then, every
 * product event logs an error, so build them before adding products.
 */
async function buildSearchIndexes({ container }: ExecArgs) {
  const search = container.resolve(Modules.SEARCH)
  const indexes = await search.listIndexes()

  if (indexes.some((index) => index.status === "pending")) {
    await search.reindex()
  }
}
