import type { Metadata } from "next"
import { EditorConnection } from "../../components/editor-connection"
import { PageContent } from "../../components/page-content"
import { getPreview, type PreviewProblem } from "../../lib/content"
import { adminUrl } from "../../lib/settings"

export const metadata: Metadata = { title: "Preview" }

const PROBLEMS: Record<PreviewProblem, string> = {
  refused: "This preview has expired. Open it again from the editor.",
  missing: "This storefront does not show this content.",
  failed: "The preview could not be loaded.",
}

/**
 * What the editor shows in its frame. `../../proxy.ts` sets its headers. The
 * address also has the content's `type`, which matters once a storefront shows
 * something other than pages.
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
        <PageContent page={preview} />
      )}
    </>
  )
}

/** A parameter can be missing, or there more than once. */
const textOf = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : ""
