import type { Metadata } from "next"
import { EditorConnection } from "../../components/editor-connection"
import { PageContent } from "../../components/page-content"
import { ProductContent } from "../../components/product-content"
import {
  getPreview,
  type PreviewPage as PreviewedPage,
  type PreviewProblem,
  type PreviewProduct,
} from "../../lib/content"
import { getPreviewProduct } from "../../lib/products"
import { adminUrl } from "../../lib/settings"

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
  const language = textOf(locale)
  const preview = await getPreview(textOf(id), textOf(token), language)
  return (
    <>
      <EditorConnection adminUrl={adminUrl()} />
      {typeof preview === "string" ? (
        <main>
          <p>{PROBLEMS[preview]}</p>
        </main>
      ) : (
        <Preview entry={preview} locale={language} />
      )}
    </>
  )
}

async function Preview({
  entry,
  locale,
}: {
  entry: PreviewedPage | PreviewProduct
  locale: string
}) {
  if (entry.type === "page") {
    return <PageContent page={entry} />
  }
  const product = await getPreviewProduct(entry.product_id, locale)
  return <ProductContent product={product} entry={entry} />
}

/** A parameter can be missing, or there more than once. */
const textOf = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : ""
