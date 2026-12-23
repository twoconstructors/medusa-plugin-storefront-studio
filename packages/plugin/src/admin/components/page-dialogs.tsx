import { Input, Label, toast } from "@medusajs/ui"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { deleteEntry, unpublishEntry, type ListedEntry } from "../lib/entries"
import { asShown, usePageTitle } from "../lib/use-page-title"
import { ConfirmDialog, type DialogProps } from "./confirm-dialog"

type PageDialogProps = DialogProps & { entry: ListedEntry }

export const UnpublishDialog = ({ entry, ...props }: PageDialogProps) => {
  const { t } = useTranslation()
  const title = usePageTitle()(entry.draft.title)

  return (
    <ConfirmDialog
      {...props}
      title={t("storefrontStudio.pages.unpublish.title", { title })}
      description={
        <>
          <p>
            {t("storefrontStudio.pages.unpublish.text", {
              // The draft can have another one, which visitors do not know yet.
              address: `/${entry.live?.slug ?? ""}`,
            })}
          </p>
          <p>{t("storefrontStudio.pages.unpublish.stays")}</p>
        </>
      }
      action={t("storefrontStudio.pages.actions.unpublish")}
      change={() => unpublishEntry(entry.id)}
      onDone={() =>
        toast.success(t("storefrontStudio.pages.unpublish.done", { title }))
      }
    />
  )
}

export const DeleteDialog = ({ entry, ...props }: PageDialogProps) => {
  const { t } = useTranslation()
  const title = usePageTitle()(entry.draft.title)
  const [typed, setTyped] = useState("")
  const inputId = useId()

  return (
    <ConfirmDialog
      {...props}
      title={t("storefrontStudio.pages.delete.title", { title })}
      description={
        <p>
          {t(
            entry.live
              ? "storefrontStudio.pages.delete.textLive"
              : "storefrontStudio.pages.delete.text"
          )}
        </p>
      }
      action={t("storefrontStudio.pages.actions.delete")}
      isDangerous
      isReady={asShown(typed) === title}
      change={() => deleteEntry(entry.id)}
      onDone={() =>
        toast.success(t("storefrontStudio.pages.delete.done", { title }))
      }
    >
      <div className="flex flex-col gap-y-2">
        <Label htmlFor={inputId} size="small" weight="plus">
          {t("storefrontStudio.pages.delete.confirm", { title })}
        </Label>
        <Input
          id={inputId}
          autoFocus
          autoComplete="off"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
    </ConfirmDialog>
  )
}
