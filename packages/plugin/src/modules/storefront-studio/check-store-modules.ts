import type { LoaderOptions } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  dynamicImport,
  MedusaServiceModelObjectsSymbol,
  MODULE_PACKAGE_NAMES,
  normalizeImportPathWithSource,
} from "@medusajs/framework/utils"
import { isRecord } from "../../definitions/is-record"
import type { StoreBlock } from "../../definitions/registry"
import { registerStoreBlocks } from "../../definitions/store-blocks"
import { malformed } from "./options"

/**
 * Refuses a block whose model, or whose list's model, the service of its module
 * does not have: its rows could be neither read nor written. A loader, because
 * the service's constructor cannot wait for a file, and an error in a loader
 * stops the start of the server too.
 */
export default async function checkStoreModules({
  container,
  options,
}: LoaderOptions<Record<string, unknown>>): Promise<void> {
  const modules: Record<string, unknown> =
    container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)?.modules ?? {}
  // The service does the same when it is created, which is after this.
  const blocks = registerStoreBlocks(options?.blocks, modules)
  for (const [index, block] of blocks.entries()) {
    const names = await modelNames(block.module, modules[block.module])
    const missing = modelPaths(block).find(([, name]) => !names?.has(name))
    if (names && missing) {
      const [path, name] = missing
      throw malformed(
        `blocks[${index}].${path}`,
        `a model of the module "${block.module}", whose service has no "${name}": add it there, as in MedusaService({ ${name} })`
      )
    }
  }
}

/** The models of a block, each with its place in the definition. */
function modelPaths({
  definition: { model, fields },
}: StoreBlock): [path: string, name: string][] {
  return [
    ["model", model],
    ...Object.entries(fields).flatMap(
      ([name, field]): [string, string][] =>
        field.kind === "list" ? [[`fields.${name}.model`, field.model]] : []
    ),
  ]
}

/**
 * The names of the models that a module's service has. None when it does not
 * extend `MedusaService`. `undefined` when the module is not found from here,
 * which Medusa itself reports if it is not there.
 */
async function modelNames(
  name: string,
  declared: unknown
): Promise<Set<string> | undefined> {
  const resolved =
    (isRecord(declared) ? declared.resolve : undefined) ??
    (typeof declared === "string" ? declared : undefined) ??
    (MODULE_PACKAGE_NAMES as Record<string, string>)[name]
  let exported: unknown = resolved
  if (typeof resolved === "string") {
    let path: string
    try {
      path = require.resolve(normalizeImportPathWithSource(resolved), {
        paths: [process.cwd()],
      })
    } catch {
      return undefined
    }
    // As Medusa loads it, so that the file is not there twice.
    exported = await dynamicImport(path)
  }
  const module = isRecord(exported) ? (exported.default ?? exported) : undefined
  const service = isRecord(module) ? module.service : undefined
  // Medusa's `isMedusaService` is no help: it is false for every class.
  const models =
    typeof service === "function"
      ? (service as ServiceClass)[MedusaServiceModelObjectsSymbol]
      : undefined
  return new Set(Object.values(models ?? {}).map((model) => model.name))
}

type ServiceClass = {
  [MedusaServiceModelObjectsSymbol]?: Record<string, { name: string }>
}
