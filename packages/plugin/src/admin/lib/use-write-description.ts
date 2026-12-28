import { toast } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { matchPath, useLocation, type Location } from "react-router-dom"
import { createDescription, useRefreshLists, type Entry } from "./entries"
import { useErrorText } from "./use-error-text"

/**
 * Stores the first draft of a product's description, and then opens it. It is `open`
 * that does so, on the screen at `path`: once the user is somewhere else, a late
 * answer opens nothing. Someone else can have begun one meanwhile, which is then the
 * one that is opened.
 */
export function useWriteDescription(
  { id, title }: { id: string; title: string },
  path: string,
  open: (entry: Entry, location: Location) => void
): { write: () => void; isWriting: boolean } {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const location = useLocation()
  /** Where the user is when an answer arrives, not where they asked for it. */
  const current = useRef(location)
  current.current = location
  const refreshLists = useRefreshLists()
  const create = useMutation({
    mutationFn: createDescription,
    networkMode: "always",
    // Also when it is not opened.
    onSuccess: () => void refreshLists(),
    onError: (error) => {
      toast.error(t("storefrontStudio.products.write.error", { title }), {
        description: errorText(error),
      })
      // The product can be gone, or its draft be there after all.
      void refreshLists()
    },
  })

  return {
    write: () => {
      if (!create.isPending) {
        create.mutate(id, {
          // Not called after the screen is gone, or the row of a list. That is still
          // there while the editor of another product is open over the list, which
          // then stays open.
          onSuccess: ({ entry }) => {
            if (matchPath(path, current.current.pathname)) {
              open(entry, current.current)
            }
          },
        })
      }
    },
    isWriting: create.isPending,
  }
}
