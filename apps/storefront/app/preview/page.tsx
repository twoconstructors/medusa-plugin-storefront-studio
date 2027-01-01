import type { Metadata } from "next"
import { EditorConnection } from "../../components/editor-connection"
import { CategoryContent } from "../../components/category-content"
import { PageContent } from "../../components/page-content"
import { PostContent } from "../../components/post-content"
import { ProductContent } from "../../components/product-content"
import { ShopContent } from "../../components/shop-content"
import { textOf } from "../../lib/address"
import {
  getPreview,
  type Preview as Previewed,
  type PreviewProblem,
} from "../../lib/content"
import { getPreviewProduct } from "../../lib/products"
import { adminUrl } from "../../lib/settings"
import { SHOP } from "../../lib/shops"

export const metadata: Metadata = { title: "Preview" }

const PROBLEMS: Record<PreviewProblem, string> = {
  refused: "This preview has expired. Open it again from the editor.",
  missing: "This storefront does not show this content.",
  failed: "The preview could not be loaded.",
}

/**
 * What the editor shows in its frame. `../../proxy.ts` sets its headers. The
 * address also has the content's `type`, but so does the answer.
 */
export default async function PreviewPage({
  searchParams,
}: PageProps<"/preview">) {
  const { id, token, locale } = await searchParams
  const preview = await getPreview(textOf(id), textOf(token), textOf(locale))
  return (
    <>
      <EditorConnection adminUrl={adminUrl()} />
      {typeof preview === "string" ? (
        <main>
          <p>{PROBLEMS[preview]}</p>
        </main>
      ) : (
        <Preview entry={preview} />
      )}
    </>
  )
}

async function Preview({ entry }: { entry: Previewed }) {
  // The language of the answer, which can be another than the one asked for.
  const locale = entry.locale ?? ""
  if (entry.type === "page") {
    return <PageContent page={entry} locale={locale} isPreview />
  }
  if (entry.type === "post") {
    return <PostContent post={entry} locale={locale} isPreview />
  }
  if (entry.type === "post_category") {
    return <CategoryContent category={entry} locale={locale} />
  }
  if (entry.type === SHOP) {
    return <ShopContent shop={entry} locale={locale} isPreview />
  }
  const product = await getPreviewProduct(entry.product_id, locale)
  return (
    <ProductContent product={product} entry={entry} locale={locale} isPreview />
  )
}
