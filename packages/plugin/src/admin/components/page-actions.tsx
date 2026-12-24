import {
  EllipsisHorizontal,
  EyeSlash,
  House,
  PencilSquare,
  SquareTwoStack,
  Trash,
} from "@medusajs/icons"
import { clx, DropdownMenu, IconButton, toast } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useRef, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { duplicateEntry, useRefresh, type ListedEntry } from "../lib/entries"
import { useErrorText } from "../lib/use-error-text"
import { usePageTitle } from "../lib/use-page-title"

/** The actions that ask something first. */
export type PageDialog = "homepage" | "unpublish" | "delete"

/** To find the row again after a dialog, also when the list was loaded again. */
export const actionsButtonId = (entryId: string) => `sfs-actions-${entryId}`

/**
 * A row's menu. Medusa's `ActionMenu` shows why an action is disabled only to a
 * mouse, and has no say in where the focus goes; here the reason is a text.
 */
export const PageActions = ({
  entry,
  onEdit,
  onOpen,
}: {
  entry: ListedEntry
  onEdit: () => void
  onOpen: (dialog: PageDialog) => void
}) => {
  const { t } = useTranslation()
  const title = usePageTitle()(entry.draft.title)
  const duplicate = useDuplicate(title)
  const chosen = useRef<PageDialog | "edit">(undefined)
  const choose = (action: PageDialog | "edit") => () => {
    chosen.current = action
  }

  const notLive = !entry.live
  const inUse =
    entry.placements.length > 0
      ? t("storefrontStudio.errors.codes.entry_in_use")
      : undefined

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <IconButton
          id={actionsButtonId(entry.id)}
          size="small"
          variant="transparent"
          aria-label={t("storefrontStudio.pages.actions.label", { title })}
        >
          <EllipsisHorizontal />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="end"
        // What was chosen opens after the menu is gone, so that it takes no focus.
        onCloseAutoFocus={(event) => {
          const action = chosen.current
          chosen.current = undefined
          if (action === "edit") {
            // The editor gives the focus back to what has it now.
            event.preventDefault()
            document.getElementById(actionsButtonId(entry.id))?.focus()
            onEdit()
          } else if (action) {
            event.preventDefault()
            onOpen(action)
          }
        }}
      >
        <Action
          icon={<PencilSquare />}
          label={t("storefrontStudio.pages.actions.edit")}
          onSelect={choose("edit")}
        />
        <Action
          icon={<SquareTwoStack />}
          label={t("storefrontStudio.pages.actions.duplicate")}
          onSelect={() => duplicate.mutate(entry.id)}
        />
        <DropdownMenu.Separator />
        <Action
          icon={<House />}
          label={t("storefrontStudio.pages.actions.homepage")}
          reason={
            notLive ? t("storefrontStudio.pages.homepage.notLive") : undefined
          }
          onSelect={choose("homepage")}
        />
        <Action
          icon={<EyeSlash />}
          label={t("storefrontStudio.pages.actions.unpublish")}
          reason={
            notLive ? t("storefrontStudio.pages.unpublish.notLive") : inUse
          }
          onSelect={choose("unpublish")}
        />
        <DropdownMenu.Separator />
        <Action
          icon={<Trash />}
          label={t("storefrontStudio.pages.actions.delete")}
          isDangerous
          reason={inUse}
          onSelect={choose("delete")}
        />
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}

const Action = ({
  icon,
  label,
  reason,
  isDangerous = false,
  onSelect,
}: {
  icon: ReactNode
  label: string
  /** Why it cannot be used, if it cannot. */
  reason?: string
  isDangerous?: boolean
  onSelect: () => void
}) => (
  <DropdownMenu.Item
    disabled={reason !== undefined}
    onSelect={onSelect}
    className={clx(
      "flex items-center gap-x-2",
      reason !== undefined
        ? "[&_svg]:text-ui-fg-disabled"
        : isDangerous
          ? "text-ui-fg-error"
          : "[&_svg]:text-ui-fg-subtle"
    )}
  >
    {icon}
    <div className="flex flex-col">
      <span>{label}</span>
      {reason !== undefined && (
        <span
          className="txt-compact-xsmall text-ui-fg-muted"
          style={{ maxWidth: 220 }}
        >
          {reason}
        </span>
      )}
    </div>
  </DropdownMenu.Item>
)

/** Its messages name the page and its copy, which can be on another page. */
const useDuplicate = (title: string) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const pageTitle = usePageTitle()
  const refresh = useRefresh()

  return useMutation({
    mutationFn: duplicateEntry,
    networkMode: "always",
    onSuccess: ({ entry }) => {
      toast.success(
        t("storefrontStudio.pages.duplicate.done", {
          title: pageTitle(entry.draft.title),
        })
      )
    },
    onError: (error) => {
      toast.error(t("storefrontStudio.pages.duplicate.error", { title }), {
        description: errorText(error),
      })
    },
    onSettled: refresh,
  })
}
