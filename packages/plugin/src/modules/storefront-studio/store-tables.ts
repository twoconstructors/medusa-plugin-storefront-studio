import { container } from "@medusajs/framework"
import type { SqlEntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import type { Context } from "@medusajs/framework/types"
import { lowerCaseFirst, MedusaError } from "@medusajs/framework/utils"
import type { StoreBlock } from "../../definitions/registry"
import type { LiveRow } from "./live"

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

/** The tables of a store's blocks and of the items in them, by their model. */
export function storeTables(blocks: StoreBlock[]): Map<string, LiveTable> {
  return new Map(
    blocks.flatMap(({ module, models }) =>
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
  const result = await work(
    (model) => services[`${lowerCaseFirst(model)}Service`],
    { ...sharedContext, manager, transactionManager: manager }
  )
  // Nobody else does: the transaction flushes only the manager that began it.
  await manager.flush()
  return result
}

async function loadModule(name: string): Promise<StoreModule> {
  // Only the application's container has the other modules.
  const service = container.resolve<StoreModule>(name)
  // In a store that is built as a bundle, this is a stand-in until one of its
  // methods is called. Without an aggregator, this one does nothing.
  await service.aggregatedEvents({ context: {} })
  return service
}
