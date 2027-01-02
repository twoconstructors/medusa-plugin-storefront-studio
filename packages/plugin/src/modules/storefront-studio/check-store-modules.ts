import { readdir, stat } from "node:fs/promises"
import { dirname, join } from "node:path"
import type { LoaderOptions } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  DmlEntity,
  dynamicImport,
  isFileSkipped,
  MedusaServiceModelObjectsSymbol,
  MODULE_PACKAGE_NAMES,
  normalizeImportPathWithSource,
} from "@medusajs/framework/utils"
import { isRecord } from "../../definitions/is-record"
import type { StoreBlock } from "../../definitions/registry"
import { registerStoreDefinitions } from "../../definitions/store-definitions"
import { malformed } from "./domain/options"

/** The names of the models that a module has, in the two places that count. */
type ModelNames = {
  service: Set<string>
  /** `undefined` for a module that does not use the folder. */
  folder: Set<string> | undefined
}

/**
 * Refuses a block or a content type whose model, or whose list's model, its module does not have:
 * its rows could be neither read nor written, and every entry would fail with
 * them. A loader, because the service's constructor cannot wait for a file, and
 * an error in a loader stops the start of the server too.
 */
export default async function checkStoreModules({
  container,
  options,
}: LoaderOptions<Record<string, unknown>>): Promise<void> {
  const modules: Record<string, unknown> =
    container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)?.modules ?? {}
  // The service does the same when it is created, which is after this.
  const { blocks, types } = registerStoreDefinitions(options, modules)
  const defined = [
    ...types.map((type, index) => [`contentTypes[${index}]`, type] as const),
    ...blocks.map((block, index) => [`blocks[${index}]`, block] as const),
  ]
  for (const [option, one] of defined) {
    const { module } = one
    const names = await modelNames(module, modules[module])
    if (!names) {
      continue
    }
    for (const [path, name] of modelPaths(one)) {
      if (!names.service.has(name)) {
        throw malformed(
          `${option}.${path}`,
          `a model of the module "${module}", whose service has no "${name}": add it there, as in MedusaService({ ${name} })`
        )
      }
      if (names.folder && !names.folder.has(name)) {
        throw malformed(
          `${option}.${path}`,
          `a model that the module "${module}" exports from a file directly in its folder "models", but Medusa finds no "${name}" there: it skips subfolders and files with the name "index"`
        )
      }
    }
  }
}

/** The models of a block or a content type, each with its place in the definition. */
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
 * The names of the models that a module has. `undefined` when the module is not
 * found from here, which Medusa itself reports if it is not there.
 */
async function modelNames(
  name: string,
  declared: unknown
): Promise<ModelNames | undefined> {
  const resolved =
    (isRecord(declared) ? declared.resolve : undefined) ??
    (typeof declared === "string" ? declared : undefined) ??
    (MODULE_PACKAGE_NAMES as Record<string, string>)[name]
  let path = resolveFile(resolved)
  if (path === undefined) {
    return undefined
  }
  // As Medusa loads it, so that the file is not there twice.
  let exported: unknown = await dynamicImport(path)
  // A module can say that it is in another place, as Medusa's own do.
  const elsewhere = isRecord(exported)
    ? resolveFile(exported.discoveryPath)
    : undefined
  if (elsewhere !== undefined) {
    path = elsewhere
    exported = await dynamicImport(path)
  }
  const module = isRecord(exported) ? (exported.default ?? exported) : undefined
  const { service, loaders } = isRecord(module) ? module : {}
  // Medusa's `isMedusaService` is no help: it is false for every class.
  const models =
    typeof service === "function"
      ? (service as ServiceClass)[MedusaServiceModelObjectsSymbol]
      : undefined
  // With one of these, a module loads its models itself. The start then finds
  // out later whether they are there.
  const isOnItsOwn = [loaders ?? []]
    .flat()
    .some(
      (loader) =>
        typeof loader === "function" &&
        ["connectionLoader", "containerLoader"].includes(loader.name)
    )
  return {
    service: new Set(Object.values(models ?? {}).map((model) => model.name)),
    folder: isOnItsOwn
      ? undefined
      : await namesInFolder(join(dirname(path), "models")),
  }
}

type ServiceClass = {
  [MedusaServiceModelObjectsSymbol]?: Record<string, { name: string }>
}

function resolveFile(path: unknown): string | undefined {
  if (typeof path !== "string") {
    return undefined
  }
  try {
    return require.resolve(normalizeImportPathWithSource(path), {
      paths: [process.cwd()],
    })
  } catch {
    return undefined
  }
}

/**
 * The names of the models in a module's folder that Medusa makes a service for.
 * It has the same rule in `importAllFromDir`, which it does not export.
 */
async function namesInFolder(folder: string): Promise<Set<string>> {
  // No folder is no models. A file that fails to load says so itself.
  const files = await readdir(folder).catch((): string[] => [])
  const names = new Set<string>()
  for (const file of files) {
    const path = join(folder, file)
    if (
      file.startsWith("index.") ||
      /\.(ts\.map|js\.map|d\.ts)$/.test(file) ||
      !(await stat(path)).isFile()
    ) {
      continue
    }
    const exported: object = await dynamicImport(path)
    if (isFileSkipped(exported)) {
      continue
    }
    for (const model of Object.values(exported)) {
      if (DmlEntity.isDmlEntity(model) || typeof model === "function") {
        names.add((model as { name: string }).name)
      }
    }
  }
  return names
}
