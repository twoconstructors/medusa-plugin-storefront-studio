import type { MedusaContainer } from "@medusajs/framework/types"
import type { ContentError, DraftContent } from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Paths, Storefront } from "../../modules/storefront-studio/options"

type Addressed = Pick<
  DraftContent,
  "slug" | "sales_channel_ids" | "translations"
>

/**
 * A warning for each address of a draft at which a storefront has something else,
 * such as `products/towel`, by the plugin's options. Only the code of the
 * storefront decides which of the two a visitor sees.
 */
export async function hiddenAddresses(
  container: MedusaContainer,
  type: string,
  draft: Addressed
): Promise<ContentError[]> {
  const service = container.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  return findHidden(
    type,
    draft,
    await service.getPaths(),
    await service.getStorefronts()
  )
}

export function findHidden(
  type: string,
  { slug, sales_channel_ids, translations }: Addressed,
  paths: Paths,
  storefronts: Pick<Storefront, "product_path" | "sales_channel_ids">[]
): ContentError[] {
  const own = Object.entries(paths).find(([kind]) => kind === type)?.[1]
  if (own === undefined) {
    return []
  }
  const others = [
    ...Object.entries(paths).flatMap(([kind, path]) =>
      kind === type ? [] : [path]
    ),
    // Only those that can show it. `null` is every channel.
    ...storefronts
      .filter(
        (storefront) =>
          sales_channel_ids === null ||
          storefront.sales_channel_ids === null ||
          storefront.sales_channel_ids.some((id) =>
            sales_channel_ids.includes(id)
          )
      )
      .map(({ product_path }) => product_path),
  ]
    // With the same form for both, the storefront has to look for each anyway.
    .filter((path) => formOf(path) !== formOf(own))
    .map(matcherOf)
  return [
    { path: "slug", slug },
    ...Object.entries(translations).map(([locale, translation]) => ({
      path: `translations.${locale}.slug`,
      slug: translation.slug,
    })),
  ].flatMap(({ path, slug }): ContentError[] => {
    const address = withoutEnd(own.split(":slug").join(slug))
    return slug !== "" && others.some((other) => other.test(address))
      ? [
          {
            path,
            code: "hidden_address",
            message: `The storefront has something else at addresses like "${address}", by the options of the plugin, so visitors may not find this there.`,
          },
        ]
      : []
  })
}

const PLACEHOLDER = /:(?:slug|handle)\b/

const withoutEnd = (path: string): string => path.replace(/\/$/, "")

const formOf = (path: string): string =>
  withoutEnd(path).split(PLACEHOLDER).join(":")

/** Finds the addresses of a path, in which a handle is one part. */
const matcherOf = (path: string): RegExp =>
  new RegExp(
    `^${withoutEnd(path)
      .split(PLACEHOLDER)
      .map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[^/]+")}$`
  )
