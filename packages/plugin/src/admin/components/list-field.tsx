import {
  ChevronDown,
  ChevronRight,
  EllipsisHorizontal,
  Trash,
} from "@medusajs/icons"
import { Badge, clx, IconButton } from "@medusajs/ui"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import type {
  ContentError,
  DefinitionDescription,
  FieldDescription,
} from "../../definitions"
import { itemsOf, moved, type EditedItem, type ListOwner } from "../lib/draft/blocks"
import {
  itemDefinition,
  useDefinitionTexts,
  type DefinitionGroup,
} from "../lib/texts/definitions"
import {
  itemFieldPath,
  localeOf,
  withTranslatedItems,
} from "../lib/draft/draft-parts"
import type { DraftStore } from "../lib/draft/draft-store"
import { isUnshowable } from "../lib/draft/misfits"
import { countItem, isShownIn } from "../lib/draft/places"
import { useItemName } from "../lib/texts/use-block-name"
import { inSentence, useContentErrorText } from "../lib/texts/use-content-error-text"
import { asShown } from "../lib/texts/use-page-title"
import { DefinitionFields } from "./definition-fields"
import { CONTROL, ErrorHint } from "./form-field"
import { Leftovers, MisfitValue } from "./kept-value"
import { AddItemButton, useListItems } from "./list-items"
import { moveWithKeys, MOVE_KEYS, PlaceMenu } from "./place-menu"
import { DragHandle, Sortable, useSortableRow } from "./sortable"
import {
  LeftToDo,
  TranslationFields,
  type Translating,
} from "./translation-fields"

const toggleId = (key: string) => `sfs-item-${key}`
const handleId = (key: string) => `sfs-item-handle-${key}`
const menuId = (key: string) => `sfs-item-menu-${key}`
const binId = (key: string) => `sfs-item-bin-${key}`
const fieldsId = (key: string) => `sfs-item-fields-${key}`

/** What opens an item. */
export const itemButton = (key: string): HTMLElement | null =>
  document.getElementById(toggleId(key))

/** How high a longer text of an item is when it is empty. */
const ROWS = 3

/**
 * The items of a list, in a block or of the entry itself, each closed to one line or
 * open to its fields.
 * They are the same in every language, so a language has only their texts.
 */
export const ListField = ({
  group,
  ownerType,
  field,
  owner,
  path,
  refused,
  problems,
  translating,
  openKeys,
  onOpenChange,
  store,
}: {
  /** Of what the list is in. */
  group: DefinitionGroup
  ownerType: DefinitionDescription
  /** The list. */
  field: FieldDescription
  /** The block with its languages, or the entry itself, which is in all of them. */
  owner: ListOwner & { locales?: string[] | null }
  /** Of the list, as `DraftStore` has it. */
  path: string
  /** By path, why the server refused a value. */
  refused: Record<string, ContentError>
  /** By path, why a value could not be published. */
  problems: Record<string, ContentError>
  /** Missing for the original. */
  translating: Translating | undefined
  openKeys: ReadonlySet<string>
  onOpenChange: (key: string, isOpen: boolean) => void
  store: Pick<
    DraftStore<never>,
    "change" | "changeItems" | "willItemsBeForGood"
  >
}) => {
  const { t } = useTranslation()
  const { labelOf, fieldLabelOf } = useDefinitionTexts(group)
  const nameOf = useItemName(group)
  const errorText = useContentErrorText([])
  const id = useId()
  const addId = `${id}-add`
  /** For a screen reader, which does not see an item move. */
  const [announcement, setAnnouncement] = useState("")

  const definition = itemDefinition(ownerType, field)
  const itemLabel = labelOf(definition)
  const items = itemsOf(owner, field.name)
  const locale = translating?.language.code
  // What is wrong with the list itself is in the original.
  const error = translating ? undefined : (refused[path] ?? problems[path])
  /** With the texts by which its items are known. */
  const shownOwner =
    locale === undefined ? owner : withTranslatedItems(owner, locale)
  const shownItems = itemsOf(shownOwner, field.name)

  const { change, add, remove, question, setNextFocus } = useListItems({
    group,
    definition,
    items,
    path,
    nameOf: (item) => nameOf(definition, item, owner).name,
    store,
    addId,
    findNew: (key) =>
      document
        .getElementById(fieldsId(key))
        ?.querySelector<HTMLElement>(CONTROL) ?? itemButton(key),
    findRow: itemButton,
  })

  const withKey = (key: string) => items.find((item) => item.key === key)
  const move = (item: EditedItem, by: number, focusId: string) => {
    const result = moved(items, item.key, by)
    if (result === items) {
      return
    }
    change((items) => moved(items, item.key, by), item.key)
    setAnnouncement(
      t("storefrontStudio.editor.items.moved", {
        name: nameOf(definition, item, owner).name,
        position: result.indexOf(item) + 1,
        count: result.length,
      })
    )
    setNextFocus(() => document.getElementById(focusId))
  }
  /** From when the field was of another kind. */
  const isBroken = isUnshowable(field, owner.fields[field.name])
  const isTranslated = definition.fields.some(
    ({ translatable }) => translatable
  )
  if (translating && (items.length === 0 || !isTranslated)) {
    return null
  }

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={error && `${id}-error`}
      className="sfs-list"
      // A language has no such place, and "Next missing" goes on from the last one.
      data-path={translating ? undefined : path}
    >
      <span id={`${id}-label`} className="txt-compact-small-plus">
        {fieldLabelOf(ownerType.type, field)}
        {!field.required && !translating && (
          <span className="font-normal text-ui-fg-muted">
            {" "}
            {t("storefrontStudio.editor.optional")}
          </span>
        )}
      </span>
      {isBroken && !translating && (
        <MisfitValue
          label={fieldLabelOf(ownerType.type, field)}
          value={owner.fields[field.name]}
          path={path}
          onTakeOut={() => change(() => [])}
        />
      )}
      <div
        className={clx(
          items.length > 0 &&
            "sfs-item-card shadow-elevation-card-rest rounded-lg"
        )}
      >
        {items.length > 0 && (
          <Sortable
            keys={items.map(({ key }) => key)}
            isOff={translating !== undefined}
            nameOf={(key) => {
              const item = withKey(key)
              return item ? nameOf(definition, item, owner).name : ""
            }}
            onAnnounce={setAnnouncement}
            onMove={(key, by, focusId) => {
              const item = withKey(key)
              if (item) {
                move(item, by, focusId)
              }
            }}
          >
            <ol className="sfs-list-items">
              {items.map((item, index) => {
                // While it is dragged, what is shown is still on its way.
                const shownItem = shownItems[index] ?? item
                const { name, text, numbered } = nameOf(
                  definition,
                  shownItem,
                  shownOwner
                )
                return (
                  <Item
                    key={item.key}
                    group={group}
                    item={item}
                    definition={definition}
                    name={name}
                    title={text}
                    numbered={numbered}
                    value={valueOf(definition, shownItem, text)}
                    path={path}
                    refused={refused}
                    problems={problems}
                    translating={translating}
                    status={
                      locale === undefined
                        ? undefined
                        : countItem(owner, field.name, item, ownerType, locale)
                    }
                    isCounted={
                      locale === undefined ||
                      isShownIn({ locales: owner.locales ?? null }, locale)
                    }
                    isOpen={openKeys.has(item.key)}
                    isFirst={index === 0}
                    isLast={index === items.length - 1}
                    onToggle={() =>
                      onOpenChange(item.key, !openKeys.has(item.key))
                    }
                    onChange={(field, value, isTyped) =>
                      store.change(
                        { [itemFieldPath(path, item.key, field)]: value },
                        isTyped
                      )
                    }
                    onTakeOut={(parts) => store.change(parts)}
                    onMove={(by, focusId) => move(item, by, focusId)}
                    onRemove={() => remove(item)}
                  />
                )
              })}
            </ol>
          </Sortable>
        )}
        {!translating && (
          <AddItemButton
            id={addId}
            count={items.length}
            isRow={items.length > 0}
            onClick={() => onOpenChange(add(), true)}
          >
            {t("storefrontStudio.editor.items.add", {
              item: inSentence(itemLabel),
              // For a language that keeps it as it is.
              label: itemLabel,
            })}
          </AddItemButton>
        )}
      </div>
      {error && (
        <ErrorHint id={`${id}-error`}>
          {errorText(error, { label: itemLabel, kind: field.kind })}
        </ErrorHint>
      )}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {question}
    </div>
  )
}

/** What stands beside the text of an item: the next short one, such as the hours of a day. */
const valueOf = (
  { fields }: DefinitionDescription,
  item: EditedItem,
  title: string
): string => {
  const texts = fields
    .filter(({ kind }) => kind === "text")
    .map(({ name }) => item.fields[name])
    .filter((text) => typeof text === "string")
  const value = asShown(texts[1] ?? "")
  return value === title ? "" : value
}

const Item = ({
  group,
  item,
  definition,
  name,
  title,
  numbered,
  value,
  path,
  refused,
  problems,
  translating,
  status,
  isCounted,
  isOpen,
  isFirst,
  isLast,
  onToggle,
  onChange,
  onTakeOut,
  onMove,
  onRemove,
}: {
  /** Of what the list is in. */
  group: DefinitionGroup
  item: EditedItem
  definition: DefinitionDescription
  /** For what has no other text, such as "Question: Why?". */
  name: string
  /** Its own text, or `""`. */
  title: string
  /** What it is called without one, such as "Question 2". */
  numbered: string
  /** The short text beside its own, or `""`. */
  value: string
  /** Of the list. */
  path: string
  refused: Record<string, ContentError>
  problems: Record<string, ContentError>
  /** Missing for the original. */
  translating: Translating | undefined
  /** How far its texts are translated. */
  status: ReturnType<typeof countItem> | undefined
  /** Not in a block that the language does not show, which needs none. */
  isCounted: boolean
  isOpen: boolean
  isFirst: boolean
  isLast: boolean
  onToggle: () => void
  onChange: Parameters<typeof DefinitionFields>[0]["onChange"]
  onTakeOut: Parameters<typeof Leftovers>[0]["onChange"]
  onMove: (by: number, focusId: string) => void
  onRemove: () => void
}) => {
  const { t } = useTranslation()
  const { key, fields } = item
  const { row, button, isSorting } = useSortableRow(key)
  const pathOf = (field: string) => itemFieldPath(path, key, field)
  const locale = translating?.language.code
  /** Also those of a single product in one of its fields. */
  const countOf = (errors: Record<string, ContentError>) =>
    Object.keys(errors).filter(
      (error) =>
        error.startsWith(`${path}.${key}.`) && localeOf(error) === locale
    ).length
  const problemCount = countOf(problems)
  // An open item has the error at its field.
  const hiddenErrors = isOpen
    ? ""
    : [
        countOf(refused) > 0 && t("storefrontStudio.editor.blocks.invalid"),
        problemCount > 0 &&
          t("storefrontStudio.editor.blocks.toFix", { count: problemCount }),
      ]
        .filter(Boolean)
        .join(", ")
  const errorId = `${toggleId(key)}-error`
  const hasValue = !isOpen && value !== ""

  return (
    <li {...row} className="sfs-item" data-open={isOpen || undefined}>
      <div
        className="sfs-item-bar"
        onKeyDownCapture={
          translating || isSorting ? undefined : moveWithKeys(onMove)
        }
      >
        {!translating && (
          <DragHandle id={handleId(key)} name={name} button={button} />
        )}
        <h4 className="sfs-item-title">
          <button
            type="button"
            id={toggleId(key)}
            className={`txt-compact-small-plus rounded-md text-left outline-hidden focus-visible:shadow-borders-focus${title === "" ? " text-ui-fg-muted" : ""}`}
            aria-expanded={isOpen}
            aria-controls={isOpen ? fieldsId(key) : undefined}
            aria-describedby={hiddenErrors ? errorId : undefined}
            aria-keyshortcuts={translating ? undefined : MOVE_KEYS}
            onClick={onToggle}
          >
            <span className="sfs-item-name">{title || numbered}</span>
            {hasValue && (
              <span className="sfs-item-value sfs-cut font-normal text-ui-fg-muted">
                {value}
              </span>
            )}
          </button>
        </h4>
        {hiddenErrors && (
          <Badge
            id={errorId}
            size="2xsmall"
            color="red"
            className="sfs-block-problem shrink-0"
          >
            {hiddenErrors}
          </Badge>
        )}
        {translating && status && !isOpen && (
          <LeftToDo translating={translating} ownerKey={key} status={status} />
        )}
        {!translating && isOpen && (
          <PlaceMenu
            id={menuId(key)}
            name={name}
            icon={<EllipsisHorizontal />}
            whyNotUp={
              isFirst ? t("storefrontStudio.editor.items.isFirst") : undefined
            }
            whyNotDown={
              isLast ? t("storefrontStudio.editor.items.isLast") : undefined
            }
            side="bottom"
            onAction={(action) => onMove(action === "up" ? -1 : 1, menuId(key))}
          />
        )}
        {!translating && isOpen && (
          <IconButton
            type="button"
            id={binId(key)}
            size="small"
            variant="transparent"
            className="text-ui-fg-muted"
            aria-label={t("storefrontStudio.editor.items.removeLabel", {
              name,
            })}
            aria-keyshortcuts={MOVE_KEYS}
            onClick={onRemove}
          >
            <Trash />
          </IconButton>
        )}
        {/* The title says it, and does it for a keyboard. */}
        <span
          aria-hidden
          className="sfs-item-chevron text-ui-fg-muted"
          onClick={onToggle}
        >
          {isOpen ? <ChevronDown /> : <ChevronRight />}
        </span>
      </div>
      {isOpen && (
        <div
          id={fieldsId(key)}
          role="group"
          aria-label={name}
          className="sfs-item-fields"
        >
          {translating ? (
            <TranslationFields
              group={group}
              definition={definition}
              pathOf={pathOf}
              translating={translating}
              rows={ROWS}
              isCounted={isCounted}
            />
          ) : (
            <>
              <DefinitionFields
                group={group}
                definition={definition}
                values={fields}
                pathOf={pathOf}
                errors={{ ...problems, ...refused }}
                rows={ROWS}
                onChange={onChange}
              />
              <Leftovers
                group={group}
                owner={item}
                definition={definition}
                pathOf={pathOf}
                errors={problems}
                onChange={onTakeOut}
              />
            </>
          )}
        </div>
      )}
    </li>
  )
}
