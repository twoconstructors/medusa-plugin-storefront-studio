import type { ReactNode } from "react"
import type { Category, PreviewCategory } from "../lib/blog"
import { SiteFrame } from "./site-frame"

type Props = {
  category: Category | PreviewCategory
  /** The language that the visitor is in, or `""` for the original. */
  locale: string
  /** Its posts, which a preview does not have: they are not a part of the draft. */
  children?: ReactNode
}

export function CategoryContent({ category, locale, children }: Props) {
  const { description } = category.fields
  return (
    <SiteFrame locale={locale}>
      <main>
        <h1>{category.title}</h1>
        {description && <p className="lines">{description}</p>}
        {children}
      </main>
    </SiteFrame>
  )
}
