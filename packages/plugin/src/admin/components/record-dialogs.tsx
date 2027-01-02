import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { recordTexts, type DescribedRecord } from "../lib/api/described-records"
import { deleteEntry, type ListedEntry } from "../lib/api/entries"
import { touched } from "../lib/api/query-keys"
import { usePageTitle } from "../lib/texts/use-page-title"
import { ConfirmByNameDialog, type DialogProps } from "./confirm-dialog"
import { UnpublishAnyDialog } from "./unpublish-dialog"

type DialogRecord = Pick<DescribedRecord, "kind" | "title"> & {
  /** Medusa's plain one. Missing for a collection, which has none. */
  description?: string | null
  /** Why visitors see nothing of it now, whatever describes it. */
  hidden?: DescribedRecord["hidden"]
}

type RecordDialogProps = DialogProps & {
  record: DialogRecord
  /** What describes the record, which has it. */
  entry: ListedEntry
}

/** What visitors get in its place. Medusa's description can be empty. */
const usePlainText = ({ kind, description }: DialogRecord): string => {
  const { t } = useTranslation()
  return t(
    `${recordTexts(kind)}.${description?.trim() ? "thenPlain" : "thenNothing"}`
  )
}

const UnpublishRecordEntryDialog = ({
  record,
  entry,
  ...props
}: RecordDialogProps) => {
  const { t } = useTranslation()
  const title = usePageTitle()(record.title)
  const plainText = usePlainText(record)

  return (
    <UnpublishAnyDialog
      {...props}
      entry={entry}
      title={t(`${recordTexts(record.kind)}.unpublish.title`, { title })}
      description={
        <>
          {!record.hidden && <p>{plainText}</p>}
          <p>{t(`${recordTexts(record.kind)}.unpublish.stays`)}</p>
        </>
      }
      action={t(`${recordTexts(record.kind)}.actions.unpublish`)}
      done={t(`${recordTexts(record.kind)}.unpublish.done`, { title })}
    />
  )
}

const DeleteRecordEntryDialog = ({
  record,
  entry,
  ...props
}: RecordDialogProps) => {
  const { t } = useTranslation()
  const title = usePageTitle()(record.title)
  const plainText = usePlainText(record)

  return (
    <ConfirmByNameDialog
      {...props}
      touches={touched.content}
      name={title}
      title={t(`${recordTexts(record.kind)}.delete.title`, { title })}
      description={
        <>
          {entry.live && !record.hidden && <p>{plainText}</p>}
          <p>{t(`${recordTexts(record.kind)}.delete.text`)}</p>
        </>
      }
      action={t(`${recordTexts(record.kind)}.actions.delete`)}
      change={() => deleteEntry(entry.id)}
      onDone={() =>
        toast.success(t(`${recordTexts(record.kind)}.delete.done`, { title }))
      }
    />
  )
}

/** By the name of the action that opens it. */
export const recordDialogs = {
  unpublish: UnpublishRecordEntryDialog,
  delete: DeleteRecordEntryDialog,
}
