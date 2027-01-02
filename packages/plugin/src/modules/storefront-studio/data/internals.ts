import type {
  Context,
  InferTypeOf,
  Logger,
  ModulesSdkTypes,
} from "@medusajs/framework/types"
import { lowerCaseFirst } from "@medusajs/framework/utils"
import { storeBlocksNow, storeTypesNow } from "../../../definitions/registry"
import type { EntryRow } from "../entries"
import type { FormMessageRow } from "../form-messages"
import type { ImageRow } from "../images"
import { liveModels } from "../live"
import * as models from "../models"
import type { PluginOptions } from "../options"
import type { RedirectRow } from "../redirects"
import type StorefrontStudioService from "../service"
import { storeTables, type LiveTable } from "../store-tables"

type InternalService<Row extends object = object> =
  ModulesSdkTypes.IMedusaInternalService<Row>

export type PlacementRow = InferTypeOf<typeof models.StorefrontStudioPlacement>

export type Dependencies = {
  logger: Logger
  /** Medusa gives it to every module, but not when a module is tested alone. */
  configModule?: { modules?: Record<string, unknown> }
  baseRepository: { serialize<Result>(data: unknown): Promise<Result> }
  storefrontStudioEntryService: InternalService<EntryRow>
  storefrontStudioEntryVersionService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioEntryVersion>
  >
  storefrontStudioFormSubmissionService: InternalService<FormMessageRow>
  storefrontStudioImageService: InternalService<ImageRow>
  storefrontStudioImageUsageService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioImageUsage>
  >
  storefrontStudioOldAddressService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioOldAddress>
  >
  storefrontStudioPlacementService: InternalService<PlacementRow>
  storefrontStudioRedirectService: InternalService<RedirectRow>
  storefrontStudioEntryTranslationService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioEntryTranslation>
  >
}

/** What the service gives of itself, as it is when it is used. */
type OfService = {
  /** For its generated methods, and for a public one with a transaction of its own. */
  service: StorefrontStudioService
  options: () => PluginOptions
  /** Runs `work` in the transaction of the context, or in a new one. */
  inTransaction: <Result>(
    work: (context: Context) => Promise<Result>,
    sharedContext: Context
  ) => Promise<Result>
}

/** What the functions in this folder use of the service. */
export type Internals = ReturnType<typeof makeInternals>

/**
 * The names of the models whose rows belong to an entry. The messages of visitors
 * do not, although they say which entry they were sent from.
 */
const ownedModels = Object.values(models)
  .filter(
    (model) =>
      "entry_id" in model.parse().schema &&
      model !== models.StorefrontStudioFormSubmission
  )
  .map((model) => model.name)

/** The tables of the store's own blocks and content types, by their model. */
const tablesOfStore = (): Map<string, LiveTable> =>
  storeTables([...storeTypesNow(), ...storeBlocksNow()])

export function makeInternals(
  container: Dependencies & Record<string, unknown>,
  { service, options, inTransaction }: OfService
) {
  /** The table of one of the plugin's own models. */
  const ownTable = (model: string): LiveTable =>
    container[`${lowerCaseFirst(model)}Service`] as LiveTable

  return {
    service,
    inTransaction,
    ownTable,
    logger: container.logger,
    repository: container.baseRepository,
    entries: container.storefrontStudioEntryService,
    /** Its `upsert` replaces `content` whole; a generated update merges it. */
    versions: container.storefrontStudioEntryVersionService,
    formMessages: container.storefrontStudioFormSubmissionService,
    images: container.storefrontStudioImageService,
    imageUsage: container.storefrontStudioImageUsageService,
    oldAddresses: container.storefrontStudioOldAddressService,
    placements: container.storefrontStudioPlacementService,
    redirects: container.storefrontStudioRedirectService,
    translations: container.storefrontStudioEntryTranslationService,

    get options(): PluginOptions {
      return options()
    },

    /*
     * These read the registry each time, as whatever makes and reads live rows does:
     * with a list of their own, a row could have a definition and no table.
     */

    /** Every table that carries `entry_id`, those of the store too. */
    get owned(): Pick<LiveTable, "delete">[] {
      return [...ownedModels.map(ownTable), ...tablesOfStore().values()]
    },

    /** The live tables but the entry's own, by the model's name. */
    get live(): Map<string, LiveTable> {
      const ofStore = tablesOfStore()
      return new Map(
        liveModels().map((name) => [name, ofStore.get(name) ?? ownTable(name)])
      )
    },
  }
}
