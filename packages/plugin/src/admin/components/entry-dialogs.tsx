import { touched } from "../lib/api/query-keys"
import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useTextsOf } from "../lib/texts/type-texts"
import { deleteEntry, type ListedEntry } from "../lib/api/entries"
import { useAddressOf } from "../lib/hooks/use-address-of"
import { usePageTitle } from "../lib/texts/use-page-title"
import { ConfirmByNameDialog, type DialogProps } from "./confirm-dialog"
import { UnpublishAnyDialog } from "./unpublish-dialog"

type EntryDialogProps = DialogProps & { entry: ListedEntry }

export const UnpublishDialog = ({ entry, ...props }: EntryDialogProps) => {
  const { t } = useTranslation()
  const addressOf = useAddressOf(entry.type)
  const about = useTextsOf()(entry.type)
  const title = usePageTitle()(entry.draft.title)

  return (
    <UnpublishAnyDialog
      {...props}
      entry={entry}
      title={t("storefrontStudio.pages.unpublish.title", { title })}
      description={
        <>
          <p>
            {t("storefrontStudio.pages.unpublish.text", {
              // The draft can have another one, which visitors do not know yet.
              address: addressOf(entry.live?.slug ?? ""),
            })}
          </p>
          <p>{t("storefrontStudio.pages.unpublish.stays", about)}</p>
          <PostsOfCategory entry={entry} />
        </>
      }
      action={t("storefrontStudio.pages.actions.unpublish")}
      done={t("storefrontStudio.pages.unpublish.done", { title })}
    />
  )
}

/** Of a category with posts, which lose it at once and stay as they are. */
const PostsOfCategory = ({ entry: { post_count } }: { entry: ListedEntry }) => {
  const { t } = useTranslation()
  return post_count ? (
    <p>{t("storefrontStudio.categories.posts", { count: post_count })}</p>
  ) : null
}

export const DeleteDialog = ({ entry, ...props }: EntryDialogProps) => {
  const { t } = useTranslation()
  const about = useTextsOf()(entry.type)
  const title = usePageTitle()(entry.draft.title)

  return (
    <ConfirmByNameDialog
      {...props}
      touches={touched.content}
      name={title}
      title={t("storefrontStudio.pages.delete.title", { title })}
      description={
        <>
          {/* What happens to the posts is the first that one wants to know. */}
          <PostsOfCategory entry={entry} />
          <p>
            {entry.post_count
              ? t(
                  `storefrontStudio.categories.${entry.live ? "deleteTextLive" : "deleteText"}`
                )
              : t(
                  entry.live
                    ? "storefrontStudio.pages.delete.textLive"
                    : "storefrontStudio.pages.delete.text",
                  about
                )}
          </p>
        </>
      }
      action={t("storefrontStudio.pages.actions.delete")}
      change={() => deleteEntry(entry.id)}
      onDone={() =>
        toast.success(t("storefrontStudio.pages.delete.done", { title }))
      }
    />
  )
}
