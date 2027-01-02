import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../../definitions"
import { type ChangeGroup, groupChanges, ownListOf, type Change } from "../draft/changes"
import { listOfItems } from "./definitions"
import type { DraftState } from "../draft/draft-store"
import { isForSearch } from "../draft/edited-type"
import { inSentence } from "./use-content-error-text"
import { useWordList } from "./use-edited-at"
import { useNamedChanges, useNamesIn } from "./use-named-changes"
import { useShownText } from "./use-shown-text"

export type SummaryLine = {
  kind: "changed" | "added" | "removed" | "search"
  /** Such as "Hero", or "Hero (German)" for its texts in a language. */
  name: string
  /** Such as "Heading and button label changed". */
  text: string
  /** The type of the block that it is about. */
  block?: string
  /** What the field of the entry itself has, if it is about one. */
  field?: "text" | "image"
}

/** What is told apart in a block. Anything else in it is just changed. */
const NOTES = ["confirmed", "unconfirmed", "kept", "unkept"]

const blockOf = (change: Change | undefined) =>
  change && "block" in change ? change.block : undefined

/** Whether it is in a field of the entry itself that is for search engines. */
const isSearch = (change: Change): boolean =>
  !blockOf(change) &&
  !("item" in change && change.item) &&
  "field" in change &&
  change.field !== undefined &&
  isForSearch(change.field.name)

/** Which icon stands for a change outside of a block. */
const partOf = (change: Change): SummaryLine["field"] => {
  const kind =
    change.kind === "title"
      ? "text"
      : "field" in change
        ? change.field?.kind
        : undefined
  return kind === "image"
    ? "image"
    : kind && ["text", "textarea", "rich_text"].includes(kind)
      ? "text"
      : undefined
}

/**
 * One line for each block and each setting that is different, and for their texts in
 * a language, by the names that the list of unsaved changes has. A list of the entry
 * itself has one line for all of its items, as it has in a block.
 */
export function useSummaryLines(
  /** Without what is in the parts that are added. */
  changes: Change[],
  contents: Pick<DraftState<never>, "content" | "stored">,
  /** Of the entry. */
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[],
  languageName: (code: string) => string
): SummaryLine[] {
  const { t } = useTranslation()
  const listOf = useWordList()
  const nameOf = useNamesIn(contents, blockTypes)
  const shownText = useShownText()
  const text = (key: string, values: Record<string, string> = {}) =>
    t(`storefrontStudio.editor.${key}`, values)

  const groups = groupChanges(changes)
  // Those that are in no block and no list have a line each, in this order.
  const settings = useNamedChanges(
    changes.filter(
      (change) => !blockOf(change) && ownListOf(change) === undefined
    ),
    contents,
    blockTypes,
    languageName
  )
  const inLanguage = (name: string, locale: string | undefined) =>
    locale === undefined ? name : `${name} (${languageName(locale)})`

  /** Of the field in the block, which for all that is in an item is its list. */
  const fieldLabel = (change: Change): string => {
    const place = { definition: undefined, ...change }
    const list =
      "item" in change && change.item && place.definition
        ? listOfItems([definition, ...blockTypes], place.definition)
        : undefined
    return nameOf({ ...place, ...list, item: undefined }).label ?? ""
  }

  const noteOf = ({ kind }: Change) => (NOTES.includes(kind) ? kind : "changed")

  const textOfBlock = (group: ChangeGroup): string => {
    const [first] = group
    const block = blockOf(first)
    if (first.kind === "added" && !("item" in first)) {
      return [text("changes.added"), block && shownText(block, "inLine")]
        .filter(Boolean)
        .join(", ")
    }
    if (first.kind === "removed" && !("item" in first)) {
      return text("changes.removed")
    }
    const labels = new Map<string, Set<string>>()
    for (const change of group) {
      if (change.kind !== "blockLanguages") {
        const note = noteOf(change)
        const others = labels.get(note) ?? []
        labels.set(note, new Set([...others, fieldLabel(change)]))
      }
    }
    const parts = [...labels].map(([note, names], part) =>
      text(`publish.summary.fields.${note}`, {
        fields: listOf(
          [...names].map((name, index) =>
            part === 0 && index === 0 ? name : inSentence(name)
          )
        ),
      })
    )
    if (block && group.some(({ kind }) => kind === "blockLanguages")) {
      const place = parts.length > 0 ? "inLine" : undefined
      parts.push(
        shownText(block, place) ??
          t("storefrontStudio.editor.blocks.languages.everywhere", {
            context: place,
          })
      )
    }
    return parts.join(", ")
  }

  const lineOf = (group: ChangeGroup): SummaryLine => {
    const [first] = group
    const block = blockOf(first)
    const locale = "locale" in first ? first.locale : undefined
    if (!block && ownListOf(first) !== undefined) {
      const notes = new Set(group.map(noteOf))
      const [note] = notes
      return {
        kind: "changed",
        name: inLanguage(fieldLabel(first), locale),
        text: text(`changes.${notes.size === 1 ? note : "changed"}`),
      }
    }
    if (!block) {
      const setting = settings.shift()
      return {
        kind: isSearch(first) ? "search" : "changed",
        name: setting?.label ?? "",
        field: partOf(first),
        // The text itself can be long, and is in the form.
        text: setting?.text ? text("changes.changed") : (setting?.note ?? ""),
      }
    }
    const isWhole = !("item" in first)
    const { owner: name = "" } = nameOf({ block })
    return {
      kind:
        isWhole && (first.kind === "added" || first.kind === "removed")
          ? first.kind
          : "changed",
      name: inLanguage(name, locale),
      text: textOfBlock(group),
      block: block.type,
    }
  }
  // As drawn: what is for search engines comes after the blocks of the page.
  const rankOf = ([first]: ChangeGroup, { kind }: SummaryLine) =>
    "locale" in first && first.locale !== undefined
      ? 2
      : kind === "search"
        ? 1
        : 0
  return groups
    .map((group) => {
      const line = lineOf(group)
      return { line, rank: rankOf(group, line) }
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ line }) => line)
}
