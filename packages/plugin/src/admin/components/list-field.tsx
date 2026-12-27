import { EllipsisVertical, Plus, Trash } from "@medusajs/icons"
import { Badge, IconButton } from "@medusajs/ui"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import type {
  ContentError,
  DefinitionDescription,
  FieldDescription,
} from "../../definitions"
import { MAX_ITEMS } from "../../definitions/items"
import {
  hasContent,
  itemsOf,
  moved,
  newItem,
  withItems,
  type EditedBlock,
  type EditedItem,
} from "../lib/blocks"
import { itemDefinition, useDefinitionTexts } from "../lib/definitions"
import {
  blockFieldPath,
  itemFieldPath,
  itemPath,
  localeOf,
  withTranslatedTexts,
} from "../lib/draft-parts"
import type { DraftStore } from "../lib/draft-store"
import { isUnshowable } from "../lib/misfits"
import { countItem, isShownIn } from "../lib/places"
import { useItemName } from "../lib/use-block-name"
import { inSentence, useContentErrorText } from "../lib/use-content-error-text"
import { useNextFocus } from "../lib/use-next-focus"
import { ActionButton } from "./action-button"
import { AskPrompt } from "./ask-prompt"
import { DefinitionFields } from "./definition-fields"
import { CONTROL, ErrorHint } from "./form-field"
import { Leftovers, MisfitValue } from "./kept-value"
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
 * The items of a list in a block, each closed to one line or open to its fields.
 * They are the same in every language, so a language has only their texts.
 */
export const ListField = ({
  blockType,
  field,
  block,
  refused,
  problems,
  translating,
  openKeys,
  onOpenChange,
  store,
}: {
  blockType: DefinitionDescription
  /** The list. */
  field: FieldDescription
  block: EditedBlock
  /** By path, why the server refused a value. */
  refused: Record<string, ContentError>
  /** By path, why a value could not be published. */
  problems: Record<string, ContentError>
  /** Missing for the original. */
  translating: Translating | undefined
  openKeys: ReadonlySet<string>
  onOpenChange: (key: string, isOpen: boolean) => void
  store: Pick<DraftStore<never>, "change" | "changeBlocks" | "willBeForGood">
}) => {
  const { t } = useTranslation()
  const { labelOf, fieldLabelOf } = useDefinitionTexts("block_types")
  const nameOf = useItemName()
  const errorText = useContentErrorText([])
  const id = useId()
  const addId = `${id}-add`
  const setNextFocus = useNextFocus()
  const focusNext = (id: string) =>
    setNextFocus(() => document.getElementById(id))
  const [removingKey, setRemovingKey] = useState<string>()
  /** For a screen reader, which does not see an item move. */
  const [announcement, setAnnouncement] = useState("")

  const definition = itemDefinition(blockType, field)
  const itemLabel = labelOf(definition)
  /** For a text around it, and the label for a language that keeps it as it is. */
  const named = { item: inSentence(itemLabel), label: itemLabel }
  const items = itemsOf(block, field.name)
  const path = blockFieldPath(block.key, field.name)
  const locale = translating?.language.code
  // What is wrong with the list itself is in the original.
  const error = translating ? undefined : (refused[path] ?? problems[path])
  /** With the texts by which its items are known. */
  const shownBlock =
    locale === undefined ? block : withTranslatedTexts(block, locale)
  const shownItems = itemsOf(shownBlock, field.name)

  type ChangeItems = (items: EditedItem[]) => EditedItem[]
  const withChanged = (change: ChangeItems) => (blocks: EditedBlock[]) =>
    blocks.map((other) =>
      other.key === block.key
        ? withItems(other, field.name, change(itemsOf(other, field.name)))
        : other
    )
  /** The change is about the item with the key, or without one about the list. */
  const changeItems = (change: ChangeItems, key?: string) =>
    store.changeBlocks(
      withChanged(change),
      key === undefined ? path : itemPath(path, key)
    )
  const without = (key: string) => (items: EditedItem[]) =>
    items.filter((item) => item.key !== key)
  /** Whether removing the item cannot be undone. */
  const isForGood = ({ key }: EditedItem) =>
    store.willBeForGood(withChanged(without(key)))

  const add = () => {
    const item = newItem(definition)
    changeItems((items) => [...items, item], item.key)
    onOpenChange(item.key, true)
    setNextFocus(
      () =>
        document
          .getElementById(fieldsId(item.key))
          ?.querySelector<HTMLElement>(CONTROL) ??
        document.getElementById(toggleId(item.key))
    )
  }

  const withKey = (key: string) => items.find((item) => item.key === key)
  const move = (item: EditedItem, by: number, focusId: string) => {
    const result = moved(items, item.key, by)
    if (result === items) {
      return
    }
    changeItems((items) => moved(items, item.key, by), item.key)
    setAnnouncement(
      t("storefrontStudio.editor.items.moved", {
        name: nameOf(definition, item, block).name,
        position: result.indexOf(item) + 1,
        count: result.length,
      })
    )
    focusNext(focusId)
  }

  const remove = ({ key }: EditedItem) => {
    const index = items.findIndex((item) => item.key === key)
    const neighbour = items[index + 1] ?? items[index - 1]
    changeItems(without(key), key)
    setRemovingKey(undefined)
    focusNext(neighbour ? toggleId(neighbour.key) : addId)
  }
  const removing = items.find(({ key }) => key === removingKey)
  /** From when the field was of another kind. */
  const isBroken = isUnshowable(field, block.fields[field.name])
  const isTranslated = definition.fields.some(({ translatable }) => translatable)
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
        {fieldLabelOf(blockType.type, field)}
        {!field.required && !translating && (
          <span className="font-normal text-ui-fg-muted">
            {" "}
            {t("storefrontStudio.editor.optional")}
          </span>
        )}
      </span>
      {isBroken && !translating && (
        <MisfitValue
          label={fieldLabelOf(blockType.type, field)}
          value={block.fields[field.name]}
          path={path}
          onTakeOut={() => changeItems(() => [])}
        />
      )}
      {items.length > 0 && (
        <Sortable
          keys={items.map(({ key }) => key)}
          isOff={translating !== undefined}
          nameOf={(key) => {
            const item = withKey(key)
            return item ? nameOf(definition, item, block).name : ""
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
              const { name, text, numbered } = nameOf(
                definition,
                shownItems[index],
                shownBlock
              )
              return (
                <Item
                  key={item.key}
                  item={item}
                  definition={definition}
                  name={name}
                  title={text}
                  numbered={numbered}
                  path={path}
                  refused={refused}
                  problems={problems}
                  translating={translating}
                  status={
                    locale === undefined
                      ? undefined
                      : countItem(block, field.name, item, blockType, locale)
                  }
                  isCounted={locale === undefined || isShownIn(block, locale)}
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
                  onRemove={() =>
                    hasContent(item, definition) || isForGood(item)
                      ? setRemovingKey(item.key)
                      : remove(item)
                  }
                />
              )
            })}
          </ol>
        </Sortable>
      )}
      {error && (
        <ErrorHint id={`${id}-error`}>
          {errorText(error, { label: itemLabel, kind: field.kind })}
        </ErrorHint>
      )}
      {!translating && (
        <div className="flex">
          <ActionButton
            id={addId}
            variant="secondary"
            className="sfs-add-item"
            reason={
              items.length >= MAX_ITEMS
                ? t("storefrontStudio.editor.items.full", { count: MAX_ITEMS })
                : undefined
            }
            onClick={add}
          >
            <Plus />
            {t("storefrontStudio.editor.items.add", named)}
          </ActionButton>
        </div>
      )}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {removing && (
        <AskPrompt
          title={t("storefrontStudio.editor.items.remove.title", named)}
          text={t("storefrontStudio.editor.items.remove.text", {
            name: nameOf(definition, removing, block).name,
            context: isForGood(removing) ? "forGood" : undefined,
          })}
          cancel={t("storefrontStudio.dialog.cancel")}
          action={t("storefrontStudio.editor.blocks.actions.remove")}
          onCancel={() => setRemovingKey(undefined)}
          onConfirm={() => remove(removing)}
        />
      )}
    </div>
  )
}

const Item = ({
  item,
  definition,
  name,
  title,
  numbered,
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
  item: EditedItem
  definition: DefinitionDescription
  /** For what has no other text, such as "Question: Why?". */
  name: string
  /** Its own text, or `""`. */
  title: string
  /** What it is called without one, such as "Question 2". */
  numbered: string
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

  return (
    <li
      {...row}
      className="sfs-item bg-ui-bg-base shadow-borders-base rounded-md"
    >
      <div
        className="sfs-item-bar"
        onKeyDownCapture={
          translating || isSorting ? undefined : moveWithKeys(onMove)
        }
      >
        {!translating && (
          <DragHandle id={handleId(key)} name={name} button={button} />
        )}
        {!translating && (
          <PlaceMenu
            id={menuId(key)}
            name={name}
            icon={<EllipsisVertical />}
            whyNotUp={
              isFirst ? t("storefrontStudio.editor.items.isFirst") : undefined
            }
            whyNotDown={
              isLast ? t("storefrontStudio.editor.items.isLast") : undefined
            }
            side="bottom"
            onAction={(action) =>
              onMove(action === "up" ? -1 : 1, menuId(key))
            }
          />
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
            {title || numbered}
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
        {!translating && (
          <IconButton
            type="button"
            id={binId(key)}
            size="small"
            variant="transparent"
            className="text-ui-fg-muted"
            aria-label={t("storefrontStudio.editor.items.removeLabel", { name })}
            aria-keyshortcuts={MOVE_KEYS}
            onClick={onRemove}
          >
            <Trash />
          </IconButton>
        )}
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
              group="block_types"
              definition={definition}
              pathOf={pathOf}
              translating={translating}
              rows={ROWS}
              isCounted={isCounted}
            />
          ) : (
            <>
              <DefinitionFields
                group="block_types"
                definition={definition}
                values={fields}
                pathOf={pathOf}
                errors={{ ...problems, ...refused }}
                rows={ROWS}
                onChange={onChange}
              />
              <Leftovers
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
