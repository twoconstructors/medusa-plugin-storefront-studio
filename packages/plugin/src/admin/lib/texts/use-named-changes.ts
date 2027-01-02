import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../../definitions"
import type { Change } from "../draft/changes"
import { useDefinitionTexts } from "./definitions"
import type { DraftState } from "../draft/draft-store"
import { useImageNames } from "../api/images"
import { useCategoryNames, usePostCategories } from "../api/post-categories"
import { useReferenceNames } from "../api/products"
import { useLinkTargets } from "../api/link-targets"
import type { ReferenceKind } from "../references"
import { useDayText } from "./use-edited-at"
import { useFieldName } from "./use-field-name"
import { useReadable } from "./use-readable"
import { useShownText } from "./use-shown-text"

type NamedChange = {
  /** Such as "Hero, Heading". */
  label: string
  /** What can be copied. */
  text?: string
  /** What is shown without a text. */
  note: string
}

/** What to call the places in two contents, also in a block that only one of them has. */
export function useNamesIn(
  { content, stored }: Pick<DraftState<never>, "content" | "stored">,
  blockTypes: DefinitionDescription[]
) {
  const kept = new Set(content.blocks.map(({ key }) => key))
  return useFieldName(blockTypes, {
    fields: content.fields,
    blocks: [
      ...content.blocks,
      ...stored.blocks.filter(({ key }) => !kept.has(key)),
    ],
  })
}

/** What the changes between two contents are called, and what can be copied of them. */
export function useNamedChanges(
  changes: Change[],
  contents: Pick<DraftState<never>, "content" | "stored">,
  blockTypes: DefinitionDescription[],
  languageName: (code: string) => string
): NamedChange[] {
  const { t } = useTranslation()
  const typeTexts = useDefinitionTexts("content_types")
  const blockTexts = useDefinitionTexts("block_types")
  const nameOf = useNamesIn(contents, blockTypes)
  const shownText = useShownText()
  const text = (key: string) => t(`storefrontStudio.editor.changes.${key}`)
  const inLanguage = (label: string, locale: string | undefined) =>
    locale === undefined ? label : `${label} (${languageName(locale)})`

  const images = useImageNames(
    changes.flatMap((change) =>
      change.kind === "field" && change.field.kind === "image"
        ? [change.text]
        : []
    )
  )

  const idsOf = (kind: ReferenceKind) =>
    changes.flatMap((change) =>
      change.kind === "field" && change.field.kind === kind
        ? (change.ids ?? [])
        : []
    )
  const products = useReferenceNames("products", idsOf("products"))
  const collections = useReferenceNames("collection", idsOf("collection"))

  const categories = useCategoryNames(
    usePostCategories({
      enabled: changes.some(
        (change) => change.kind === "field" && change.field.kind === "entries"
      ),
    })
  )

  const links = useLinkTargets(
    changes.flatMap((change) =>
      change.kind === "field" && change.field.kind === "link"
        ? [change.text]
        : []
    )
  )

  const readable = useReadable(
    changes.flatMap((change) =>
      change.kind === "leftover" ? [change.value] : []
    )
  )

  const dayText = useDayText()

  /** Of a choice what its form calls it, unless its option is gone. */
  const textOf = (change: Extract<Change, { kind: "field" }>) => {
    const { definition: owner, field, block, ids } = change
    if (ids) {
      const names =
        field.kind === "products"
          ? products
          : field.kind === "entries"
            ? categories
            : collections
      return ids.map(names.textOf).join(", ")
    }
    if (field.kind === "link") {
      return links.textOf(change.text)
    }
    if (field.kind === "date") {
      return dayText(change.text)
    }
    const option = field.options?.find(({ value }) => value === change.text)
    const { optionLabelOf } = block ? blockTexts : typeTexts
    return option ? optionLabelOf(owner.type, field, option) : change.text
  }

  return changes.map(
    (change: Change): NamedChange => {
      switch (change.kind) {
        case "title":
          return {
            label: inLanguage(nameOf({ name: "title" }).full, change.locale),
            text: change.text,
            note: text("emptied"),
          }
        case "slug":
          return {
            label: inLanguage(nameOf({ name: "slug" }).full, change.locale),
            // As in its field, which takes it back with the slash.
            text: change.text && `/${change.text}`,
            note: text("emptied"),
          }
        case "field":
          return {
            label: inLanguage(nameOf(change).full, change.locale),
            ...(change.field.kind === "image"
              ? {
                  text: change.text && images.textOf(change.text),
                  note: text("removed"),
                }
              : {
                  text: textOf(change),
                  note: text("emptied"),
                }),
          }
        case "confirmed":
        case "unconfirmed":
        case "kept":
        case "unkept":
          return {
            label: inLanguage(
              nameOf({ name: "title", ...change }).full,
              change.locale
            ),
            note: text(change.kind),
          }
        case "switch":
          return {
            label: nameOf(change).full,
            note: text(change.isOn ? "on" : "off"),
          }
        case "leftover":
          return {
            label: inLanguage(nameOf(change).full, change.locale),
            text: readable.textOf(change.value),
            note: text("takenOut"),
          }
        case "language":
          return {
            label: inLanguage(
              t("storefrontStudio.editor.languages.title"),
              change.locale
            ),
            note: text(change.isOn ? "on" : "off"),
          }
        case "blockLanguages":
          return {
            label: `${nameOf(change).full}, ${t("storefrontStudio.editor.blocks.languages.name")}`,
            note:
              shownText(change.block) ??
              t("storefrontStudio.editor.blocks.languages.everywhere"),
          }
        case "channels":
          return {
            label: nameOf({ name: "sales_channel_ids" }).full,
            note: text("changed"),
          }
        case "itemOrder":
          return { label: nameOf(change).full, note: text("reordered") }
        case "order":
          return { label: text("order"), note: text("changed") }
        case "added":
        case "removed":
          return { label: nameOf(change).full, note: text(change.kind) }
      }
    }
  )
}
