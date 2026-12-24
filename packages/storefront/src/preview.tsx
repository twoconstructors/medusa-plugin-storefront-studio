"use client"

import { useEffect, useRef } from "react"
import { connectToEditor, type PreviewHandlers } from "./connect.js"

export type PreviewConnectionProps = PreviewHandlers & {
  /** Where Medusa's admin is, such as `https://admin.example.com`. */
  adminUrl: string
}

/**
 * Connects the preview page to the editor that shows it. Render it whatever the
 * page shows: after a refused token, only the editor can send a new one.
 */
export function PreviewConnection({
  adminUrl,
  onRefresh,
  onToken,
}: PreviewConnectionProps) {
  const handlers = useRef<PreviewHandlers>({ onRefresh, onToken })
  useEffect(() => {
    handlers.current = { onRefresh, onToken }
  })
  useEffect(
    () =>
      connectToEditor(window, adminUrl, {
        onRefresh: () => handlers.current.onRefresh(),
        onToken: (token) => handlers.current.onToken(token),
      }),
    [adminUrl]
  )
  return null
}
