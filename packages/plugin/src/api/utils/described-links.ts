import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import {
  isAddressed,
  parseTarget,
  recordKinds,
  toStoreText,
  type RecordKind,
  type TargetKind,
} from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Paths } from "../../modules/storefront-studio/options"
import {
  categoryStatus,
  describeCategories,
  listCollections,
  withHandle,
  withSlug,
} from "./link-targets"
import { mayRead, RECORD_RESOURCES } from "./may-read"
import { describeProducts } from "./product-visibility"
import { storeLanguages } from "./store-languages"

type ScopedRequest = Pick<AuthenticatedMedusaRequest, "scope" | "rbac_context">

/**
 * Whether visitors can reach a target, and if not, why. Each is told by its own
 * code, because there is something else to do about it.
 */
export type LinkStatus =
  | "available"
  /** An entry that is not published. */
  | "not_live"
  /** A product that is not published. */
  | "not_published"
  /** A product that is in no sales channel. */
  | "no_channel"
  /** A category that is not active, or is internal. */
  | "inactive"
  /** A category that is active, below one that is not. */
  | "inactive_above"
  /** There is no such target. */
  | "unknown"
  /** The role may not read products, collections or categories. */
  | "not_allowed"

type InLanguage = { name: string; url: string | null; is_enabled: boolean }

type Described = {
  status: LinkStatus
  /** In the original. Both are `null` for a target that cannot be told. */
  name: string | null
  /** Also `null` for a draft of a page that has no address yet. */
  url: string | null
  /** Those outside which it cannot be reached. `null` without such a limit. */
  sales_channel_ids: string[] | null
  /** By code, for the languages that the store has now. */
  locales: Record<string, InLanguage>
}

export type DescribedLink = { link: string; kind: TargetKind } & Described

/** A target that exists, before Medusa's translations are read. */
type Found = Omit<Described, "locales" | "name" | "url"> & {
  /** A kind of Medusa's records, or the entry's type. */
  kind: TargetKind
  id: string
  name: string
  url: string | null
  /** What Medusa's translations call the name. */
  nameField: "title" | "name"
  /** What is another one in a language. */
  own?: Record<string, Partial<InLanguage>>
}

/**
 * What the admin's screens tell of the targets of these links: how they are called,
 * where they are, and whether visitors can reach them. An entry that is not live is
 * described as its draft is.
 */
export async function describeLinks(
  req: ScopedRequest,
  links: string[]
): Promise<DescribedLink[]> {
  const { scope } = req
  const targets = links.flatMap((link) => {
    const target = parseTarget(link)
    return target ? [{ link, ...target }] : []
  })
  const idsOf = (kind: RecordKind) =>
    targets.flatMap((target) => (target.kind === kind ? target.id : []))
  const entryIds = targets.flatMap(({ kind, id }) =>
    isAddressed(kind) ? id : []
  )
  const paths = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .getPaths()
  const { others } = await storeLanguages(scope)
  const mayReadKind = (kind: RecordKind) => mayRead(req, RECORD_RESOURCES[kind])
  const allowedIds = (kind: RecordKind) =>
    mayReadKind(kind) ? idsOf(kind) : []

  const found = [
    ...(await findEntries(scope, entryIds, paths)),
    ...(await findProducts(req, allowedIds("product"), paths)),
    ...(await findCollections(scope, allowedIds("collection"), paths)),
    ...(await findCategories(scope, allowedIds("category"), paths)),
  ]
  const textOf = await translationsOf(scope, others, found)

  return targets.map(({ link, kind, id }) => {
    const target = found.find((one) => one.kind === kind && one.id === id)
    if (!target) {
      const status =
        isRecordKind(kind) && !mayReadKind(kind) ? "not_allowed" : "unknown"
      return { link, kind, status, ...NOTHING }
    }
    const { status, name, url, sales_channel_ids, own = {} } = target
    const locales = Object.fromEntries(
      others.map((code): [string, InLanguage] => [
        code,
        {
          name: own[code]?.name ?? toStoreText(name, textOf(target, code)),
          url: own[code]?.url ?? url,
          is_enabled: own[code]?.is_enabled ?? true,
        },
      ])
    )
    return { link, kind, status, name, url, sales_channel_ids, locales }
  })
}

const isRecordKind = (kind: TargetKind): kind is RecordKind =>
  (recordKinds as string[]).includes(kind)

const NOTHING = {
  name: null,
  url: null,
  sales_channel_ids: null,
  locales: {},
} satisfies Partial<Described>

type Scope = ScopedRequest["scope"]

async function findEntries(
  scope: Scope,
  ids: string[],
  paths: Record<string, string>
): Promise<Found[]> {
  if (ids.length === 0) {
    return []
  }
  const entries = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findLinkedEntries(ids)
  return entries.filter(({ type }) => isAddressed(type)).map((entry) => {
    const urlOf = (slug: string) =>
      entry.is_homepage
        ? "/"
        : slug === ""
          ? null
          : withSlug(paths[entry.type], slug)
    return {
      kind: entry.type,
      id: entry.id,
      status: entry.is_live ? "available" : "not_live",
      name: entry.title,
      nameField: "title",
      url: urlOf(entry.slug),
      sales_channel_ids: entry.sales_channel_ids,
      own: Object.fromEntries(
        entry.locales.map(({ locale, is_enabled, slug, title }) => [
          locale,
          {
            // A homepage is there in every language, if need be in the original.
            is_enabled: is_enabled || entry.is_homepage,
            url: urlOf(slug || entry.slug),
            ...(title.trim() !== "" && { name: title }),
          },
        ])
      ),
    }
  })
}

async function findProducts(
  req: ScopedRequest,
  ids: string[],
  paths: Paths
): Promise<Found[]> {
  const products = await describeProducts(req.scope, ids)
  const mayReadChannels = mayRead(req, "sales_channel")
  return products.map(({ id, title, handle, isPublished, channelIds }) => ({
    kind: "product",
    id,
    status: !isPublished
      ? "not_published"
      : mayReadChannels && channelIds.length === 0
        ? "no_channel"
        : "available",
    name: title,
    nameField: "title",
    url: withHandle(paths.product, handle),
    sales_channel_ids: mayReadChannels ? channelIds : null,
  }))
}

async function findCollections(
  scope: Scope,
  ids: string[],
  paths: Paths
): Promise<Found[]> {
  const collections = await listCollections(scope, ids)
  return collections.map(({ id, title, handle }) => ({
    kind: "collection",
    id,
    status: "available",
    name: title,
    nameField: "title",
    url: withHandle(paths.collection, handle),
    sales_channel_ids: null,
  }))
}

async function findCategories(
  scope: Scope,
  ids: string[],
  paths: Paths
): Promise<Found[]> {
  const categories = await describeCategories(scope, ids)
  return categories.map((category) => ({
    kind: "category",
    id: category.id,
    status: categoryStatus(category),
    name: category.name,
    nameField: "name",
    url: withHandle(paths.category, category.handle),
    sales_channel_ids: null,
  }))
}

/** What Medusa has as the names of these targets, in all of the languages at once. */
async function translationsOf(
  scope: Scope,
  locales: string[],
  targets: Found[]
): Promise<(target: Found, locale: string) => unknown> {
  const found =
    locales.length === 0 || targets.length === 0
      ? []
      : await scope.resolve(Modules.TRANSLATION).listTranslations({
          reference_id: targets.map(({ id }) => id),
          locale_code: locales,
        })
  const texts = new Map(
    found.map(({ reference_id, locale_code, translations }) => [
      `${locale_code} ${reference_id}`,
      translations as Record<string, unknown>,
    ])
  )
  return ({ id, nameField }, locale) =>
    texts.get(`${locale} ${id}`)?.[nameField]
}
