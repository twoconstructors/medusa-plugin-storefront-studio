import type { Post, PreviewPost } from "../lib/blog"
import { linksIn } from "../lib/languages"
import { versionsOf } from "../lib/versions"
import { Blocks } from "./blocks"
import { PostFacts } from "./post-facts"
import { SiteFrame } from "./site-frame"

type Props = {
  post: Post | PreviewPost
  /** The language that the visitor is in, or `""` for the original. */
  locale: string
  isPreview?: boolean
}

/** The same for a live post and a preview, so that they never differ. */
export async function PostContent({ post, locale, isPreview = false }: Props) {
  const { excerpt, cover } = post.fields
  const linkTo = await linksIn(locale)
  return (
    <SiteFrame
      locale={locale}
      languages={{ versions: await versionsOf(post), locale }}
    >
      <main>
        <article className="post">
          <PostFacts fields={post.fields} locale={locale} linkTo={linkTo} />
          <h1>{post.title}</h1>
          {excerpt && <p className="lines">{excerpt}</p>}
          {cover && (
            <img
              src={cover.url}
              alt={cover.alt}
              // The browser keeps the place free, so the page does not jump.
              width={cover.width ?? undefined}
              height={cover.height ?? undefined}
            />
          )}
        </article>
        <Blocks entry={post} locale={locale} isPreview={isPreview} />
      </main>
    </SiteFrame>
  )
}
