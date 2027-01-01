import type { LinkTo } from "../lib/languages"
import { PAGE_SIZE, type PostList as Posts } from "../lib/blog"
import { PostFacts } from "./post-facts"

/** The posts of one page of the blog, with the ways to the pages beside it. */
export function PostList({
  posts: { entries, count },
  page,
  path,
  locale,
  linkTo,
}: {
  posts: Posts
  page: number
  /** Of the list itself, for its other pages. */
  path: string
  locale: string
  linkTo: LinkTo
}) {
  const hasOlder = page * PAGE_SIZE < count
  return (
    <>
      {entries.length === 0 && <p>There are no posts here yet.</p>}
      <ul className="posts">
        {entries.map(({ id, title, slug, fields }) => (
          <li key={id}>
            {fields.cover && (
              <img
                src={fields.cover.url}
                alt={fields.cover.alt}
                width={fields.cover.width ?? undefined}
                height={fields.cover.height ?? undefined}
              />
            )}
            <h2>
              <a href={linkTo(`/blog/${slug}`)}>{title}</a>
            </h2>
            <PostFacts fields={fields} locale={locale} linkTo={linkTo} />
            {fields.excerpt && <p className="lines">{fields.excerpt}</p>}
          </li>
        ))}
      </ul>
      {(page > 1 || hasOlder) && (
        <nav className="post-pages" aria-label="More posts">
          {page > 1 && (
            <a href={page === 2 ? path : `${path}?page=${page - 1}`}>
              Newer posts
            </a>
          )}
          {hasOlder && <a href={`${path}?page=${page + 1}`}>Older posts</a>}
        </nav>
      )}
    </>
  )
}
