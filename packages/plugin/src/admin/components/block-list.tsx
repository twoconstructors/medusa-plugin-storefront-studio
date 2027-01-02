import {
  ChevronDown,
  ChevronRight,
  EllipsisHorizontal,
  Plus,
} from "@medusajs/icons"
import { Badge, Button, clx, IconButton, Text } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type {
  BlockDescription,
  ContentError,
  DefinitionDescription,
  FieldDescription,
} from "../../definitions"
import {
  copyOf,
  hasContent,
  moved,
  newBlock,
  type EditedBlock,
} from "../lib/draft/blocks"
import { isInUse, useDefinitionTexts } from "../lib/texts/definitions"
import {
  blockFieldPath,
  blockLocalesPath,
  blockPath,
  blockTypePath,
  isInBlock,
  localeOf,
  withTranslatedTexts,
} from "../lib/draft/draft-parts"
import type { DraftStore } from "../lib/draft/draft-store"
import { useTypeTexts } from "../lib/texts/type-texts"
import { countBlock, isShownIn } from "../lib/draft/places"
import { idsIn } from "../lib/references"
import { useBlockName } from "../lib/texts/use-block-name"
import { inSentence } from "../lib/texts/use-content-error-text"
import { useNextFocus } from "../lib/hooks/use-next-focus"
import { useShownText } from "../lib/texts/use-shown-text"
import { AddBlockDrawer } from "./add-block-drawer"
import { AskPrompt } from "./ask-prompt"
import { useBlockLanguages } from "./block-languages"
import { BlockIcon } from "./block-picture"
import { DefinitionFields } from "./definition-fields"
import { CONTROL } from "./form-field"
import { Leftovers, UnknownBlock } from "./kept-value"
import { ListField } from "./list-field"
import { moveWithKeys, MOVE_KEYS, PlaceMenu, type PlaceAction } from "./place-menu"
import { DragHandle, Sortable, useSortableRow } from "./sortable"
import {
  LeftToDo,
  TranslationFields,
  type Translating,
} from "./translation-fields"

/** What the blocks and the lists in them are changed with. */
type BlocksStore = Pick<
  DraftStore<never>,
  | "change"
  | "changeBlocks"
  | "changeItems"
  | "willBeForGood"
  | "willItemsBeForGood"
>

const ADD_BUTTON_ID = "sfs-add-block"
const toggleId = (key: string) => `sfs-block-${key}`
const handleId = (key: string) => `sfs-block-handle-${key}`
const menuId = (key: string) => `sfs-block-menu-${key}`

/** What leads to a block, or without one to a list that has none. */
export const blockButton = (key: string | undefined): HTMLElement | null =>
  document.getElementById(key === undefined ? ADD_BUTTON_ID : toggleId(key))
/** What opens the menu of a block. */
export const blockMenuButton = (key: string): HTMLElement | null =>
  document.getElementById(menuId(key))
const fieldsId = (key: string) => `sfs-block-fields-${key}`

/** The first field of an open block, or its bar when it has none to edit. */
const firstField = (key: string) =>
  document
    .getElementById(fieldsId(key))
    ?.querySelector<HTMLElement>(CONTROL) ??
  document.getElementById(toggleId(key))

/**
 * The blocks of an entry, each closed to one line or open to its fields. They are
 * the same in every language, so a language has only their texts.
 */
export const BlockList = ({
  blockTypes,
  blocks,
  stored,
  refused,
  problems,
  hasTitle,
  canAdd = true,
  onEmptied,
  translating,
  openKeys,
  onOpenChange,
  store,
}: {
  blockTypes: BlockDescription[]
  blocks: EditedBlock[]
  /** The blocks as the last save left them. */
  stored: EditedBlock[]
  /** By path, why the server refused a value. */
  refused: Record<string, ContentError>
  /** By path, why a value could not be published. */
  problems: Record<string, ContentError>
  /** Whether "Blocks" stands above them, and not only for a screen reader. */
  hasTitle: boolean
  /** Not when the type has no blocks any more, where those left can only go. */
  canAdd?: boolean
  /** After the last of those is gone, and this list with it. */
  onEmptied?: () => void
  /** Missing for the original. */
  translating?: Translating
  /** Of the blocks, and of the items in them. */
  openKeys: ReadonlySet<string>
  onOpenChange: (key: string, isOpen: boolean) => void
  store: BlocksStore
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const nameOf = useBlockName(blockTypes)
  const [isAdding, setAdding] = useState(false)
  const [removingKey, setRemovingKey] = useState<string>()
  /** For a screen reader, which does not see a block move. */
  const [announcement, setAnnouncement] = useState("")

  const setNextFocus = useNextFocus()
  const focusNext = (id: string) =>
    setNextFocus(() => document.getElementById(id))

  const definitionOf = ({ type }: EditedBlock) =>
    blockTypes.find((definition) => definition.type === type)

  const add = (definition: DefinitionDescription) => {
    const block = newBlock(definition)
    store.changeBlocks((blocks) => [...blocks, block], blockPath(block.key))
    onOpenChange(block.key, true)
    setAdding(false)
    setNextFocus(() => firstField(block.key))
  }

  const duplicate = (block: EditedBlock) => {
    const definition = definitionOf(block)
    if (!definition) {
      return
    }
    const copy = copyOf(
      block,
      definition,
      stored.find(({ key }) => key === block.key)
    )
    store.changeBlocks(
      (blocks) =>
        blocks.flatMap((other) =>
          other.key === block.key ? [other, copy] : [other]
        ),
      blockPath(copy.key)
    )
    onOpenChange(copy.key, openKeys.has(block.key))
    focusNext(toggleId(copy.key))
  }

  const move = (block: EditedBlock, by: number, focusId: string) => {
    const result = moved(blocks, block.key, by)
    if (result === blocks) {
      return
    }
    store.changeBlocks(
      (blocks) => moved(blocks, block.key, by),
      blockPath(block.key)
    )
    setAnnouncement(
      t("storefrontStudio.editor.blocks.moved", {
        name: nameOf(block).name,
        position: result.indexOf(block) + 1,
        count: result.length,
      })
    )
    focusNext(focusId)
  }

  const without = (key: string) => (blocks: EditedBlock[]) =>
    blocks.filter((block) => block.key !== key)
  const remove = ({ key }: EditedBlock) => {
    const index = blocks.findIndex((block) => block.key === key)
    const neighbour = blocks[index + 1] ?? blocks[index - 1]
    store.changeBlocks(without(key), blockPath(key))
    setRemovingKey(undefined)
    if (neighbour) {
      focusNext(toggleId(neighbour.key))
    } else if (canAdd) {
      focusNext(ADD_BUTTON_ID)
    } else {
      // There is no list any more.
      onEmptied?.()
    }
  }

  const act = (block: EditedBlock, action: PlaceAction) => {
    if (action === "duplicate") {
      duplicate(block)
    } else if (action === "remove") {
      if (
        hasContent(block, definitionOf(block)) ||
        store.willBeForGood(without(block.key))
      ) {
        setRemovingKey(block.key)
      } else {
        remove(block)
      }
    } else {
      move(block, action === "up" ? -1 : 1, menuId(block.key))
    }
  }

  const withKey = (key: string) => blocks.find((block) => block.key === key)
  const removing = blocks.find(({ key }) => key === removingKey)
  const shownAs = (block: EditedBlock) =>
    translating
      ? withTranslatedTexts(block, translating.language.code)
      : block
  if (translating && blocks.length === 0) {
    return null
  }

  // As drawn: closer together where they only follow something else.
  const isOptional = about.context === "product" || about.context === "record"
  const list = isOptional ? "flex flex-col gap-y-2" : "flex flex-col gap-y-3"

  return (
    <section
      className={clx(list, isOptional && "sfs-optional-blocks")}
      aria-labelledby="sfs-blocks"
    >
      <h2
        id="sfs-blocks"
        className={
          hasTitle ? "sfs-blocks-title txt-compact-small-plus" : "sr-only"
        }
      >
        {t("storefrontStudio.editor.blocks.title", about)}
        {isOptional && !translating && (
          <span className="font-normal text-ui-fg-muted">
            {" "}
            {t("storefrontStudio.editor.optional")}
          </span>
        )}
      </h2>
      {blocks.length > 0 && (
        <Sortable
          keys={blocks.map(({ key }) => key)}
          isOff={translating !== undefined}
          nameOf={(key) => {
            const block = withKey(key)
            return block ? nameOf(block).name : ""
          }}
          onAnnounce={setAnnouncement}
          onMove={(key, by, focusId) => {
            const block = withKey(key)
            if (block) {
              move(block, by, focusId)
            }
          }}
        >
          <ol className={list}>
            {blocks.map((block, index) => (
              <Block
                key={block.key}
                block={block}
                definition={definitionOf(block)}
                {...nameOf(shownAs(block))}
                refused={refused}
                problems={problems}
                translating={translating}
                status={
                  translating &&
                  countBlock(block, blockTypes, translating.language.code)
                }
                openKeys={openKeys}
                isFirst={index === 0}
                isLast={index === blocks.length - 1}
                onOpenChange={onOpenChange}
                store={store}
                onAction={(action) => act(block, action)}
                onMove={(by, focusId) => move(block, by, focusId)}
              />
            ))}
          </ol>
        </Sortable>
      )}
      {!translating && canAdd && (
        <Button
          id={ADD_BUTTON_ID}
          type="button"
          variant="secondary"
          className="sfs-add-block"
          onClick={() => setAdding(true)}
        >
          <Plus />
          {t("storefrontStudio.editor.blocks.add")}
        </Button>
      )}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {isAdding && (
        <AddBlockDrawer
          blockTypes={blockTypes}
          onChoose={add}
          onClose={() => {
            setAdding(false)
            focusNext(ADD_BUTTON_ID)
          }}
        />
      )}
      {removing && (
        <AskPrompt
          title={t("storefrontStudio.editor.blocks.remove.title")}
          text={t("storefrontStudio.editor.blocks.remove.text", {
            name: nameOf(removing).name,
            ...about,
            context: [
              about.context,
              store.willBeForGood(without(removing.key)) && "forGood",
            ]
              .filter(Boolean)
              .join("_"),
          })}
          cancel={t("storefrontStudio.dialog.cancel")}
          action={t("storefrontStudio.editor.blocks.actions.remove")}
          onCancel={() => setRemovingKey(undefined)}
          onConfirm={() => remove(removing)}
        />
      )}
    </section>
  )
}

const Block = ({
  block,
  definition,
  label,
  summary,
  name,
  refused,
  problems,
  translating,
  status,
  openKeys,
  isFirst,
  isLast,
  onOpenChange,
  store,
  onAction,
  onMove,
}: {
  block: EditedBlock
  /** Missing for a type that there is no longer. */
  definition: BlockDescription | undefined
  label: string
  summary: string
  /** Both of them, for what has no other text. */
  name: string
  refused: Record<string, ContentError>
  problems: Record<string, ContentError>
  /** Missing for the original. */
  translating: Translating | undefined
  /** How far its texts are translated. */
  status: ReturnType<typeof countBlock> | undefined
  openKeys: ReadonlySet<string>
  isFirst: boolean
  isLast: boolean
  onOpenChange: (key: string, isOpen: boolean) => void
  store: BlocksStore
  onAction: (action: PlaceAction) => void
  onMove: (by: number, focusId: string) => void
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const { fieldLabelOf } = useDefinitionTexts("block_types")
  const { key, type, fields } = block
  const shownText = useShownText()
  const { row, button, isSorting } = useSortableRow(key)
  const isOpen = openKeys.has(key)
  const onToggle = () => onOpenChange(key, !isOpen)
  const locale = translating?.language.code
  const pathOf = (field: string) => blockFieldPath(key, field)
  const listOf = (field: FieldDescription) =>
    definition && (
      <ListField
        group="block_types"
        ownerType={definition}
        field={field}
        owner={block}
        path={blockFieldPath(key, field.name)}
        refused={refused}
        problems={problems}
        translating={translating}
        openKeys={openKeys}
        onOpenChange={onOpenChange}
        store={store}
      />
    )
  const isShown = locale === undefined || isShownIn(block, locale)
  /** Also those in its items. */
  const countOf = (errors: Record<string, ContentError>) =>
    Object.keys(errors).filter(
      (path) => isInBlock(path, key) && localeOf(path) === locale
    ).length
  const problemCount = countOf(problems)
  // An open block has the error at its field.
  const hiddenErrors = isOpen
    ? ""
    : [
        countOf(refused) > 0 && t("storefrontStudio.editor.blocks.invalid"),
        problemCount > 0 &&
          t("storefrontStudio.editor.blocks.toFix", {
            count: problemCount,
          }),
      ]
        .filter(Boolean)
        .join(", ")

  /**
   * What the last publish missed is told instead of the text. A block without
   * any text says what it needs first.
   */
  const needed = translating
    ? // A translation is never required.
      undefined
    : (definition?.fields.find(
        ({ name }) => problems[pathOf(name)]?.code === "required"
      ) ??
      (summary === ""
        ? definition?.fields.find(
            (field) =>
              field.required &&
              isInUse(definition, field, fields) &&
              (fields[field.name] === "" || hasNone(block, field.name))
          )
        : undefined))
  const neededLabel =
    definition && needed ? fieldLabelOf(definition.type, needed) : undefined
  /** How many products are chosen, where they count. */
  const productCount = (definition?.fields ?? [])
    .filter(
      (field) =>
        field.kind === "products" &&
        definition &&
        isInUse(definition, field, fields)
    )
    // From when the field was of another kind, it can have a text.
    .flatMap(({ name }) =>
      Array.isArray(fields[name]) ? idsIn(fields[name]) : []
    ).length
  const summaryText = !definition
    ? t("storefrontStudio.editor.blocks.gone", about)
    : neededLabel === undefined
      ? [
          summary,
          productCount > 0 &&
            t("storefrontStudio.editor.products.count", {
              count: productCount,
            }),
        ]
          .filter(Boolean)
          .join(", ")
      : needed?.kind === "products"
        ? t("storefrontStudio.editor.products.none")
        : t("storefrontStudio.editor.blocks.without", {
            field: inSentence(neededLabel),
            label: neededLabel,
          })
  const shownSummary = isOpen ? "" : summaryText
  const languages = useBlockLanguages(block, {
    isGone: !definition,
    onChange: (locales) => store.change({ [blockLocalesPath(key)]: locales }),
  })
  // In a language, a mark says whether it is shown there.
  const shownIn = translating
    ? undefined
    : shownText(block, shownSummary === "" ? undefined : "inLine")

  return (
    <li
      {...row}
      className="bg-ui-bg-component shadow-elevation-card-rest rounded-lg"
      data-path={definition ? undefined : blockTypePath(key)}
    >
      <div
        className="sfs-block-bar"
        onKeyDownCapture={
          translating || isSorting ? undefined : moveWithKeys(onMove)
        }
      >
        {!translating && (
          <DragHandle id={handleId(key)} name={name} button={button} />
        )}
        <BlockIcon type={type} />
        {/* A larger target for a mouse or a finger than the button at the end. */}
        <h3 className="sfs-block-name" onClick={onToggle}>
          <Text
            as="span"
            size="small"
            leading="compact"
            weight="plus"
            className="sfs-cut"
          >
            {label}
          </Text>
          {(shownSummary !== "" || shownIn !== undefined) && (
            <span className="sfs-block-summary text-ui-fg-muted">
              {shownSummary !== "" && (
                <span className="sfs-cut">
                  {shownIn === undefined ? shownSummary : `${shownSummary},`}
                </span>
              )}
              {shownIn !== undefined && (
                <>
                  {" "}
                  <span className="sfs-cut">{shownIn}</span>
                </>
              )}
            </span>
          )}
        </h3>
        {hiddenErrors && (
          <Badge
            id={`${toggleId(key)}-error`}
            size="2xsmall"
            color="red"
            className="sfs-block-problem shrink-0"
          >
            {hiddenErrors}
          </Badge>
        )}
        {translating && !isShown && (
          <Badge size="2xsmall" className="sfs-translations-badge shrink-0">
            {t("storefrontStudio.editor.translate.notShown", {
              language: translating.language.name,
            })}
          </Badge>
        )}
        {translating && status && !isOpen && (
          <LeftToDo translating={translating} ownerKey={key} status={status} />
        )}
        {!translating && (
          <PlaceMenu
            id={menuId(key)}
            name={name}
            icon={<EllipsisHorizontal />}
            canDuplicate
            canRemove
            whyNotDuplicate={
              !definition
                ? t("storefrontStudio.editor.blocks.actions.isGone", about)
                : definition.is_enabled
                  ? undefined
                  : t("storefrontStudio.editor.blocks.actions.isOff")
            }
            whyNotUp={
              isFirst
                ? t("storefrontStudio.editor.blocks.actions.isFirst")
                : undefined
            }
            whyNotDown={
              isLast
                ? t("storefrontStudio.editor.blocks.actions.isLast")
                : undefined
            }
            // Beside the panel, so that the block can still be seen.
            side="right"
            alignOffset={-36}
            onAction={onAction}
          >
            {languages}
          </PlaceMenu>
        )}
        <IconButton
          type="button"
          id={toggleId(key)}
          size="small"
          variant="transparent"
          className="text-ui-fg-muted"
          aria-label={t(
            `storefrontStudio.editor.blocks.${isOpen ? "close" : "open"}`,
            { name }
          )}
          aria-expanded={isOpen}
          aria-controls={isOpen ? fieldsId(key) : undefined}
          aria-describedby={hiddenErrors ? `${toggleId(key)}-error` : undefined}
          aria-keyshortcuts={translating ? undefined : MOVE_KEYS}
          onClick={onToggle}
        >
          {isOpen ? <ChevronDown /> : <ChevronRight />}
        </IconButton>
      </div>
      {isOpen && (
        <div
          id={fieldsId(key)}
          role="group"
          aria-label={name}
          className="sfs-block-fields"
        >
          {definition && translating ? (
            <>
              {!isShown && (
                <Text size="small" leading="compact" className="text-ui-fg-muted">
                  {t("storefrontStudio.editor.translate.notShownText", {
                    language: translating.language.name,
                  })}
                </Text>
              )}
              <TranslationFields
                group="block_types"
                definition={definition}
                pathOf={pathOf}
                translating={translating}
                isCounted={isShown}
                listOf={listOf}
              />
            </>
          ) : definition ? (
            <>
              <DefinitionFields
                group="block_types"
                definition={definition}
                values={fields}
                pathOf={pathOf}
                errors={{ ...problems, ...refused }}
                listOf={listOf}
                onChange={(field, value, isTyped) =>
                  store.change({ [pathOf(field)]: value }, isTyped)
                }
              />
              <Leftovers
                group="block_types"
                owner={block}
                definition={definition}
                pathOf={pathOf}
                errors={problems}
                onChange={(parts) => store.change(parts)}
              />
              <BlockNote type={definition.type} />
            </>
          ) : (
            <UnknownBlock block={block} name={name} />
          )}
        </div>
      )}
    </li>
  )
}

/** What a block does beside what its form has, where there is such a text. */
const BlockNote = ({ type }: { type: string }) => {
  const { t, i18n } = useTranslation()
  const key = `storefrontStudio.editor.blockNotes.${type}`
  return i18n.exists(key) ? (
    <Text size="small" leading="compact" className="text-ui-fg-muted">
      {t(key)}
    </Text>
  ) : null
}

/** Of a list without items, and of products of which none is chosen. */
const hasNone = ({ fields }: EditedBlock, name: string) => {
  const things = fields[name]
  return Array.isArray(things) && things.length === 0
}
