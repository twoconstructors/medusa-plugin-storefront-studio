import type { ReactNode } from "react"
import type { RichTextDocument, RichTextNode } from "./types.js"

/**
 * Renders the document that the Store API returns for a rich text. A node that
 * it does not know is left out, and a mark that it does not know has no effect.
 */
export function RichText({ content }: { content: RichTextDocument | null }) {
  return <>{renderBlocks(content?.content)}</>
}

function renderBlocks(nodes: RichTextNode[] = []): ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case "paragraph":
        return <p key={index}>{renderInline(node.content)}</p>
      case "heading":
        return node.attrs?.level === 2 ? (
          <h2 key={index}>{renderInline(node.content)}</h2>
        ) : (
          <h3 key={index}>{renderInline(node.content)}</h3>
        )
      case "bulletList":
        return <ul key={index}>{renderItems(node.content)}</ul>
      case "orderedList":
        return <ol key={index}>{renderItems(node.content)}</ol>
      default:
        return null
    }
  })
}

function renderItems(nodes: RichTextNode[] = []): ReactNode {
  return nodes.map((node, index) =>
    node.type === "listItem" ? (
      <li key={index}>{renderBlocks(node.content)}</li>
    ) : null
  )
}

/** A link with a bold word is several nodes, but one link for the visitor. */
function renderInline(nodes: RichTextNode[] = []): ReactNode {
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
      <a key={index} href={href}>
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
  return link && isSafeLink(link.attrs.href) ? link.attrs.href : undefined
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
