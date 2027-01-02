import { Plus } from "@medusajs/icons"
import { clx } from "@medusajs/ui"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { MAX_ITEMS } from "../../definitions/items"
import { hasContent, newItem, type EditedItem } from "../lib/draft/blocks"
import { useDefinitionTexts, type DefinitionGroup } from "../lib/texts/definitions"
import { itemPath } from "../lib/draft/draft-parts"
import type { DraftStore, UpdateItems } from "../lib/draft/draft-store"
import { inSentence } from "../lib/texts/use-content-error-text"
import { useNextFocus } from "../lib/hooks/use-next-focus"
import { ActionButton } from "./action-button"
import { AskPrompt } from "./ask-prompt"

/**
 * Adding and removing the items of a list, wherever the list is and whatever its rows
 * look like: what is stored, the question before anything is lost with an item, and
 * where the focus goes.
 */
export function useListItems({
  group,
  definition,
  items,
  path,
  nameOf,
  store,
  addId,
  findNew,
  findRow,
}: {
  /** Of what the list is in. */
  group: DefinitionGroup
  /** Of an item, as `itemDefinition` gives it. */
  definition: DefinitionDescription
  items: EditedItem[]
  /** Of the list. */
  path: string
  /** For the question. */
  nameOf: (item: EditedItem) => string
  store: Pick<DraftStore<never>, "changeItems" | "willItemsBeForGood">
  /** Of the button that adds an item, which is left when there is none. */
  addId: string
  /** What gets the focus in an item that was added, by its key. */
  findNew: (key: string) => HTMLElement | null
  /** What gets it in the neighbour of one that was removed. */
  findRow: (key: string) => HTMLElement | null
}) {
  const { t } = useTranslation()
  const { labelOf } = useDefinitionTexts(group)
  const label = labelOf(definition)
  const setNextFocus = useNextFocus()
  const [removingKey, setRemovingKey] = useState<string>()

  /** The change is about the item with the key, or without one about the list. */
  const change = (update: UpdateItems, key?: string) =>
    store.changeItems(path, update, key === undefined ? path : itemPath(path, key))
  const without =
    (key: string): UpdateItems =>
    (items) =>
      items.filter((item) => item.key !== key)
  /** Whether removing the item cannot be undone. */
  const isForGood = ({ key }: EditedItem) =>
    store.willItemsBeForGood(path, without(key))

  /** Gives the key of the new item. */
  const add = (): string => {
    const item = newItem(definition)
    change((items) => [...items, item], item.key)
    setNextFocus(() => findNew(item.key))
    return item.key
  }
  const removeNow = ({ key }: EditedItem) => {
    const index = items.findIndex((item) => item.key === key)
    const neighbour = items[index + 1] ?? items[index - 1]
    change(without(key), key)
    setRemovingKey(undefined)
    setNextFocus(() =>
      neighbour ? findRow(neighbour.key) : document.getElementById(addId)
    )
  }
  /** Asks first when something would be lost. */
  const remove = (item: EditedItem) =>
    hasContent(item, definition) || isForGood(item)
      ? setRemovingKey(item.key)
      : removeNow(item)

  const removing = items.find(({ key }) => key === removingKey)
  const question = removing && (
    <AskPrompt
      title={t("storefrontStudio.editor.items.remove.title", {
        item: inSentence(label),
        label,
      })}
      text={t("storefrontStudio.editor.items.remove.text", {
        name: nameOf(removing),
        context: isForGood(removing) ? "forGood" : undefined,
      })}
      cancel={t("storefrontStudio.dialog.cancel")}
      action={t("storefrontStudio.editor.blocks.actions.remove")}
      onCancel={() => setRemovingKey(undefined)}
      onConfirm={() => removeNow(removing)}
    />
  )
  return { change, add, remove, question, setNextFocus }
}

/** Below the items. It says why there cannot be one more. */
export const AddItemButton = ({
  id,
  count,
  isRow = false,
  onClick,
  children,
}: {
  id: string
  /** Of the items that there are. */
  count: number
  /** Whether it is the last row of the card with the items. */
  isRow?: boolean
  onClick: () => void
  children: ReactNode
}) => {
  const { t } = useTranslation()
  return (
    <div className={clx("flex", isRow && "sfs-add-row")}>
      <ActionButton
        id={id}
        variant={isRow ? "transparent" : "secondary"}
        className="sfs-add-item"
        reason={
          count >= MAX_ITEMS
            ? t("storefrontStudio.editor.items.full", { count: MAX_ITEMS })
            : undefined
        }
        onClick={onClick}
      >
        <Plus />
        {children}
      </ActionButton>
    </div>
  )
}
