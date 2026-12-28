import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { groupChanges, type Change } from "./changes"
import { listOfItems } from "./definitions"
import type { DraftState } from "./draft-store"
import { describesProduct } from "./edited-type"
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
}

/** What is told apart in a block. Anything else in it is just changed. */
const NOTES = ["confirmed", "unconfirmed", "kept", "unkept"]

const blockOf = (change: Change | undefined) =>
  change && "block" in change ? change.block : undefined

/** Whether it is in a field that the entry itself has. */
const isOwnField = (change: Change): boolean =>
  !blockOf(change) && "field" in change && change.field !== undefined

/** Whether that is what visitors read, and nothing for search engines. */
const isContent = (change: Change): boolean =>
  "definition" in change &&
  change.definition !== undefined &&
  describesProduct(change.definition)

/**
 * One line for each block and each setting that is different, and for their texts in
 * a language, by the names that the list of unsaved changes has.
 */
export function useSummaryLines(
  /** Without what is in the parts that are added. */
  changes: Change[],
  contents: Pick<DraftState<never>, "content" | "stored">,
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
  // Those that are in no block have a line each, in this order.
  const settings = useNamedChanges(
    changes.filter((change) => !blockOf(change)),
    contents,
    blockTypes,
    languageName
  )

  /** Of the field in the block, which for all that is in an item is its list. */
  const fieldLabel = (change: Change): string => {
    const place = { definition: undefined, ...change }
    const list =
      "item" in change && change.item && place.definition
        ? listOfItems(blockTypes, place.definition)
        : undefined
    return nameOf({ ...place, ...list, item: undefined }).label ?? ""
  }

  const textOfBlock = (group: Change[]): string => {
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
        const note = NOTES.includes(change.kind) ? change.kind : "changed"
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

  const lines = groups.map((group): SummaryLine => {
    const [first] = group
    const block = blockOf(first)
    if (!block) {
      const setting = settings.shift()
      return {
        kind: isOwnField(first) && !isContent(first) ? "search" : "changed",
        name: setting?.label ?? "",
        // The text itself can be long, and is in the form.
        text: setting?.text ? text("changes.changed") : (setting?.note ?? ""),
      }
    }
    const isWhole = !("item" in first)
    const locale = "locale" in first ? first.locale : undefined
    const { block: name = "" } = nameOf({ block })
    return {
      kind:
        isWhole && (first.kind === "added" || first.kind === "removed")
          ? first.kind
          : "changed",
      name: locale === undefined ? name : `${name} (${languageName(locale)})`,
      text: textOfBlock(group),
    }
  })
  // As drawn: what is for search engines comes after the blocks of the page.
  const rank = (index: number) =>
    "locale" in groups[index][0] && groups[index][0].locale !== undefined
      ? 2
      : lines[index].kind === "search"
        ? 1
        : 0
  return lines
    .map((line, index) => ({ line, rank: rank(index) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ line }) => line)
}
