import { Button, Skeleton } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useHref } from "react-router-dom"
import {
  recordTexts,
  type DescribedRecord,
  type EditedRecord,
} from "../lib/described-records"
import { iconOf } from "../lib/link-kinds"
import { medusaRecordPath } from "../lib/sections"
import { InfoCard } from "./info-card"
import { Tip, TipTitle } from "./tip"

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
      <div className="sfs-described-record">
        <Tip>{text(state)}</Tip>
        {state === "failed" && (
          <div className="flex">
            <Button
              type="button"
              size="small"
              variant="secondary"
              isLoading={isFetching}
              onClick={refetch}
            >
              {t("storefrontStudio.list.tryAgain")}
            </Button>
          </div>
        )}
      </div>
    )
  }
  const Icon = iconOf(kind)
  return (
    <div className="sfs-described-record">
      {record.hidden && (
        <Tip isWarning>
          <TipTitle>{text("notSeen")}</TipTitle> {text(record.hidden)}
        </Tip>
      )}
      <InfoCard
        icon={<Icon />}
        title={name ?? ""}
        text={text("keeps")}
        action={<OpenRecord record={record} />}
      />
    </div>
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
