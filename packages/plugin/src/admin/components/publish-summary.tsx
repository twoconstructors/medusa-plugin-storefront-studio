import {
  CalendarMini,
  Link as LinkIcon,
  MagnifyingGlass,
  PencilSquare,
  Photo,
  Plus,
  Tag,
  Text as TextIcon,
} from "@medusajs/icons"
import {
  Badge,
  Button,
  Drawer,
  Heading,
  Skeleton,
  Switch,
  Text,
} from "@medusajs/ui"
import { useEffect, useId, useMemo, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { withoutReplaces } from "../../definitions/replaces"
import { changesOf, withoutAddedParts, type Change } from "../lib/changes"
import {
  partsOf,
  translationPath,
  withParts,
  type DraftParts,
  type EditedContent,
} from "../lib/draft-parts"
import { contentBeside } from "../lib/draft-store"
import { recordTexts, type EditedRecord } from "../lib/described-records"
import { useTypeTexts } from "../lib/type-texts"
import {
  useLiveVersion,
  type Entry,
  type PublishedVersion,
} from "../lib/entries"
import { POST } from "../lib/edited-type"
import { isSame } from "../lib/is-same"
import type { Languages } from "../lib/languages"
import { useCategoryNames, usePostCategories } from "../lib/post-categories"
import { useSalesChannels } from "../lib/sales-channels"
import type { LanguageStatus } from "../lib/translation-status"
import { useAddressOf } from "../lib/use-address-of"
import { toDay } from "../lib/date-filter"
import {
  isToCome,
  problemWithTimes,
  type ScheduledTimes,
} from "../lib/schedule"
import {
  isToday,
  useDayText,
  useScheduledAt,
  useSince,
  useWordList,
} from "../lib/use-edited-at"
import { useErrorText } from "../lib/use-error-text"
import { useSummaryLines, type SummaryLine } from "../lib/use-summary-lines"
import { ActionButton } from "./action-button"
import { TypeIcon } from "./block-picture"
import { PUBLISH_BUTTON_ID } from "./editor-header"
import { TimeField, WhenChoice, ZoneHint, type When } from "./schedule-times"
import { Tip } from "./tip"
import { hideLiveMessage } from "./live-message"

/**
 * What a publish will change, before it does. The draft is saved by then. A language
 * that is switched here is only given to `onPublish`.
 */
export const PublishSummary = ({
  title,
  record,
  entry,
  content,
  definition,
  blockTypes,
  languages,
  status,
  languageName,
  isHomepage = false,
  wasPublished = false,
  visibility,
  times,
  canEnd,
  onPublish,
  onClose,
}: {
  /** Of the summary, with the name of what it is about. */
  title: string
  /** The record of Medusa that it describes. Missing for anything else. */
  record?: EditedRecord
  entry: Entry
  content: EditedContent
  definition: DefinitionDescription
  blockTypes: DefinitionDescription[]
  /** Missing when it is not known which there are. */
  languages: Languages | undefined
  /** Of the languages in the draft. */
  status: LanguageStatus[]
  /** Of a language by its code, also of one that the store does not have. */
  languageName: (code: string) => string
  /** A homepage is there in every language, if need be in the original. */
  isHomepage?: boolean
  /** Whether it was ever live. */
  wasPublished?: boolean
  /** Who will see it, for an entry without sales channels of its own. */
  visibility?: string
  /** When it is to go live, unless that is now. */
  times: Pick<ScheduledTimes, "starts_at" | "ends_at"> | undefined
  /** Whether it can go offline by itself. */
  canEnd: boolean
  /** With the languages that were switched, as parts of the draft, and when. */
  onPublish: (switched: DraftParts, times?: ScheduledTimes) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const isLive = entry.live !== null
  const live = useLiveVersion(entry.id, { enabled: isLive })
  /** By path, all that were touched, also those that are as they were again. */
  const [touched, setTouched] = useState<DraftParts>({})
  const published = withParts(content, touched)

  const [when, setWhen] = useState<When>(times ? "later" : "now")
  const isLater = when === "later"
  /** Opened to publish, and what is there already is to be seen and kept. */
  const known = times ?? entry.scheduled
  const [start, setStart] = useState(() => toTime(known?.starts_at))
  const [chosenEnd, setEnd] = useState<Date | null>()
  const endOfLive = toTime(entry.ends_at)
  const end =
    chosenEnd !== undefined
      ? chosenEnd
      : known
        ? toTime(known.ends_at)
        : // What is live ends before this begins, and it is another matter.
          endOfLive && start && endOfLive <= start
          ? null
          : endOfLive
  const problem = isLater ? problemWithTimes(start, end) : undefined
  const at = useScheduledAt()
  const about = useTypeTexts()
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.schedule.${key}`, { ...about, ...values })
  const whenId = useId()

  // Of the publish before this one. It would lie on the buttons.
  useEffect(hideLiveMessage, [])

  // The keys of the blocks stay as they are while this is open.
  const stored = useMemo(
    () => live.data && contentBeside(withoutReplaces(live.data), content),
    [live.data, content]
  )
  const changes = stored
    ? withoutAddedParts(
        changesOf({ content: published, stored }, definition, blockTypes)
      )
    : []
  const codes = languages?.languages.map(({ code }) => code) ?? []
  // Told beside its switch. In the list, it would move the switches when it is used.
  const isBesideSwitch = (change: Change) =>
    change.kind === "language" && codes.includes(change.locale)
  const switched = new Set(
    changes.flatMap((change) =>
      change.kind === "language" && isBesideSwitch(change)
        ? [change.locale]
        : []
    )
  )

  const before = partsOf(content, Object.keys(touched))
  /** Without those that are as they were again. */
  const toChange = Object.fromEntries(
    Object.entries(touched).filter(
      ([path, isOn]) => !isSame(isOn, before[path])
    )
  )
  // It was opened to switch a language then.
  const isUnchanged =
    entry.status === "published" && Object.keys(toChange).length === 0

  return (
    <Drawer open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Drawer.Content
        className="sfs-side-drawer sfs-publish-summary"
        aria-describedby={undefined}
        // Not on a button: the key that opened it could go on and publish.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus()
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          document.getElementById(PUBLISH_BUTTON_ID)?.focus()
        }}
      >
        <Drawer.Header className="sfs-summary-title">
          <Drawer.Title asChild>
            <Heading level="h2">{title}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="sfs-drawer-body">
          <section aria-labelledby={whenId} className="flex flex-col gap-y-2">
            <h3 id={whenId} className="txt-compact-small-plus">
              {text("when")}
            </h3>
            <WhenChoice
              labelledBy={whenId}
              value={when}
              nowText={text("nowText")}
              laterText={text("laterText")}
              onChange={setWhen}
            />
            {isLater && (
              <div className="sfs-times">
                <TimeField
                  label={text("goesLive")}
                  value={start}
                  error={
                    problem === "startPassed"
                      ? text("problems.startPassed")
                      : undefined
                  }
                  onChange={setStart}
                />
                {canEnd && (
                  <TimeField
                    label={text("goesOffline")}
                    isOptional
                    value={end}
                    error={
                      problem === "endFirst"
                        ? text("problems.endFirst")
                        : undefined
                    }
                    onChange={setEnd}
                  />
                )}
                <ZoneHint date={start ?? end}>
                  {canEnd && text("leaveEmptyLong")}
                </ZoneHint>
              </div>
            )}
          </section>
          {isLive ? (
            <Changes live={live}>
              {stored && (
                <ChangeList
                  changes={changes.filter((change) => !isBesideSwitch(change))}
                  contents={{ content: published, stored }}
                  definition={definition}
                  blockTypes={blockTypes}
                  languageName={languageName}
                  hasSwitched={switched.size > 0}
                />
              )}
            </Changes>
          ) : (
            <GoesLive
              type={definition.type}
              // Without an address, the publish says that it is missing.
              slug={
                definition.is_addressed === false ? undefined : content.slug
              }
              fields={content.fields}
              wasPublished={wasPublished}
              goesLiveAt={isLater ? start : new Date()}
              isLater={isLater}
            />
          )}
          {languages && languages.languages.length > 0 && (
            <LanguageList
              languages={languages}
              status={status.map((its) => ({
                ...its,
                is_enabled: Boolean(
                  touched[translationPath("is_enabled", its.locale)] ??
                    its.is_enabled
                ),
              }))}
              switched={switched}
              isHomepage={isHomepage}
              onSwitch={(code, isOn) =>
                setTouched((touched) => ({
                  ...touched,
                  [translationPath("is_enabled", code)]: isOn,
                }))
              }
            />
          )}
          <Tip>
            {isLater ? (
              <GoesLiveLater
                start={problem === "noStart" ? null : start}
                ids={
                  visibility === undefined && !record
                    ? content.sales_channel_ids
                    : undefined
                }
              />
            ) : visibility !== undefined ? (
              visibility
            ) : record ? (
              <RecordVisibility record={record} />
            ) : (
              <Channels ids={content.sales_channel_ids} />
            )}
            {isLater
              ? ` ${text("laterChanges")}`
              : isLive &&
                ` ${t("storefrontStudio.editor.publish.summary.history")}`}
            {!isLater &&
              isToCome(entry.ends_at) &&
              isLive &&
              ` ${text("keepsEnd", { time: at.inLine(new Date(entry.ends_at)) })}`}
          </Tip>
          {!times && entry.scheduled && !entry.scheduled.refusal && (
            <Tip isWarning>
              {text(isLater ? "replacesLater" : "replaces", {
                time: at.withWeekday(new Date(entry.scheduled.starts_at)),
              })}
            </Tip>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            type="button"
            size="small"
            variant="secondary"
            onClick={onClose}
          >
            {t("storefrontStudio.dialog.cancel")}
          </Button>
          <ActionButton
            reason={
              isUnchanged
                ? t("storefrontStudio.editor.publish.reasons.unchanged")
                : problem && text(`problems.${problem}`)
            }
            onClick={() =>
              isLater && start
                ? onPublish(toChange, {
                    starts_at: start.toISOString(),
                    day: toDay(start),
                    ...(canEnd && { ends_at: end?.toISOString() ?? null }),
                  })
                : onPublish(toChange)
            }
          >
            {isLater
              ? text("action")
              : t("storefrontStudio.editor.publish.action")}
          </ActionButton>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

/** Of a time that is still to come. One that has passed has to be chosen again. */
const toTime = (time: string | null | undefined) =>
  isToCome(time) ? new Date(time) : null

const Section = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) => {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-y-2">
      <h3 id={id} className="txt-compact-small-plus">
        {title}
      </h3>
      {children}
    </section>
  )
}

/** In place of the list for an entry that nobody sees yet, or not any more. */
const GoesLive = ({
  type,
  slug,
  fields,
  wasPublished,
  ...when
}: {
  type: string
  /** Missing for a type without an address of its own. */
  slug: string | undefined
  fields: EditedContent["fields"]
  wasPublished: boolean
  /** `null` while no time is chosen. */
  goesLiveAt: Date | null
  isLater: boolean
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const addressOf = useAddressOf(type)
  const text = (key: string) =>
    t(`storefrontStudio.editor.publish.summary.${key}`, {
      address: slug === undefined ? undefined : addressOf(slug),
      ...about,
    })
  return (
    <Section title={text(slug ? "goesLive" : "changes")}>
      <ul className="sfs-summary-list shadow-elevation-card-rest rounded-lg">
        {slug ? (
          <Line
            icon={<LinkIcon />}
            name={addressOf(slug)}
            text={text("atAddress")}
          />
        ) : (
          <Line
            icon={<Plus />}
            name={text("goesLive")}
            text={slug === "" ? "" : text("goesLiveAt")}
          />
        )}
        {type === POST && (
          <PostLines fields={fields} wasPublished={wasPublished} {...when} />
        )}
      </ul>
    </Section>
  )
}

/** With which date a post is listed, and where. */
const PostLines = ({
  fields,
  wasPublished,
  goesLiveAt,
  isLater,
}: {
  fields: EditedContent["fields"]
  wasPublished: boolean
  goesLiveAt: Date | null
  isLater: boolean
}) => {
  const { t } = useTranslation()
  const dayText = useDayText()
  const listOf = useWordList()
  const all = usePostCategories()
  const names = useCategoryNames(all)
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.editor.publish.summary.${key}`, values)
  const date = typeof fields.date === "string" ? fields.date : ""
  const categories = Array.isArray(fields.categories)
    ? fields.categories
        .filter((id) => typeof id === "string")
        // The publish leaves them out.
        .filter((id) => !names.isGone(id))
    : []
  const drafts = categories.filter(
    (id) => all.data?.find((category) => category.id === id)?.isLive === false
  )
  return (
    <>
      <Line
        icon={<CalendarMini />}
        name={
          !date && wasPublished
            ? text("sameDate")
            : date || goesLiveAt
              ? dayText(date || toDay(goesLiveAt ?? new Date()))
              : text("dayOfStart")
        }
        text={text(
          date
            ? "date"
            : wasPublished
              ? "sameDateText"
              : isLater
                ? "scheduledDay"
                : "today"
        )}
      />
      <Line
        icon={<Tag />}
        name={
          categories.length > 0
            ? listOf(categories.map(names.textOf))
            : text("noCategories")
        }
        text={
          categories.length === 0
            ? text("noCategoriesText")
            : drafts.length === 0
              ? text("categories")
              : text("draftCategories", {
                  names: listOf(drafts.map(names.textOf)),
                })
        }
      />
    </>
  )
}

/** Shows what is different from the live version, once that is there. */
const Changes = ({
  live: { data, error, isFetching, refetch },
  children,
}: {
  live: ReturnType<typeof useLiveVersion>
  children: ReactNode
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const since = useSince()
  const text = (key: string) =>
    t(`storefrontStudio.editor.publish.summary.${key}`)

  return (
    <Section title={data ? since(publishedAt(data)) : text("changes")}>
      {data ? (
        children
      ) : error ? (
        <div className="flex flex-col items-start gap-y-2">
          <Text size="small" leading="compact" role="alert">
            {text("failed")} {errorText(error)}
          </Text>
          <ActionButton
            variant="secondary"
            reason={undefined}
            isBusy={isFetching}
            onClick={() => void refetch()}
          >
            {t("storefrontStudio.list.tryAgain")}
          </ActionButton>
        </div>
      ) : (
        <div role="status">
          <span className="sr-only">{text("loading")}</span>
          <Skeleton style={{ height: 59 }} />
        </div>
      )}
    </Section>
  )
}

const publishedAt = ({ published_at }: PublishedVersion) =>
  new Date(published_at)

const ChangeList = ({
  changes,
  contents,
  definition,
  blockTypes,
  languageName,
  hasSwitched,
}: {
  changes: Change[]
  contents: { content: EditedContent; stored: EditedContent }
  definition: DefinitionDescription
  blockTypes: DefinitionDescription[]
  languageName: (code: string) => string
  /** Whether a language is on or off in place of what it is now. */
  hasSwitched: boolean
}) => {
  const { t } = useTranslation()
  const lines = useSummaryLines(
    changes,
    contents,
    definition,
    blockTypes,
    languageName
  )
  return lines.length > 0 ? (
    <ul className="sfs-summary-list shadow-elevation-card-rest rounded-lg">
      {lines.map((line, index) => (
        <Line
          key={index}
          icon={<LineIcon {...line} />}
          name={line.name}
          text={line.text}
        />
      ))}
    </ul>
  ) : (
    <Text size="small" leading="compact" className="text-ui-fg-subtle">
      {t(
        `storefrontStudio.editor.publish.summary.${hasSwitched ? "onlyLanguages" : "nothing"}`
      )}
    </Text>
  )
}

/** Of what it is, such as a text or a kind of block. */
const LineIcon = ({ kind, block, field }: SummaryLine) => {
  if (kind === "search") {
    return <MagnifyingGlass />
  }
  if (block) {
    return <TypeIcon type={block} />
  }
  return field === "image" ? (
    <Photo />
  ) : field === "text" ? (
    <TextIcon />
  ) : (
    <PencilSquare />
  )
}

const Line = ({
  icon,
  name,
  text,
}: {
  icon: ReactNode
  name: string
  text: string
}) => {
  return (
    <li>
      <span aria-hidden className="flex shrink-0 text-ui-fg-muted">
        {icon}
      </span>
      <div className="sfs-change">
        <span className="txt-compact-small-plus">{name}</span>
        <span className="sfs-hint text-ui-fg-muted">{text}</span>
      </div>
    </li>
  )
}

const LanguageList = ({
  languages: { languages, original },
  status,
  switched,
  isHomepage,
  onSwitch,
}: {
  languages: Languages
  status: LanguageStatus[]
  /** The codes of those that are not on or off as in the live version. */
  switched: ReadonlySet<string>
  isHomepage: boolean
  onSwitch: (code: string, isOn: boolean) => void
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const id = useId()
  const stateText = useStateText(original?.name)
  const originalText = t("storefrontStudio.editor.translate.original", {
    context: "unnamed",
  })

  return (
    <Section title={t("storefrontStudio.editor.publish.summary.languages")}>
      <ul className="sfs-summary-languages shadow-elevation-card-rest rounded-lg">
        <li>
          <div className="sfs-summary-language">
            <div className="sfs-change">
              <span className="txt-compact-small-plus">
                {original?.name ?? originalText}
              </span>
              {original && (
                <span className="sfs-hint text-ui-fg-muted">
                  {originalText}
                </span>
              )}
            </div>
            <Badge size="2xsmall" className="sfs-translations-badge shrink-0">
              {t("storefrontStudio.editor.publish.summary.alwaysLive")}
            </Badge>
          </div>
        </li>
        {languages.map(({ code, name }) => {
          const its = status.find(({ locale }) => locale === code)
          return (
            <li key={code}>
              {/* All of the row can be clicked. */}
              <label className="sfs-summary-language">
                <span className="sfs-change">
                  <span
                    id={`${id}-${code}`}
                    className="txt-compact-small-plus"
                  >
                    {name}
                  </span>
                  <span
                    id={`${id}-${code}-state`}
                    className="sfs-hint text-ui-fg-muted"
                  >
                    {its && stateText(its, switched.has(code))}
                  </span>
                </span>
                <Switch
                  className="shrink-0"
                  // Without the state, which would be part of its name.
                  aria-labelledby={`${id}-${code}`}
                  aria-describedby={`${id}-${code}-state`}
                  checked={its?.is_enabled ?? true}
                  onCheckedChange={(isOn) => onSwitch(code, isOn)}
                />
              </label>
            </li>
          )
        })}
      </ul>
      <span className="sfs-hint text-ui-fg-muted">
        {isHomepage
          ? t("storefrontStudio.editor.publish.summary.homepage", {
              language: original?.name,
              context: original ? undefined : "unnamed",
            })
          : t("storefrontStudio.editor.publish.summary.languagesText", about)}
      </span>
    </Section>
  )
}

/** Says how far a language is, and that it is switched on or off with this publish. */
const useStateText = (originalName: string | undefined) => {
  const { t } = useTranslation()
  return (
    { is_enabled, total, missing, outdated }: LanguageStatus,
    isSwitched: boolean
  ): string => {
    const translated =
      total === 0
        ? t("storefrontStudio.editor.translate.nothing")
        : missing === 0
          ? t("storefrontStudio.editor.publish.summary.translated", {
              count: total,
            })
          : missing === total
            ? t("storefrontStudio.editor.publish.summary.notStarted", {
                language: originalName,
                context:
                  [!is_enabled && "off", originalName === undefined && "unnamed"]
                    .filter(Boolean)
                    .join("_") || undefined,
              })
          : t("storefrontStudio.editor.publish.summary.missing", {
              count: missing,
              language: originalName,
              // What is off shows none of its texts, whichever are missing.
              context: !is_enabled
                ? "off"
                : originalName === undefined
                  ? "unnamed"
                  : undefined,
            })
    const sentences = [
      translated,
      outdated > 0 &&
        t("storefrontStudio.pages.translations.outdated", { count: outdated }),
      isSwitched &&
        t(`storefrontStudio.editor.changes.${is_enabled ? "on" : "off"}`),
    ].filter((sentence) => sentence !== false)
    return sentences.length === 1
      ? sentences[0]
      : sentences.map((sentence) => `${sentence}.`).join(" ")
  }
}

/** Who will see it, which depends on the record in Medusa. */
const RecordVisibility = ({
  record: { kind, record },
}: {
  record: EditedRecord
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`${recordTexts(kind)}.editor.${key}`)
  if (record?.hidden) {
    return text("liveLater")
  }
  const channelIds = record?.channels
  if (!record && kind === "category") {
    // It can be hidden, and nobody knows.
    return text("onceSeen")
  }
  return Array.isArray(channelIds) ? (
    channelIds.length > 0 ? (
      <Channels ids={channelIds} />
    ) : (
      text("noChannels")
    )
  ) : (
    <InAllChannels sentence={`${recordTexts(kind)}.editor.itsChannels`} />
  )
}

/** Stands for the channels in their sentence, to set them apart in it. */
const PLACE = "\u0000"

/** A sentence that says so, and why. */
const InAllChannels = ({ sentence }: { sentence: string }) => {
  const { t } = useTranslation()
  const [before, after = ""] = t(sentence, { channels: PLACE }).split(PLACE)
  return (
    <>
      {before}
      {after !== "" && (
        <strong className="txt-compact-small-plus text-ui-fg-base">
          {t("storefrontStudio.editor.publish.summary.allChannels")}
        </strong>
      )}
      {after}
    </>
  )
}

/** When it goes live, and in which channels, if it has any of its own. */
const GoesLiveLater = ({
  start,
  ids,
}: {
  start: Date | null
  ids: string[] | null | undefined
}) => {
  const { t } = useTranslation()
  const at = useScheduledAt()
  const channels = useChannelNames(ids ?? null)
  if (ids?.length === 0) {
    return t("storefrontStudio.editor.publish.summary.noChannels")
  }
  return start ? (
    <Emphasized
      sentence={`storefrontStudio.schedule.${ids === undefined ? "goesLiveAt" : "goesLiveIn"}`}
      context={isToday(start) ? "today" : undefined}
      values={{
        channels,
        time: isToday(start) ? at.inLine(start) : at.withWeekday(start),
      }}
    />
  ) : (
    t("storefrontStudio.schedule.asItIs")
  )
}

/** A sentence in which the values stand out. */
const Emphasized = ({
  sentence,
  context,
  values,
}: {
  sentence: string
  context?: string
  values: Record<string, string>
}) => {
  const { t } = useTranslation()
  const names = Object.keys(values)
  const marked = Object.fromEntries(
    names.map((name, index) => [name, `${PLACE}${index}${PLACE}`])
  )
  return t(sentence, { ...marked, context })
    .split(PLACE)
    .map((part, index) =>
      index % 2 === 0 ? (
        part
      ) : (
        <strong
          key={index}
          className="txt-compact-small-plus text-ui-fg-base"
        >
          {values[names[Number(part)]]}
        </strong>
      )
    )
}

const Channels = ({ ids }: { ids: string[] | null }) => {
  const { t } = useTranslation()
  const names = useChannelNames(ids)
  return ids?.length === 0 ? (
    t("storefrontStudio.editor.publish.summary.noChannels")
  ) : (
    <Emphasized
      sentence="storefrontStudio.editor.publish.summary.channels"
      values={{ channels: names }}
    />
  )
}

/** "Web store and Wholesale". `null` is for all of them. */
const useChannelNames = (ids: string[] | null): string => {
  const { t } = useTranslation()
  const listOf = useWordList()
  const { data: channels } = useSalesChannels({ enabled: ids !== null })
  return ids === null
    ? t("storefrontStudio.editor.publish.summary.allChannels")
    : channels
      ? listOf(
          ids.map(
            (id) =>
              channels.find((channel) => channel.id === id)?.name ??
              t("storefrontStudio.channels.deleted")
          )
        )
      : t("storefrontStudio.channels.number", { count: ids.length })
}
