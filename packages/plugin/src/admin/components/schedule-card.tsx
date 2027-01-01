import { Clock, ExclamationCircle } from "@medusajs/icons"
import { Button, clx } from "@medusajs/ui"
import { useEffect, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useHref } from "react-router-dom"
import { loadEntry, type Entry } from "../lib/entries"
import { nextChangeOf, type Refusal } from "../lib/schedule"
import { editorPath } from "../lib/sections"
import { useTypeTexts } from "../lib/type-texts"
import { useContentErrorText } from "../lib/use-content-error-text"
import { isToday, useScheduledAt } from "../lib/use-edited-at"
import { useCodeText } from "../lib/use-error-text"
import type { DraftEditor } from "./draft-editor"

/** Of the button that opens the drawer, which gives the focus back to it. */
export const SCHEDULE_BUTTON_ID = "sfs-change-time"

const TITLE_ID = "sfs-schedule-title"

/** How many of the reasons it says. The summary has all of them. */
const MAX_REASONS = 3

/** How often it is asked whether what is due is done. */
const ASK_AGAIN = 20_000

/** Above the form: what goes live or offline by itself, and when, or why it did not. */
export const ScheduleCard = ({ editor }: { editor: DraftEditor }) => {
  const { entry } = editor.state
  const next = entry && nextChangeOf(entry)
  useNews(editor, next?.refusal ? undefined : next?.at.getTime())
  if (!entry || !next) {
    return null
  }
  return next.refusal ? (
    <Refused editor={editor} entry={entry} next={{ ...next, refusal: next.refusal }} />
  ) : (
    <Waiting editor={editor} entry={entry} next={next} />
  )
}

type Next = NonNullable<ReturnType<typeof nextChangeOf>>

const Waiting = ({
  editor,
  entry: { scheduled, draft, ends_at },
  next: { kind, at },
}: {
  editor: DraftEditor
  entry: Entry
  next: Next
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const when = useScheduledAt()
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.schedule.card.${key}`, { ...about, ...values })
  const isOlder = scheduled !== null && scheduled.revision !== draft.revision
  const sentences = [
    // Of what is live until then.
    scheduled &&
      ends_at !== null &&
      new Date(ends_at) < at &&
      text("liveEnds", { time: when.inLine(new Date(ends_at)) }),
    scheduled?.ends_at &&
      text("ends", { time: when.inLine(new Date(scheduled.ends_at)) }),
    isOlder && text("older"),
  ].filter(Boolean)
  return (
    <Card
      icon={<Clock aria-hidden className="shrink-0" />}
      title={text(kind, { time: when.withWeekday(at) })}
      text={sentences.join(" ")}
    >
      <ChangeTime editor={editor} />
      {isOlder && (
        <CardButton editor={editor} onClick={editor.openSchedule}>
          {text("include")}
        </CardButton>
      )}
    </Card>
  )
}

const Refused = ({
  editor,
  entry,
  next: { kind, at, refusal },
}: {
  editor: DraftEditor
  entry: Entry
  next: Next & { refusal: Refusal }
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const when = useScheduledAt()
  const errors = refusal.errors.slice(0, MAX_REASONS)
  const errorText = useContentErrorText(errors)
  const codeText = useCodeText()
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.schedule.card.${key}`, { ...about, ...values })
  const isEnd = kind === "end"
  const reasons = new Set(
    errors.length > 0
      ? errors.map((error) => errorText(error, { isSentence: true }))
      : [codeText(refusal)]
  )
  const other = errors.find(({ used_by }) => used_by?.id)?.used_by
  return (
    <Card
      isWrong
      icon={<ExclamationCircle aria-hidden className="shrink-0" />}
      title={text(isEnd ? "stillLive" : "notPublished", {
        time: when.inLine(at),
        context: isToday(at) ? "today" : undefined,
      })}
      text={[...reasons, text(isEnd ? "chooseAgain" : "correct")].join(" ")}
    >
      {isEnd ? (
        <ChangeTime editor={editor} />
      ) : (
        <>
          <CardButton editor={editor} onClick={editor.openSchedule}>
            {text("again")}
          </CardButton>
          {other?.id !== undefined && (
            <OpenOther type={entry.type} id={other.id}>
              {text("open", { title: other.title })}
            </OpenOther>
          )}
          <ChangeTime editor={editor} />
        </>
      )}
    </Card>
  )
}

/** Beside the editor, which keeps what is not saved. */
const OpenOther = ({
  type,
  id,
  children,
}: {
  type: string
  id: string
  children: string
}) => (
  <Button asChild size="small" variant="secondary">
    <a
      href={useHref(editorPath({ type, id }))}
      target="_blank"
      rel="noreferrer"
    >
      {children}
    </a>
  </Button>
)

const ChangeTime = ({ editor }: { editor: DraftEditor }) => {
  const { t } = useTranslation()
  return (
    <CardButton
      id={SCHEDULE_BUTTON_ID}
      editor={editor}
      onClick={() => editor.setChangingTime(true)}
    >
      {t("storefrontStudio.schedule.changeTime")}
    </CardButton>
  )
}

const CardButton = ({
  id,
  editor,
  onClick,
  children,
}: {
  id?: string
  editor: DraftEditor
  onClick: () => void
  children: ReactNode
}) => (
  <Button
    id={id}
    type="button"
    size="small"
    variant="secondary"
    disabled={editor.isInert || editor.isPreparing}
    onClick={onClick}
  >
    {children}
  </Button>
)

const Card = ({
  isWrong = false,
  icon,
  title,
  text,
  children,
}: {
  isWrong?: boolean
  icon: ReactNode
  title: string
  text: string
  children: ReactNode
}) => (
  <section
    aria-labelledby={TITLE_ID}
    className={clx(
      "sfs-notice sfs-schedule txt-compact-small rounded-lg",
      !isWrong && "sfs-schedule-waiting"
    )}
  >
    {icon}
    <div className="sfs-notice-text">
      <p id={TITLE_ID} className="txt-compact-small-plus">
        {title}
      </p>
      {text && <p>{text}</p>}
      <div className="sfs-schedule-buttons">{children}</div>
    </div>
  </section>
)

/** Once the time has come, asks what came of it until that is known. */
function useNews({ store, state: { entry } }: DraftEditor, due?: number): void {
  const id = entry?.id
  useEffect(() => {
    if (id === undefined || due === undefined) {
      return
    }
    const timer = setInterval(() => {
      if (Date.now() > due && !store.isBusy()) {
        loadEntry(id).then(
          (loaded) => store.takeNews(loaded.entry),
          // Without a connection, it is asked again.
          () => undefined
        )
      }
    }, ASK_AGAIN)
    return () => clearInterval(timer)
  }, [id, due])
}
