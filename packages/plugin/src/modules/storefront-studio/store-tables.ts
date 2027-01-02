import { container } from "@medusajs/framework"
import type { SqlEntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import type { Context, Logger } from "@medusajs/framework/types"
import { lowerCaseFirst, MedusaError } from "@medusajs/framework/utils"
import type { StoreBlock } from "../../definitions/registry"
import type { LiveRow } from "./domain/live"

/** What the plugin does with the rows of a live table, its own or a store's. */
export type LiveTable = {
  list(
    filters: object,
    config: object,
    sharedContext: Context
  ): Promise<LiveRow[]>
  delete(idsOrFilter: string[] | object, sharedContext: Context): Promise<unknown>
  upsert(rows: LiveRow[], sharedContext: Context): Promise<unknown>
}

/** What `MedusaService` gives the service of a module. */
type StoreModule = {
  __container__: Record<string, LiveTable>
  baseRepository_: { getFreshManager(): SqlEntityManager }
  aggregatedEvents(input: { context: Context }): void | Promise<void>
}

/** The tables of what a store defines and of the items in it, by their model. */
export function storeTables(
  defined: readonly StoreBlock[]
): Map<string, LiveTable> {
  return new Map(
    defined.flatMap(({ module, models }) =>
      models.map(({ name }): [string, LiveTable] => [
        name,
        storeTable(module, name),
      ])
    )
  )
}

function storeTable(module: string, model: string): LiveTable {
  return {
    list: (filters, config, sharedContext) =>
      inModule(module, sharedContext, (services, context) =>
        services(model).list(filters, config, context)
      ),
    delete: (idsOrFilter, sharedContext) =>
      inModule(module, sharedContext, (services, context) =>
        services(model).delete(idsOrFilter, context)
      ),
    upsert: (rows, sharedContext) =>
      inModule(module, sharedContext, (services, context) =>
        services(model).upsert(rows, context)
      ),
  }
}

/**
 * Runs `work` with the internal services of a store's module, in the transaction
 * of the plugin that is open: Medusa's modules share one database connection.
 * Everything is written when this returns, and nothing is committed.
 */
async function inModule<Result>(
  name: string,
  sharedContext: Context,
  work: (
    services: (model: string) => LiveTable,
    context: Context
  ) => Promise<Result>
): Promise<Result> {
  const transaction = (
    sharedContext.transactionManager as SqlEntityManager | undefined
  )?.getTransactionContext()
  if (!transaction) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The tables of the module "${name}" are used outside a transaction.`
    )
  }
  const { __container__: services, baseRepository_: repository } =
    await loadModule(name)
  // A manager of that module, because one knows only the models of its own. All
  // of them share their listeners for events, and Medusa adds one only when there
  // is none: ours would stay there and take the events of every later write.
  const manager = repository
    .getFreshManager()
    .fork({ freshEventManager: true }) as SqlEntityManager
  manager.setTransactionContext(transaction)
  const serviceOf = (model: string) => {
    const service = hasService(services, model)
      ? services[serviceKey(model)]
      : undefined
    if (!service) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        missingService(name, model)
      )
    }
    return service
  }
  const result = await work(serviceOf, {
    ...sharedContext,
    manager,
    transactionManager: manager,
  })
  // Nobody else does: the transaction flushes only the manager that began it.
  await manager.flush()
  return result
}

async function loadModule(name: string): Promise<StoreModule> {
  // Only the application's container has the other modules.
  const service = container.resolve<StoreModule>(name)
  // In a store that is built as a bundle, this can be a stand-in until one of its
  // methods is called. Without an aggregator, this one does nothing.
  await service.aggregatedEvents({ context: {} })
  return service
}

/**
 * Logs the models of the store that their module made no service for, once every
 * module is loaded. For a module that loads its models itself, the start cannot
 * tell before.
 */
export async function reportMissingTables(
  defined: readonly StoreBlock[],
  logger: Pick<Logger, "error">
): Promise<void> {
  for (const { module, models } of defined) {
    if (!container.hasRegistration(module)) {
      continue
    }
    try {
      const { __container__: services } = await loadModule(module)
      for (const { name } of models) {
        if (!hasService(services, name)) {
          logger.error(missingService(module, name))
        }
      }
    } catch (error) {
      logger.error(
        `The module "${module}" with content of the store cannot be loaded: ${(error as Error).message}`
      )
    }
  }
}

/** The name of a model's service in the container of its module. */
const serviceKey = (model: string) => `${lowerCaseFirst(model)}Service`

/** Reading one that is not there throws, and `in` is false for all of them. */
const hasService = (services: StoreModule["__container__"], model: string) =>
  Object.getOwnPropertyDescriptor(services, serviceKey(model)) !== undefined

const missingService = (module: string, model: string) =>
  `The module "${module}" has no service for the model "${model}" of a block or a content type, so no entry with it can be read or published. Export the model from a file directly in the module's folder "models"; Medusa skips subfolders and files with the name "index".`
