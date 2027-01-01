import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import {
  parseTarget,
  toStoreText,
  type StoreTarget,
  type StoreTargets,
  type TargetKind,
} from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Paths } from "../../modules/storefront-studio/options"
import { visibleProducts } from "./product-visibility"
import { textsIn } from "./store-languages"

type Scope = MedusaStoreRequest["scope"]

/** A target that a visitor can reach, with its own texts. */
type Found = {
  id: string
  url: string
  name: string
  /** What Medusa's translations call the name. */
  nameField: "title" | "name"
  /** The language of its name. `null` for the original. */
  locale: string | null
}

/**
 * Where the targets of these links are now, for visitors of these channels, and
 * what they are called. The addresses are for the language that the visitor asked
 * for, also when the content around a link is shown in the original. The names are
 * in the language of that content. A target that a visitor cannot reach is left
 * out.
 */
export async function targetsOf(
  scope: Scope,
  links: string[],
  channelIds: string[],
  locale: string | null,
  nameLocale: string | null
): Promise<StoreTargets> {
  const ids: Record<TargetKind, Set<string>> = {
    page: new Set(),
    product: new Set(),
    collection: new Set(),
    category: new Set(),
  }
  for (const link of links) {
    const target = parseTarget(link)
    if (target) {
      ids[target.kind].add(target.id)
    }
  }
  if (Object.values(ids).every(({ size }) => size === 0)) {
    return new Map()
  }

  const paths = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .getPaths()
  const found: Record<TargetKind, Found[]> = {
    page: await findPages(scope, [...ids.page], paths, channelIds, locale),
    product: (
      await visibleProducts(scope, [...ids.product], channelIds)
    ).map(({ id, title, handle }) => ({
      id,
      url: withHandle(paths.product, handle),
      name: title,
      nameField: "title",
      locale,
    })),
    collection: await findCollections(scope, [...ids.collection], paths, locale),
    category: await findCategories(scope, [...ids.category], paths, locale),
  }
  const all = Object.values(found).flat()
  const texts = await textsIn(
    scope,
    nameLocale,
    all.flatMap((target) => (target.locale === null ? [] : [target.id]))
  )
  return new Map(
    Object.entries(found).flatMap(([kind, targets]) =>
      targets.map(({ id, url, name, nameField }): [string, StoreTarget] => [
        `${kind}:${id}`,
        { url, name: toStoreText(name, texts.get(id)?.[nameField]) },
      ])
    )
  )
}

async function findPages(
  scope: Scope,
  ids: string[],
  paths: Paths,
  channelIds: string[],
  locale: string | null
): Promise<Found[]> {
  if (ids.length === 0) {
    return []
  }
  const pages = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findReachablePages(ids, channelIds, locale)
  return pages.map(({ id, title, slug, is_homepage, locale }) => ({
    id,
    url: is_homepage ? "/" : withSlug(paths.page, slug),
    name: title,
    nameField: "title",
    locale,
  }))
}

/** The ones of these collections that exist. */
export async function listCollections(
  scope: Scope,
  ids: string[]
): Promise<{ id: string; title: string; handle: string }[]> {
  return ids.length === 0
    ? []
    : await scope
        .resolve(Modules.PRODUCT)
        .listProductCollections(
          { id: ids },
          { select: ["id", "title", "handle"], take: ids.length }
        )
}

async function findCollections(
  scope: Scope,
  ids: string[],
  paths: Paths,
  locale: string | null
): Promise<Found[]> {
  const collections = await listCollections(scope, ids)
  return collections.map(({ id, title, handle }) => ({
    id,
    url: withHandle(paths.collection, handle),
    name: title,
    nameField: "title",
    locale,
  }))
}

async function findCategories(
  scope: Scope,
  ids: string[],
  paths: Paths,
  locale: string | null
): Promise<Found[]> {
  return (await describeCategories(scope, ids))
    .filter(({ isShown, isInShown }) => isShown && isInShown)
    .map(({ id, name, handle }) => ({
      id,
      url: withHandle(paths.category, handle),
      name,
      nameField: "name",
      locale,
    }))
}

type DescribedCategory = Category & {
  /** Whether it is active and not internal. */
  isShown: boolean
  /** Whether every one above it is. */
  isInShown: boolean
}

/** The ones of these categories that exist. */
export async function describeCategories(
  scope: Scope,
  ids: string[]
): Promise<DescribedCategory[]> {
  const categories = await listCategories(scope, ids)
  /** Medusa keeps the ids of those above it, and its own, with a dot between them. */
  const chainOf = ({ mpath }: Category) => (mpath ?? "").split(".").filter(Boolean)
  const known = new Map(categories.map((category) => [category.id, category]))
  const above = [...new Set(categories.flatMap(chainOf))].filter(
    (id) => !known.has(id)
  )
  for (const category of await listCategories(scope, above)) {
    known.set(category.id, category)
  }
  const isShown = (id: string) => {
    const category = known.get(id)
    return category?.is_active === true && !category.is_internal
  }
  return categories.map((category) => ({
    ...category,
    isShown: isShown(category.id),
    isInShown: chainOf(category)
      .filter((id) => id !== category.id)
      .every(isShown),
  }))
}

/** Whether visitors can see it, and if not, whether that is its own doing. */
export const categoryStatus = ({
  isShown,
  isInShown,
}: Pick<DescribedCategory, "isShown" | "isInShown">) =>
  !isShown ? "inactive" : isInShown ? "available" : "inactive_above"

type Category = {
  id: string
  name: string
  handle: string
  mpath: string | null
  is_active: boolean
  is_internal: boolean
}

async function listCategories(
  scope: Scope,
  ids: string[]
): Promise<Category[]> {
  if (ids.length === 0) {
    return []
  }
  const categories = await scope.resolve(Modules.PRODUCT).listProductCategories(
    { id: ids },
    {
      select: ["id", "name", "handle", "mpath", "is_active", "is_internal"],
      take: ids.length,
    }
  )
  // Medusa's type leaves out `mpath`.
  return categories as unknown as Category[]
}

export const withSlug = (path: string, slug: string): string =>
  path.split(":slug").join(slug)

export const withHandle = (path: string, handle: string): string =>
  path.split(":handle").join(encodeURIComponent(handle))
