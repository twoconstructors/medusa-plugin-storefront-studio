import { touched } from "../lib/api/query-keys"
import { Input, Label } from "@medusajs/ui"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { asShown } from "../lib/texts/use-page-title"
import { ConfirmDialog, type DialogProps } from "./confirm-dialog"

/** Changes the name of a menu, which is a part of its draft. */
export const RenameMenuDialog = ({
  title,
  onRename,
  ...props
}: DialogProps & { title: string; onRename: (title: string) => void }) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.menus.editor.rename.${key}`)
  const [name, setName] = useState(title)
  const inputId = useId()
  return (
    <ConfirmDialog
      {...props}
      title={text("title")}
      description={text("text")}
      action={text("confirm")}
      touches={touched.nothing}
      isReady={asShown(name) !== ""}
      change={() => Promise.resolve(onRename(name.trim()))}
      onDone={() => {}}
    >
      <div className="flex flex-col gap-y-1">
        <Label htmlFor={inputId} size="small" weight="plus">
          {text("name")}
        </Label>
        <Input
          id={inputId}
          autoFocus
          autoComplete="off"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
    </ConfirmDialog>
  )
}
