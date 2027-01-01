import { Button, Skeleton } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useHref } from "react-router-dom"
import {
  recordTexts,
  type DescribedRecord,
  type EditedRecord,
} from "../lib/described-records"
import { medusaRecordPath } from "../lib/sections"

/**
 * Above an entry for a record of Medusa: whose it is, what Medusa has of it and not
 * this form, and the way to it there.
 */
export const DescribedRecordNotice = ({
  record: edited,
}: {
  record: EditedRecord
}) => {
  const { t } = useTranslation()
  const { kind, state, record, name, isFetching, refetch } = edited
  const text = (key: string) => t(`${recordTexts(kind)}.editor.${key}`)

  if (state === "loading") {
    return <Skeleton style={{ height: 66 }} />
  }
  if (!record) {
    return (
      <Notice
        action={
          state === "failed" && (
            <Button
              type="button"
              size="small"
              variant="secondary"
              isLoading={isFetching}
              onClick={refetch}
            >
              {t("storefrontStudio.list.tryAgain")}
            </Button>
          )
        }
      >
        <p>{text(state)}</p>
      </Notice>
    )
  }
  return (
    <Notice action={<OpenRecord record={record} />}>
      <p>
        <strong className="txt-compact-small-plus text-ui-fg-base">
          {name}
        </strong>{" "}
        {text("keeps")}
      </p>
      {record.hidden && <p>{text(record.hidden)}</p>}
    </Notice>
  )
}

/** Opens beside the editor, which keeps what there is to undo. */
const OpenRecord = ({ record }: { record: DescribedRecord }) => {
  const { t } = useTranslation()
  const address = useHref(medusaRecordPath(record))
  return (
    <Button asChild size="small" variant="secondary">
      <a href={address} target="_blank" rel="noreferrer">
        {t(`${recordTexts(record.kind)}.editor.open`)}
      </a>
    </Button>
  )
}

const Notice = ({
  action,
  children,
}: {
  action: ReactNode
  children: ReactNode
}) => (
  <div className="sfs-tip sfs-described-record bg-ui-bg-subtle txt-compact-small text-ui-fg-subtle rounded-lg border">
    <span aria-hidden className="sfs-tip-bar" />
    <div className="sfs-notice-text flex flex-col gap-y-1">{children}</div>
    {action}
  </div>
)
