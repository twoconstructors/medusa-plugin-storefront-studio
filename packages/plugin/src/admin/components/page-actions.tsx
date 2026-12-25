import {
  ArrowUpRightOnBox,
  EllipsisHorizontal,
  EyeSlash,
  House,
  PencilSquare,
  SquareTwoStack,
  Trash,
} from "@medusajs/icons"
import { DropdownMenu, IconButton, toast } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { duplicateEntry, useRefresh, type ListedEntry } from "../lib/entries"
import { useErrorText } from "../lib/use-error-text"
import { usePageTitle } from "../lib/use-page-title"
import { useLivePage } from "../lib/use-storefronts"
import { MenuAction } from "./menu-action"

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
        className="sfs-dropdown"
        align="end"
        // Below the row, and a little to the left, as it was drawn.
        alignOffset={10}
        sideOffset={17}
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
        <MenuAction
          icon={<PencilSquare />}
          label={t("storefrontStudio.pages.actions.edit")}
          onSelect={choose("edit")}
        />
        <OpenLiveAction entry={entry} />
        <MenuAction
          icon={<SquareTwoStack />}
          label={t("storefrontStudio.pages.actions.duplicate")}
          onSelect={() => duplicate.mutate(entry.id)}
        />
        <DropdownMenu.Separator />
        <MenuAction
          icon={<House />}
          label={t("storefrontStudio.pages.actions.homepage")}
          reason={
            notLive ? t("storefrontStudio.pages.homepage.notLive") : undefined
          }
          onSelect={choose("homepage")}
        />
        <MenuAction
          icon={<EyeSlash />}
          label={t("storefrontStudio.pages.actions.unpublish")}
          reason={
            notLive ? t("storefrontStudio.pages.unpublish.notLive") : inUse
          }
          onSelect={choose("unpublish")}
        />
        <DropdownMenu.Separator />
        <MenuAction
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

/** Only there while the menu is open, so that it asks for one page and not for all. */
const OpenLiveAction = ({ entry }: { entry: ListedEntry }) => {
  const { t } = useTranslation()
  const { address, reason } = useLivePage(entry)

  return (
    <MenuAction
      icon={<ArrowUpRightOnBox />}
      label={t("storefrontStudio.pages.actions.openLive")}
      reason={reason && t(`storefrontStudio.livePage.reasons.${reason}`)}
      href={address}
    />
  )
}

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
