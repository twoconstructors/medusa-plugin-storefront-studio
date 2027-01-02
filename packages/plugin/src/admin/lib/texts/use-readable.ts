import { createContext, use } from "react"
import { useTranslation } from "react-i18next"
import { isRecord } from "../../../definitions/is-record"
import type { EditedBlock, EditedItem } from "../draft/blocks"
import { labelFromName } from "./definitions"
import { useImageNames } from "../api/images"
import type { Language } from "../api/languages"
import { isEmptyValue } from "../draft/leftovers"
import { useLinkTargets } from "../api/link-targets"
import { plainTextOf } from "../draft/plain-rich-text"
import { useReferenceNames } from "../api/products"
import { isCollectionId, isImageId, isProductId, isTargetLink } from "../references"
import { toText } from "../draft/to-text"

/** The languages of the editor that is open. */
export const LanguagesContext = createContext<{
  /** The codes of those that can be chosen. */
  locales: string[]
  /** Whether it is known which they are. If not, there are no `locales`. */
  state: "loading" | "failed" | "known"
  /** The language of the original, if it is known. */
  original: Language | null
  /** Of a language by its code, also of one that the store does not have. */
  nameOf: (code: string) => string
}>({ locales: [], state: "loading", original: null, nameOf: (code) => code })

/** A text with what it is, such as the name of a field or of a language. */
export type Part = { label?: string; text: string }

type Owner = Pick<EditedBlock | EditedItem, "fields" | "translations">

/**
 * Reads values that no field has a control for, whatever kind of field they are
 * from, as texts that can be shown and copied. `values` are all that are read.
 */
export function useReadable(values: unknown[]) {
  const { t } = useTranslation()
  const { nameOf } = use(LanguagesContext)
  const texts = values.flatMap(textsIn)
  // No definition says any more what an id names, but its prefix does.
  const images = useImageNames(texts.filter(isImageId))
  const products = useReferenceNames("products", texts.filter(isProductId))
  const collections = useReferenceNames(
    "collection",
    texts.filter(isCollectionId)
  )

  const links = useLinkTargets(texts.filter(isTargetLink))

  const textOf = (value: unknown): string => {
    if (typeof value === "string") {
      if (isTargetLink(value)) {
        return links.textOf(value)
      }
      if (isImageId(value)) {
        return images.textOf(value)
      }
      if (isProductId(value)) {
        return products.textOf(value)
      }
      return isCollectionId(value)
        ? collections.textOf(value)
        : plainTextOf(value)
    }
    if (typeof value === "boolean") {
      return t(`storefrontStudio.editor.changes.${value ? "on" : "off"}`)
    }
    if (!Array.isArray(value)) {
      return toText(value)
    }
    return value.every(isRecord)
      ? (value as EditedItem[])
          .map((item) =>
            partsOf(item)
              .map(({ label, text }) => `${label}: ${text}`)
              .join("\n")
          )
          .join("\n\n")
      : value.map(textOf).join(", ")
  }

  /** All that a block or an item has, except what is empty. */
  const partsOf = ({ fields, translations }: Owner): Part[] => [
    ...Object.entries(fields)
      .filter(([, value]) => !isEmptyValue(value))
      .map(([name, value]) => ({
        label: labelFromName(name),
        text: textOf(value),
      })),
    ...Object.entries(translations).flatMap(([locale, own]) =>
      Object.entries(own)
        .filter(([, { value }]) => value.trim() !== "")
        .map(([name, { value }]) => ({
          label: `${labelFromName(name)} (${nameOf(locale)})`,
          text: textOf(value),
        }))
    ),
  ]

  return { textOf, partsOf }
}

/** Every text inside a value, at any depth. */
const textsIn = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : Array.isArray(value)
      ? value.flatMap(textsIn)
      : isRecord(value)
        ? Object.values(value).flatMap(textsIn)
        : []

/** The same as one text, to copy it. */
export const joinParts = (parts: Part[]): string =>
  parts
    .map(({ label, text }) => (label === undefined ? text : `${label}\n${text}`))
    .join("\n\n")
