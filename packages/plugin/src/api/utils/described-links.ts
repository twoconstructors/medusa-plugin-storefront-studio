import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { parseTarget, toStoreText, type TargetKind } from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Paths } from "../../modules/storefront-studio/options"
import {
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
  /** A page that is not published. */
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
 * where they are, and whether visitors can reach them. A page that is not live is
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
  const idsOf = (kind: TargetKind) =>
    targets.flatMap((target) => (target.kind === kind ? target.id : []))
  const paths = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .getPaths()
  const { others } = await storeLanguages(scope)
  const mayReadKind = (kind: TargetKind) =>
    kind === "page" || mayRead(req, RECORD_RESOURCES[kind])
  const allowedIds = (kind: TargetKind) =>
    mayReadKind(kind) ? idsOf(kind) : []

  const found: Record<TargetKind, Found[]> = {
    page: await findPages(scope, idsOf("page"), paths),
    product: await findProducts(req, allowedIds("product"), paths),
    collection: await findCollections(scope, allowedIds("collection"), paths),
    category: await findCategories(scope, allowedIds("category"), paths),
  }
  const textOf = await translationsOf(
    scope,
    others,
    Object.values(found).flat()
  )

  return targets.map(({ link, kind, id }) => {
    const target = found[kind].find((target) => target.id === id)
    if (!target) {
      const status = mayReadKind(kind) ? "unknown" : "not_allowed"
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

const NOTHING = {
  name: null,
  url: null,
  sales_channel_ids: null,
  locales: {},
} satisfies Partial<Described>

type Scope = ScopedRequest["scope"]

async function findPages(
  scope: Scope,
  ids: string[],
  paths: Paths
): Promise<Found[]> {
  if (ids.length === 0) {
    return []
  }
  const pages = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findLinkedPages(ids)
  return pages.map((page) => {
    const urlOf = (slug: string) =>
      page.is_homepage ? "/" : slug === "" ? null : withSlug(paths.page, slug)
    return {
      id: page.id,
      status: page.is_live ? "available" : "not_live",
      name: page.title,
      nameField: "title",
      url: urlOf(page.slug),
      sales_channel_ids: page.sales_channel_ids,
      own: Object.fromEntries(
        page.locales.map(({ locale, is_enabled, slug, title }) => [
          locale,
          {
            // A homepage is there in every language, if need be in the original.
            is_enabled: is_enabled || page.is_homepage,
            url: urlOf(slug || page.slug),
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
  return categories.map(({ id, name, handle, isShown, isInShown }) => ({
    id,
    status: !isShown ? "inactive" : isInShown ? "available" : "inactive_above",
    name,
    nameField: "name",
    url: withHandle(paths.category, handle),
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
