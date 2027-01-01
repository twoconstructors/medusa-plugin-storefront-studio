import type { PostFields } from "medusa-storefront-studio-react"
import { Fragment, type ReactNode } from "react"
import { dayText } from "../lib/day"
import type { LinkTo } from "../lib/languages"

/** "Workshop · December 12, 2026 · Marta", without what the post does not have. */
export function PostFacts({
  fields: { categories, date, author },
  locale,
  linkTo,
}: {
  fields: Pick<PostFields, "categories" | "date" | "author">
  locale: string
  linkTo: LinkTo
}) {
  const facts: { key: string; fact: ReactNode }[] = categories.map(
    ({ id, title, url }) => ({
      key: id,
      fact: <a href={linkTo(url)}>{title}</a>,
    })
  )
  if (date) {
    facts.push({
      key: "date",
      fact: <time dateTime={date}>{dayText(date, locale)}</time>,
    })
  }
  if (author) {
    facts.push({ key: "author", fact: author })
  }
  return facts.length === 0 ? null : (
    <p className="post-facts">
      {facts.map(({ key, fact }, index) => (
        <Fragment key={key}>
          {index > 0 && " · "}
          {fact}
        </Fragment>
      ))}
    </p>
  )
}
