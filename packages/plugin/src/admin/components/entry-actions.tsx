import {
  ArrowUpRightOnBox,
  EyeSlash,
  House,
  PencilSquare,
  SquareTwoStack,
  Trash,
} from "@medusajs/icons"
import { DropdownMenu, toast } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { useContentPermissions } from "../lib/api/content-permissions"
import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import { useTextsOf } from "../lib/texts/type-texts"
import { duplicateEntry, type ListedEntry } from "../lib/api/entries"
import { useErrorText } from "../lib/texts/use-error-text"
import { usePageTitle } from "../lib/texts/use-page-title"
import { useLivePage } from "../lib/api/use-storefronts"
import { MenuAction } from "./menu-action"
import { focusRowMenu, RowMenu } from "./row-menu"

/** The actions that ask something first. */
export type EntryDialog = "homepage" | "unpublish" | "delete"

/** What can be done with a page, or with an entry of a type that the store adds. */
export const EntryActions = ({
  entry,
  onEdit,
  onOpen,
}: {
  entry: ListedEntry
  onEdit: () => void
  onOpen: (dialog: EntryDialog) => void
}) => {
  const { t } = useTranslation()
  const title = usePageTitle()(entry.draft.title)
  const duplicate = useDuplicate(title)

  const about = useTextsOf()(entry.type)
  const { reasonNotTo } = useContentPermissions()

  const notLive = !entry.live
  const inUse =
    entry.placements.length > 0
      ? t("storefrontStudio.errors.codes.entry_in_use", about)
      : undefined

  return (
    <RowMenu
      rowId={entry.id}
      label={t("storefrontStudio.pages.actions.label", { title })}
    >
      {(afterwards) => (
        <>
          <MenuAction
            icon={<PencilSquare />}
            label={t("storefrontStudio.pages.actions.edit")}
            onSelect={afterwards(() => {
              // The editor gives the focus back to what has it now.
              focusRowMenu(entry.id)
              onEdit()
            })}
          />
          <OpenLiveAction entry={entry} />
          <MenuAction
            icon={<SquareTwoStack />}
            label={t("storefrontStudio.pages.actions.duplicate")}
            reason={reasonNotTo("create")}
            onSelect={() => duplicate.mutate(entry.id)}
          />
          <DropdownMenu.Separator />
          {entry.type === "page" && (
            <MenuAction
              icon={<House />}
              label={t("storefrontStudio.pages.actions.homepage")}
              reason={
                reasonNotTo("update") ??
                (notLive
                  ? t("storefrontStudio.pages.homepage.notLive")
                  : undefined)
              }
              onSelect={afterwards(() => onOpen("homepage"))}
            />
          )}
          <MenuAction
            icon={<EyeSlash />}
            label={t("storefrontStudio.pages.actions.unpublish")}
            reason={
              reasonNotTo("update") ??
              (notLive
                ? t("storefrontStudio.pages.unpublish.notLive", about)
                : inUse)
            }
            onSelect={afterwards(() => onOpen("unpublish"))}
          />
          <DropdownMenu.Separator />
          <MenuAction
            icon={<Trash />}
            label={t("storefrontStudio.pages.actions.delete")}
            isDangerous
            reason={reasonNotTo("delete") ?? inUse}
            onSelect={afterwards(() => onOpen("delete"))}
          />
        </>
      )}
    </RowMenu>
  )
}

/** Only there while the menu is open, so that it asks for one page and not for all. */
const OpenLiveAction = ({ entry }: { entry: ListedEntry }) => {
  const { t } = useTranslation()
  const { address, reason } = useLivePage(entry)
  const about = useTextsOf()(entry.type)

  return (
    <MenuAction
      icon={<ArrowUpRightOnBox />}
      label={t("storefrontStudio.pages.actions.openLive", about)}
      reason={reason && t(`storefrontStudio.livePage.reasons.${reason}`, about)}
      href={address}
    />
  )
}

/** Its messages name the page and its copy, which can be on another page. */
const useDuplicate = (title: string) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const pageTitle = usePageTitle()
  const refresh = useRefresh(touched.drafts)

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
