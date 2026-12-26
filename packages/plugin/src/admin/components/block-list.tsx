import {
  ArrowDownMini,
  ArrowUpMini,
  ChevronDown,
  ChevronRight,
  EllipsisHorizontal,
  Plus,
  SquareTwoStack,
  Trash,
} from "@medusajs/icons"
import { Badge, Button, DropdownMenu, IconButton, Text } from "@medusajs/ui"
import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError, DefinitionDescription } from "../../definitions"
import {
  copyOf,
  hasContent,
  moved,
  newBlock,
  type EditedBlock,
} from "../lib/blocks"
import { useDefinitionTexts } from "../lib/definitions"
import {
  blockFieldPath,
  translationPath,
  withTranslatedTexts,
} from "../lib/draft-parts"
import type { DraftStore } from "../lib/draft-store"
import { countBlock, isShownIn } from "../lib/places"
import { useBlockName } from "../lib/use-block-name"
import { inSentence } from "../lib/use-content-error-text"
import { AddBlockDrawer } from "./add-block-drawer"
import { AskPrompt } from "./ask-prompt"
import { BlockIcon } from "./block-picture"
import { DefinitionFields } from "./definition-fields"
import { TwoVersions } from "./edit-choice"
import { CONTROL } from "./form-field"
import { Needs } from "./language-select"
import { MenuAction } from "./menu-action"
import { TranslationFields, type Translating } from "./translation-fields"

const ADD_BUTTON_ID = "sfs-add-block"
const toggleId = (key: string) => `sfs-block-${key}`
const menuId = (key: string) => `sfs-block-menu-${key}`
const fieldsId = (key: string) => `sfs-block-fields-${key}`

/** The first field of an open block, or its bar when it has none to edit. */
const firstField = (key: string) =>
  document
    .getElementById(fieldsId(key))
    ?.querySelector<HTMLElement>(CONTROL) ??
  document.getElementById(toggleId(key))

type Action = "duplicate" | "up" | "down" | "remove"

const isApple = /mac|iphone|ipad/i.test(navigator.platform)

/**
 * The blocks of an entry, each closed to one line or open to its fields. They are
 * the same in every language, so a language has only their texts.
 */
export const BlockList = ({
  blockTypes,
  blocks,
  refused,
  problems,
  hasTitle,
  translating,
  openKeys,
  onOpenChange,
  store,
}: {
  blockTypes: DefinitionDescription[]
  blocks: EditedBlock[]
  /** By path, why the server refused a value. */
  refused: Record<string, ContentError>
  /** By path, why a value could not be published. */
  problems: Record<string, ContentError>
  /** Whether "Blocks" stands above them, and not only for a screen reader. */
  hasTitle: boolean
  /** Missing for the original. */
  translating?: Translating
  openKeys: ReadonlySet<string>
  onOpenChange: (key: string, isOpen: boolean) => void
  store: Pick<DraftStore<never>, "change" | "changeBlocks">
}) => {
  const { t } = useTranslation()
  const nameOf = useBlockName(blockTypes)
  const [isAdding, setAdding] = useState(false)
  const [removingKey, setRemovingKey] = useState<string>()
  /** For a screen reader, which does not see a block move. */
  const [announcement, setAnnouncement] = useState("")

  // What gets the focus is often there only after the next render.
  const nextFocus = useRef<() => HTMLElement | null>(undefined)
  useEffect(() => {
    const element = nextFocus.current?.()
    nextFocus.current = undefined
    element?.focus()
    element?.scrollIntoView({ block: "nearest" })
  })
  const focusNext = (id: string) => {
    nextFocus.current = () => document.getElementById(id)
  }

  const definitionOf = ({ type }: EditedBlock) =>
    blockTypes.find((definition) => definition.type === type)

  const add = (definition: DefinitionDescription) => {
    const block = newBlock(definition)
    store.changeBlocks((blocks) => [...blocks, block])
    onOpenChange(block.key, true)
    setAdding(false)
    nextFocus.current = () => firstField(block.key)
  }

  const duplicate = (block: EditedBlock) => {
    const copy = copyOf(block)
    store.changeBlocks((blocks) =>
      blocks.flatMap((other) =>
        other.key === block.key ? [other, copy] : [other]
      )
    )
    onOpenChange(copy.key, openKeys.has(block.key))
    focusNext(toggleId(copy.key))
  }

  const move = (block: EditedBlock, by: -1 | 1, focusId: string) => {
    const result = moved(blocks, block.key, by)
    if (result === blocks) {
      return
    }
    store.changeBlocks((blocks) => moved(blocks, block.key, by))
    setAnnouncement(
      t("storefrontStudio.editor.blocks.moved", {
        name: nameOf(block).name,
        position: result.indexOf(block) + 1,
        count: result.length,
      })
    )
    focusNext(focusId)
  }

  const remove = ({ key }: EditedBlock) => {
    const index = blocks.findIndex((block) => block.key === key)
    const neighbour = blocks[index + 1] ?? blocks[index - 1]
    store.changeBlocks((blocks) => blocks.filter((block) => block.key !== key))
    setRemovingKey(undefined)
    focusNext(neighbour ? toggleId(neighbour.key) : ADD_BUTTON_ID)
  }

  const act = (block: EditedBlock, action: Action) => {
    if (action === "duplicate") {
      duplicate(block)
    } else if (action === "remove") {
      if (hasContent(block, definitionOf(block))) {
        setRemovingKey(block.key)
      } else {
        remove(block)
      }
    } else {
      move(block, action === "up" ? -1 : 1, menuId(block.key))
    }
  }

  const removing = blocks.find(({ key }) => key === removingKey)
  const shownAs = (block: EditedBlock) =>
    translating
      ? withTranslatedTexts(block, translating.language.code)
      : block
  if (translating && blocks.length === 0) {
    return null
  }

  return (
    <section className="flex flex-col gap-y-3" aria-labelledby="sfs-blocks">
      <h2
        id="sfs-blocks"
        className={
          hasTitle ? "sfs-blocks-title txt-compact-small-plus" : "sr-only"
        }
      >
        {t("storefrontStudio.editor.blocks.title")}
      </h2>
      {blocks.length > 0 && (
        <ol className="flex flex-col gap-y-3">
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
              isOpen={openKeys.has(block.key)}
              isFirst={index === 0}
              isLast={index === blocks.length - 1}
              onToggle={() =>
                onOpenChange(block.key, !openKeys.has(block.key))
              }
              onChange={store.change.bind(store)}
              onAction={(action) => act(block, action)}
              onMove={(by, focusId) => move(block, by, focusId)}
            />
          ))}
        </ol>
      )}
      {!translating && (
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
  isOpen,
  isFirst,
  isLast,
  onToggle,
  onChange,
  onAction,
  onMove,
}: {
  block: EditedBlock
  /** Missing for a type that the plugin does not know. */
  definition: DefinitionDescription | undefined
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
  isOpen: boolean
  isFirst: boolean
  isLast: boolean
  onToggle: () => void
  onChange: DraftStore<never>["change"]
  onAction: (action: Action) => void
  onMove: (by: -1 | 1, focusId: string) => void
}) => {
  const { t } = useTranslation()
  const { fieldLabelOf } = useDefinitionTexts("block_types")
  const { key, type, fields } = block
  const locale = translating?.language.code
  const pathOf = (field: string) => blockFieldPath(key, field)
  const shownPathOf = (field: string) =>
    locale === undefined
      ? pathOf(field)
      : translationPath(pathOf(field), locale)
  const isShown = locale === undefined || isShownIn(block, locale)
  const countOf = (errors: Record<string, ContentError>) =>
    Object.keys(fields).filter((field) => errors[shownPathOf(field)]).length
  const problemCount = countOf(problems)
  /** Whether a text in this language has to be settled that was edited in Medusa. */
  const hasVersions = [...(translating?.edits.values() ?? [])].some(
    ({ place, isSettled }) =>
      !isSettled && place.block?.key === key && place.locale === locale
  )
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
            ({ name, required }) => required && fields[name] === ""
          )
        : undefined))
  const neededLabel =
    definition && needed ? fieldLabelOf(definition.type, needed) : undefined
  const summaryText =
    neededLabel === undefined
      ? summary
      : t("storefrontStudio.editor.blocks.without", {
          field: inSentence(neededLabel),
          label: neededLabel,
        })

  /** Only on the bar: in a text, some systems use these keys for the cursor. */
  const moveWithKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const { altKey, ctrlKey, metaKey, shiftKey, target } = event
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key] as -1 | 1 | undefined
    if (
      !by ||
      !altKey ||
      ctrlKey ||
      metaKey ||
      shiftKey ||
      // The open menu is inside the bar for React, but not in the document.
      !(target instanceof Element && event.currentTarget.contains(target))
    ) {
      return
    }
    // Or the menu's button would open it.
    event.preventDefault()
    event.stopPropagation()
    onMove(by, target.id)
  }

  return (
    <li className="bg-ui-bg-component shadow-elevation-card-rest rounded-lg">
      <div
        className="sfs-block-bar"
        onKeyDownCapture={translating ? undefined : moveWithKeys}
      >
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
          {!isOpen && summaryText !== "" && (
            <span className="sfs-block-summary sfs-cut text-ui-fg-muted">
              {summaryText}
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
        {!isOpen &&
          (hasVersions ? <TwoVersions /> : status && <Needs {...status} />)}
        {!translating && (
          <BlockMenu
            id={menuId(key)}
            name={name}
            isFirst={isFirst}
            isLast={isLast}
            onAction={onAction}
          />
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
          aria-keyshortcuts={
            translating ? undefined : "Alt+ArrowUp Alt+ArrowDown"
          }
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
              />
            </>
          ) : definition ? (
            <DefinitionFields
              group="block_types"
              definition={definition}
              values={fields}
              pathOf={pathOf}
              errors={{ ...problems, ...refused }}
              onChange={(field, value) => onChange({ [pathOf(field)]: value })}
            />
          ) : (
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              {t("storefrontStudio.editor.blocks.unknown", { type })}
            </Text>
          )}
        </div>
      )}
    </li>
  )
}

const BlockMenu = ({
  id,
  name,
  isFirst,
  isLast,
  onAction,
}: {
  id: string
  name: string
  isFirst: boolean
  isLast: boolean
  onAction: (action: Action) => void
}) => {
  const { t } = useTranslation()
  const chosen = useRef<Action>(undefined)
  const choose = (action: Action) => () => {
    chosen.current = action
  }
  const text = (key: string) =>
    t(`storefrontStudio.editor.blocks.actions.${key}`, {
      altKey: isApple ? "⌥" : "Alt",
    })

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <IconButton
          id={id}
          type="button"
          size="small"
          variant="transparent"
          className="text-ui-fg-muted"
          aria-label={t("storefrontStudio.editor.blocks.actions.label", {
            name,
          })}
        >
          <EllipsisHorizontal />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        className="sfs-dropdown"
        // Beside the panel, so that the block can still be seen.
        side="right"
        align="start"
        sideOffset={5}
        alignOffset={-36}
        // Once the menu is gone, it cannot take the focus from what comes next.
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          document.getElementById(id)?.focus()
          const action = chosen.current
          chosen.current = undefined
          if (action) {
            onAction(action)
          }
        }}
      >
        <MenuAction
          icon={<SquareTwoStack />}
          label={text("duplicate")}
          onSelect={choose("duplicate")}
        />
        <MenuAction
          icon={<ArrowUpMini />}
          label={text("moveUp")}
          reason={isFirst ? text("isFirst") : undefined}
          shortcut={{ text: text("moveUpKeys"), keys: "Alt+ArrowUp" }}
          onSelect={choose("up")}
        />
        <MenuAction
          icon={<ArrowDownMini />}
          label={text("moveDown")}
          reason={isLast ? text("isLast") : undefined}
          shortcut={{ text: text("moveDownKeys"), keys: "Alt+ArrowDown" }}
          onSelect={choose("down")}
        />
        <DropdownMenu.Separator />
        <MenuAction
          icon={<Trash />}
          label={text("remove")}
          isDangerous
          onSelect={choose("remove")}
        />
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}
