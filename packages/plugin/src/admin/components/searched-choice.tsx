import { EllipseMiniSolid, TrianglesMini } from "@medusajs/icons"
import { clx, Input, Popover, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import type { TargetKind } from "../../definitions/links"
import { choiceTexts, useChoices } from "../lib/choices"
import { useErrorText } from "../lib/use-error-text"
import { asShown } from "../lib/use-page-title"
import type { ControlProps } from "./form-field"
import { moveWithArrows, Option } from "./list-filters"

/** How long a pause in typing starts the search, in milliseconds. */
const SEARCH_DELAY = 300

/**
 * One page, or one product, collection or category of Medusa, found by its name. It
 * looks as a choice from a list, but a store can have more than such a list has
 * room for.
 */
export const SearchedChoice = ({
  id,
  "aria-invalid": isInvalid,
  "aria-describedby": describedBy,
  label,
  kind,
  value,
  name,
  isGone,
  onChange,
}: ControlProps & {
  label: string
  kind: TargetKind
  /** The id of what is chosen, or `""`. */
  value: string
  /** What to call it, or what to say when nothing is chosen. */
  name: string
  isGone: boolean
  onChange: (value: string) => void
}) => {
  const [isOpen, setOpen] = useState(false)
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          id={id}
          type="button"
          data-control
          aria-label={`${label}: ${name}`}
          aria-invalid={isInvalid}
          aria-describedby={describedBy}
          className={clx(
            "sfs-input sfs-collection txt-compact-small flex h-8 w-full select-none items-center justify-between rounded-md bg-ui-bg-field px-2 py-1.5 shadow-buttons-neutral transition-fg outline-hidden hover:bg-ui-bg-field-hover focus-visible:shadow-borders-interactive-with-active aria-[invalid=true]:shadow-borders-error",
            value === "" ? "text-ui-fg-muted" : "text-ui-fg-base"
          )}
        >
          <span className={clx("sfs-cut", isGone && "sfs-error")}>
            {name}
          </span>
          <TrianglesMini
            aria-hidden
            className="shrink-0 text-ui-fg-muted"
          />
        </button>
      </Popover.Trigger>
      <Popover.Content
        aria-label={label}
        className="sfs-collections"
        collisionPadding={8}
      >
        <Choices
          kind={kind}
          value={value}
          onChoose={(id) => {
            setOpen(false)
            onChange(id)
          }}
        />
      </Popover.Content>
    </Popover>
  )
}

const Choices = ({
  kind,
  value,
  onChoose,
}: {
  kind: TargetKind
  value: string
  onChoose: (id: string) => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [text, setText] = useState("")
  const [search, setSearch] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text), SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [text])
  const { data, error, isFetching, isPlaceholderData, refetch } =
    useChoices(kind, search)
  const more = data ? data.count - data.choices.length : 0
  const note = (key: string, options = {}) =>
    t(`${choiceTexts(kind)}.${key}`, options)

  return (
    <div onKeyDown={moveWithArrows}>
      <Input
        type="search"
        className="sfs-input"
        autoComplete="off"
        aria-label={note("search")}
        placeholder={note("search")}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="sfs-collection-list" aria-busy={isFetching}>
        {data?.choices.map(({ id, title }) => (
          <Option
            key={id}
            isOn={id === value}
            icon={<EllipseMiniSolid />}
            onClick={() => onChoose(id)}
          >
            {asShown(title)}
          </Option>
        ))}
        {error && !data && (
          <Option isOn={false} icon={null} onClick={() => void refetch()}>
            {t("storefrontStudio.list.tryAgain")}
          </Option>
        )}
      </div>
      <Text
        size="small"
        leading="compact"
        role="status"
        className="sfs-collection-note text-ui-fg-muted"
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
    </div>
  )
}
