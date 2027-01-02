import { CheckMini } from "@medusajs/icons"
import { clx, Input, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { TargetKind } from "../../definitions/links"
import { choiceTexts, useChoices, useSearchText } from "../lib/api/choices"
import { toLink, useLinkTargets, type LinkTargets } from "../lib/api/link-targets"
import { useTextsOf } from "../lib/texts/type-texts"
import { useErrorText } from "../lib/texts/use-error-text"
import { usePageTitle } from "../lib/texts/use-page-title"
import { EntryPicture } from "./entry-picture"
import type { ControlProps } from "./form-field"
import { moveWithArrows } from "./list-filters"
import { ActionButton } from "./action-button"
import { StatusMark } from "./status-mark"

/** Of these, people know the picture sooner than the name. */
const WITH_PICTURE: TargetKind[] = ["post", "product"]

/**
 * What a link can lead to of one kind, found by its name: each with its address, or why
 * visitors do not get there. What is chosen is always among them.
 */
export const TargetList = ({
  label,
  kind,
  value,
  names,
  onChange,
  ...control
}: ControlProps & {
  label: string
  kind: TargetKind
  /** The id of what is chosen, or `""`. */
  value: string
  /** With what is chosen. */
  names: LinkTargets
  onChange: (value: string) => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const pageTitle = usePageTitle()
  const about = useTextsOf()(kind)
  const { text, search, setText } = useSearchText()
  const { data, error, isFetching, isPlaceholderData, refetch } = useChoices(
    kind,
    search
  )
  const choices = data?.choices ?? []
  const described = useLinkTargets(choices.map(({ id }) => toLink(kind, id)))
  const note = (key: string, options = {}) =>
    t(`${choiceTexts(kind)}.${key}`, { ...about, ...options })

  const chosen = toLink(kind, value)
  const isMissing =
    value !== "" &&
    search.trim() === "" &&
    (data || error) &&
    !choices.some(({ id }) => id === value)
  const hasPicture = WITH_PICTURE.includes(kind)
  const more = data
    ? data.count -
      choices.length -
      (isMissing && !isGone(names, chosen) ? 1 : 0)
    : 0

  return (
    <div className="sfs-targets" onKeyDown={moveWithArrows}>
      <Input
        {...control}
        type="search"
        className="sfs-input"
        autoComplete="off"
        placeholder={note("search")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          // It searches by itself, and does not save the form around it.
          if (event.key === "Enter") {
            event.preventDefault()
          }
        }}
      />
      {(isMissing || choices.length > 0) && (
        <ul
          aria-label={label}
          aria-busy={isFetching}
          className="sfs-target-list shadow-elevation-card-rest rounded-lg"
        >
          {isMissing && (
            <Target
              link={chosen}
              title={names.textOf(chosen)}
              names={names}
              isChosen
              // Its picture came with the list, if it was ever in it.
              picture={undefined}
              hasPicture={hasPicture}
              onClick={() => undefined}
            />
          )}
          {choices.map(({ id, title, image }) => (
            <Target
              key={id}
              link={toLink(kind, id)}
              title={pageTitle(title)}
              names={id === value ? names : described}
              isChosen={id === value}
              picture={image}
              hasPicture={hasPicture}
              onClick={() => onChange(id)}
            />
          ))}
        </ul>
      )}
      <Text
        size="small"
        leading="compact"
        role="status"
        className="sfs-hint text-ui-fg-muted"
      >
        {error && !data
          ? `${note("failed")} ${errorText(error)}`
          : !data
            ? note("loading")
            : more > 0
              ? note("more", { count: more })
              : data.count === 0 &&
                !isPlaceholderData &&
                note(search.trim() === "" ? "noneInStore" : "noResults")}
      </Text>
      {error && !data && (
        <div className="flex">
          <ActionButton
            variant="secondary"
            reason={undefined}
            isBusy={isFetching}
            onClick={() => void refetch()}
          >
            {t("storefrontStudio.list.tryAgain")}
          </ActionButton>
        </div>
      )}
    </div>
  )
}

const isGone = (names: LinkTargets, link: string) =>
  names.find(link)?.status === "unknown"

const Target = ({
  link,
  title,
  names,
  isChosen,
  picture,
  hasPicture,
  onClick,
}: {
  link: string
  title: string
  names: LinkTargets
  isChosen: boolean
  picture: string | null | undefined
  hasPicture: boolean
  onClick: () => void
}) => {
  const { t } = useTranslation()
  const target = names.find(link)
  const isDraft = target?.status === "not_live"
  return (
    <li>
      <button
        type="button"
        aria-pressed={isChosen}
        className="sfs-target txt-compact-small outline-hidden transition-colors"
        onClick={onClick}
      >
        {hasPicture && <EntryPicture url={picture} />}
        <span className="sfs-entry-text">
          <span
            className={clx(
              "sfs-target-name txt-compact-small-plus",
              isGone(names, link) ? "sfs-error" : "text-ui-fg-base"
            )}
          >
            {title}
          </span>
          <span className="sfs-hint text-ui-fg-subtle">
            {isDraft
              ? t("storefrontStudio.editor.linkTarget.notLive")
              : (names.problemOf(link) ?? target?.url ?? "\u00a0")}
          </span>
        </span>
        {isDraft && <StatusMark mark="draft" />}
        <span className="sfs-target-mark text-ui-fg-interactive">
          {isChosen && <CheckMini aria-hidden />}
        </span>
      </button>
    </li>
  )
}
