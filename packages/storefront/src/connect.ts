/** Marks the messages between the plugin's editor and a preview page. */
const SOURCE = "storefront-studio"

export type PreviewHandlers = {
  /** The draft was saved: fetch it again, without a reload. */
  onRefresh: () => void
  /** Fetch with this token now, and from now on. */
  onToken: (token: string) => void
}

/**
 * Listens to the editor that has the page in its frame, and keeps the page's
 * links from leading away. Does nothing for a page that is not in a frame.
 * Gives back what ends it.
 */
export function connectToEditor(
  page: Window,
  adminUrl: string,
  { onRefresh, onToken }: PreviewHandlers
): () => void {
  const editor = page.parent
  if (editor === page) {
    return () => {}
  }
  const { origin, protocol } = new URL(adminUrl)
  // Any other has the origin "null", as every frame with a sandbox can have.
  if (protocol !== "https:" && protocol !== "http:") {
    throw new Error(
      `The admin's address must start with https:// or http://, but is "${adminUrl}".`
    )
  }

  const receive = ({ data, origin: sender, source }: MessageEvent) => {
    if (
      sender !== origin ||
      source !== editor ||
      typeof data !== "object" ||
      data?.source !== SOURCE
    ) {
      return
    }
    if (data.type === "refresh") {
      onRefresh()
    } else if (data.type === "token" && typeof data.token === "string") {
      onToken(data.token)
    }
  }
  const stay = (event: MouseEvent) => {
    const target = event.target as Element | null
    if (target?.closest?.("a[href], area[href]")) {
      event.preventDefault()
    }
  }

  // Before the links' own handlers, which then see that it is prevented.
  const first = { capture: true }
  page.addEventListener("message", receive)
  page.addEventListener("click", stay, first)
  editor.postMessage({ source: SOURCE, type: "ready" }, origin)
  return () => {
    page.removeEventListener("message", receive)
    page.removeEventListener("click", stay, first)
  }
}
