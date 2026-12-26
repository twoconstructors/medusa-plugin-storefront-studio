import { EllipseMiniSolid, Trash, TrianglesMini } from "@medusajs/icons"
import { clx, IconButton, Input, Popover, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { plainTextOf } from "../lib/plain-rich-text"
import { useCollections, useReferenceNames } from "../lib/products"
import { idsIn, isCollectionId } from "../lib/references"
import { useErrorText } from "../lib/use-error-text"
import { asShown } from "../lib/use-page-title"
import type { ControlProps } from "./form-field"
import { moveWithArrows, Option } from "./list-filters"
import { NamesFailure } from "./names-failure"

/** How long a pause in typing starts the search, in milliseconds. */
const SEARCH_DELAY = 300

/**
 * A collection of Medusa, found by its name. It looks as a choice from a list, but
 * a store can have more collections than such a list has room for.
 */
export const CollectionField = ({
  id,
  "aria-invalid": isInvalid,
  "aria-describedby": describedBy,
  label,
  error,
  value,
  onChange,
}: ControlProps & {
  label: string
  /** Why its value was refused. */
  error: ContentError | undefined
  /** The id of the collection, or `""`. There may be no such collection. */
  value: string
  onChange: (value: string) => void
}) => {
  const { t } = useTranslation()
  const names = useReferenceNames("collection", idsIn(value), error)
  const [isOpen, setOpen] = useState(false)
  const isGone = value !== "" && names.isGone(value)
  const name =
    value === ""
      ? t("storefrontStudio.editor.collection.choose")
      : isGone && !isCollectionId(value)
        ? // From when the field was one for a text.
          plainTextOf(value)
        : names.textOf(value)

  return (
    <>
      <div className="flex items-center gap-x-1">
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
            <CollectionList
              value={value}
              onChoose={(collection) => {
                setOpen(false)
                onChange(collection)
              }}
            />
          </Popover.Content>
        </Popover>
        {value !== "" && (
          <IconButton
            type="button"
            size="small"
            variant="transparent"
            className="sfs-collection-bin shrink-0 text-ui-fg-muted"
            aria-label={t("storefrontStudio.editor.image.removeLabel", {
              label,
            })}
            onClick={() => {
              onChange("")
              document.getElementById(id)?.focus()
            }}
          >
            <Trash />
          </IconButton>
        )}
      </div>
      {names.error && (
        <NamesFailure kind="collection" names={names} fieldId={id} />
      )}
    </>
  )
}

const CollectionList = ({
  value,
  onChoose,
}: {
  value: string
  onChoose: (collection: string) => void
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
    useCollections(search)
  const more = data ? data.count - data.collections.length : 0
  const note = (key: string, options = {}) =>
    t(`storefrontStudio.editor.collection.${key}`, options)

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
        {data?.collections.map(({ id, title }) => (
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
