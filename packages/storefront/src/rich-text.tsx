import type { ReactNode } from "react"
import type { RichTextDocument, RichTextNode } from "./types.js"

type Props = {
  content: RichTextDocument | null
  /**
   * Gives the address for a link, such as one with a language before it. Gets only
   * safe ones. Without it, a link leads where the editor said.
   */
  linkTo?: (url: string) => string
}

/**
 * Renders the document that the Store API returns for a rich text. A node that
 * it does not know is left out, and a mark that it does not know has no effect.
 */
export function RichText({ content, linkTo = (url) => url }: Props) {
  return <>{renderBlocks(content?.content, linkTo)}</>
}

type LinkTo = NonNullable<Props["linkTo"]>

function renderBlocks(
  nodes: RichTextNode[] = [],
  linkTo: LinkTo
): ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case "paragraph":
        return <p key={index}>{renderInline(node.content, linkTo)}</p>
      case "heading":
        return node.attrs?.level === 2 ? (
          <h2 key={index}>{renderInline(node.content, linkTo)}</h2>
        ) : (
          <h3 key={index}>{renderInline(node.content, linkTo)}</h3>
        )
      case "bulletList":
        return <ul key={index}>{renderItems(node.content, linkTo)}</ul>
      case "orderedList":
        return <ol key={index}>{renderItems(node.content, linkTo)}</ol>
      default:
        return null
    }
  })
}

function renderItems(nodes: RichTextNode[] = [], linkTo: LinkTo): ReactNode {
  return nodes.map((node, index) =>
    node.type === "listItem" ? (
      <li key={index}>{renderBlocks(node.content, linkTo)}</li>
    ) : null
  )
}

/** A link with a bold word is several nodes, but one link for the visitor. */
function renderInline(
  nodes: RichTextNode[] = [],
  linkTo: LinkTo
): ReactNode {
  const parts: { href: string | undefined; nodes: RichTextNode[] }[] = []
  for (const node of nodes) {
    const href = linkOf(node)
    const last = parts.at(-1)
    if (last && last.href === href) {
      last.nodes.push(node)
    } else {
      parts.push({ href, nodes: [node] })
    }
  }
  return parts.map(({ href, nodes }, index) => {
    const texts = nodes.map(renderText)
    return href === undefined ? (
      texts
    ) : (
      <a key={index} href={linkTo(href)}>
        {texts}
      </a>
    )
  })
}

function renderText(node: RichTextNode, index: number): ReactNode {
  if (node.type === "hardBreak") {
    return <br key={index} />
  }
  if (node.type !== "text") {
    return null
  }
  let text: ReactNode = node.text
  if (node.marks?.some(({ type }) => type === "italic")) {
    text = <em key={index}>{text}</em>
  }
  if (node.marks?.some(({ type }) => type === "bold")) {
    text = <strong key={index}>{text}</strong>
  }
  return text
}

function linkOf({ marks }: RichTextNode): string | undefined {
  const link = marks?.find((mark) => mark.type === "link")
  // The type has it, but a draft or a later version of the plugin may not.
  const href: unknown = link?.attrs?.href
  return typeof href === "string" && isSafeLink(href) ? href : undefined
}

/**
 * The server accepts only these too. Checked again, because a script in an
 * address would run in the storefront.
 */
function isSafeLink(href: string): boolean {
  return (
    /^(https?:\/\/[^/]|\/(?!\/)|mailto:|tel:)/i.test(href) &&
    // Browsers drop some of these, and read "\" as "/".
    !/[\u0000-\u001f\u007f\\]/.test(href)
  )
}
