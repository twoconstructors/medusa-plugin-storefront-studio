"use client"

import { PreviewConnection } from "medusa-storefront-studio-react/preview"
import { useRouter } from "next/navigation"

/** Fetches the preview again without a reload, so that it does not scroll. */
export function EditorConnection({ adminUrl }: { adminUrl: string }) {
  const router = useRouter()
  return (
    <PreviewConnection
      adminUrl={adminUrl}
      onRefresh={() => router.refresh()}
      onToken={(token) => {
        const query = new URLSearchParams(window.location.search)
        query.set("token", token)
        router.replace(`${window.location.pathname}?${query}`, {
          scroll: false,
        })
      }}
    />
  )
}
