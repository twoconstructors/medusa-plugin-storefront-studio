import { toast } from "@medusajs/ui"
import { useId, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { endAt, unpublishEntry, type ListedEntry } from "../lib/api/entries"
import { touched } from "../lib/api/query-keys"
import { isToCome, problemWithEnd } from "../lib/schedule"
import { useTextsOf } from "../lib/texts/type-texts"
import { useScheduledAt } from "../lib/texts/use-edited-at"
import { ConfirmDialog, type DialogProps } from "./confirm-dialog"
import { TimeField, WhenChoice, ZoneHint, type When } from "./schedule-times"

/** Takes what is live offline, at once or at a time that is chosen. */
export const UnpublishAnyDialog = ({
  entry,
  title,
  description,
  action,
  done,
  ...props
}: DialogProps & {
  entry: ListedEntry
  title: string
  description: ReactNode
  action: string
  /** What to say once it is offline. */
  done: string
}) => {
  const { t } = useTranslation()
  const about = useTextsOf()(entry.type)
  const at = useScheduledAt()
  const id = useId()
  const [when, setWhen] = useState<When>("now")
  const [end, setEnd] = useState(() =>
    isToCome(entry.ends_at) ? new Date(entry.ends_at) : null
  )
  const isLater = when === "later"
  const problem = problemWithEnd(end)
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.schedule.${key}`, { ...about, ...values })
  const { scheduled } = entry

  return (
    <ConfirmDialog
      {...props}
      touches={touched.content}
      title={title}
      description={
        <>
          {description}
          {scheduled && !scheduled.refusal && (
            <p>
              {text("unpublish.again", {
                time: at.withWeekday(new Date(scheduled.starts_at)),
              })}
            </p>
          )}
        </>
      }
      action={isLater ? text("action") : action}
      isReady={!isLater || (end !== null && problem === undefined)}
      change={() =>
        isLater && end
          ? endAt(entry, end)
          : unpublishEntry(entry.id)
      }
      onDone={() =>
        toast.success(
          isLater && end ? text("endDone", { time: at.withWeekday(end) }) : done
        )
      }
    >
      <div className="flex flex-col gap-y-2">
        <span id={id} className="txt-compact-small-plus">
          {text("when")}
        </span>
        <WhenChoice
          labelledBy={id}
          value={when}
          nowText={text("unpublish.now")}
          laterText={text("unpublish.later")}
          onChange={setWhen}
        />
      </div>
      {isLater && (
        <div className="flex flex-col gap-y-2">
          <TimeField
            label={text("goesOffline")}
            value={end}
            error={problem && text(`problems.${problem}`)}
            onChange={setEnd}
          />
          <ZoneHint date={end} />
        </div>
      )}
    </ConfirmDialog>
  )
}
