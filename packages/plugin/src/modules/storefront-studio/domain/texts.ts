import { normalizeLocale, toSnakeCase } from "@medusajs/framework/utils"
import {
  blockTypes,
  contentTypes,
  isLocaleCode,
  isTranslatable,
  itemsIn,
  listNamed,
  plainText,
  type ContentError,
  type Definition,
  type StoredBlock,
  type StoredContent,
  type TranslatedFields,
} from "../../../definitions"
import { StorefrontStudioEntry } from "../models"

/** The translated content of a version or a draft, with the revision it has. */
export type TextSource = { revision: number; content: StoredContent }

/** What decides which texts Medusa should have of an entry. */
export type TextState = {
  /** The `updated_at` of the entry's row. `null` when it was deleted. */
  changed_at: Date | string | null
  /** `null` when the entry is not live. */
  live:
    | (TextSource & {
        id: string
        type: string
        version_id: string
        /** The id of the row with the type's own fields, if it has a definition. */
        type_row_id: string | undefined
      })
    | null
  /**
   * The version whose texts Medusa has. Not the live one while a publish is on
   * its way. `null` when Medusa was given none since the entry went live.
   */
  base: (TextSource & { version_id: string }) | null
  /** Rows that a change took away. Nobody needs their translations any more. */
  gone_ids: string[]
}

/** A row in Medusa's Translation Module: the texts of one row in one language. */
export type MedusaTexts = {
  id: string
  reference: string
  reference_id: string
  locale_code: string
  translations: Record<string, unknown>
}

/** A text in Medusa, by the row and the field that it translates. */
type TextKey = {
  reference: string
  reference_id: string
  locale: string
  field: string
}

/** A text that was written to Medusa. An empty one stands for none. */
export type TextChange = TextKey & { from: string; to: string }

/** A live text that was edited in Medusa. An empty one stands for none. */
export type MedusaEdit = {
  /** Where a draft has this translation. */
  path: string
  locale: string
  published: string
  medusa: string
}

export type ComparedText = TextKey &
  MedusaEdit & {
    /** What the draft has. */
    wanted: string
    /** Whether the draft still has the block. */
    is_kept: boolean
    is_edited: boolean
    /** The draft has seen the edit, or removes the whole block. */
    is_settled: boolean
  }

/** A live row that can be translated, with the translations of its fields. */
type TextRow = {
  reference: string
  id: string
  fields: string[]
  translations: Record<string, TranslatedFields>
  pathOf(locale: string, field: string): string
  /** The text as a draft would keep it. */
  normalize(field: string, text: string): string | undefined
}

/**
 * Compares, for each field in each language, what was published, what Medusa has
 * now and what `wanted` has.
 */
export function compareTexts(
  { live, base }: Pick<TextState, "live" | "base">,
  wanted: TextSource,
  stored: MedusaTexts[]
): ComparedText[] {
  if (!live) {
    return []
  }
  const before = rowsById(live, base?.content)
  const after = rowsById(live, wanted.content)
  // What it was meant to overwrite is gone once the revision is live.
  const usesReplaces = base?.revision !== wanted.revision

  return [...new Map([...before, ...after]).values()].flatMap((row) => {
    const { reference, id: reference_id } = row
    const inMedusa = new Map(
      stored
        .filter((texts) => texts.reference_id === reference_id)
        .filter(({ locale_code }) => isDraftLocale(locale_code))
        .map((texts) => [texts.locale_code, texts])
    )
    const published = before.get(reference_id)?.translations ?? {}
    const kept = after.get(reference_id)
    const locales = new Set([
      ...Object.keys(published),
      ...Object.keys(kept?.translations ?? {}),
      ...inMedusa.keys(),
    ])
    return [...locales].flatMap((locale) =>
      row.fields.map((field): ComparedText => {
        const translation = kept?.translations[locale]?.[field]
        const value = translation?.value ?? ""
        const medusa = textIn(inMedusa.get(locale), field)
        const publishedText = published[locale]?.[field]?.value ?? ""
        return {
          reference,
          reference_id,
          locale,
          field,
          path: row.pathOf(locale, field),
          published: publishedText,
          medusa,
          wanted: value,
          is_kept: kept !== undefined,
          is_edited: medusa !== publishedText,
          is_settled:
            !kept ||
            value === medusa ||
            value === row.normalize(field, medusa) ||
            (usesReplaces && translation?.replaces === medusa),
        }
      })
    )
  })
}

type LiveIds = Pick<
  NonNullable<TextState["live"]>,
  "id" | "type" | "type_row_id"
>

/** The ids of the rows whose texts belong to this content. */
export function textRowIds(
  live: LiveIds,
  ...contents: (StoredContent | undefined)[]
): string[] {
  return [
    ...new Set(contents.flatMap((content) => [...rowsById(live, content).keys()])),
  ]
}

export function toEdit(text: ComparedText): MedusaEdit {
  const { path, locale, published, medusa } = text
  return { path, locale, published, medusa }
}

/** The errors of a publish that would overwrite these edits. */
export function editErrors(texts: ComparedText[]): ContentError[] {
  return texts.map(({ path }) => ({
    path,
    code: "changed_in_medusa",
    message:
      "This text was changed in Medusa's translations since it was published. Choose which of the two to keep.",
  }))
}

/** `""` for a text that is missing. */
export function textIn(texts: MedusaTexts | undefined, field: string): string {
  const text = texts?.translations[field]
  return typeof text === "string" ? text : ""
}

/** Medusa accepts any code. A draft cannot have a text in every one of them. */
function isDraftLocale(code: string): boolean {
  return isLocaleCode(code) && normalizeLocale(code) === code
}

function rowsById(
  { id, type, type_row_id }: LiveIds,
  content: StoredContent | undefined
): Map<string, TextRow> {
  if (!content) {
    return new Map()
  }
  const { fields, translations = {}, blocks } = content
  const typeDefinition = contentTypes.get(type)
  const rows: TextRow[] = [
    {
      reference: toSnakeCase(StorefrontStudioEntry.name),
      id,
      // Without one of its own, a text that someone gives it in Medusa's screen
      // is not an edit: no draft could settle it.
      fields: typeDefinition?.isAddressed === false ? [] : ["title"],
      translations: mapLocales(
        translations,
        ({ title }): TranslatedFields => (title ? { title } : {})
      ),
      pathOf: (locale) => `translations.${locale}.title`,
      normalize: (_field, text) => {
        const parsed = plainText(text)
        return "value" in parsed ? parsed.value : undefined
      },
    },
  ]
  /** For a block or an item. Every stored one has an id. */
  const add = (
    definition: Pick<Definition, "model" | "fields">,
    path: string,
    { id: rowId, translations: its }: Pick<StoredBlock, "id" | "translations">
  ) => {
    if (rowId !== undefined) {
      rows.push({
        ...describe(definition),
        id: rowId,
        translations: its ?? {},
        pathOf: (locale, field) => `${path}.translations.${locale}.${field}`,
      })
    }
  }
  const addItems = (
    definition: Definition,
    owner: Pick<StoredContent, "fields">,
    ownerPath: string
  ) => {
    for (const { list, item, path } of itemsIn(owner, ownerPath)) {
      const field = listNamed(definition, list)
      if (field) {
        add(field, path, item)
      }
    }
  }
  if (typeDefinition && type_row_id !== undefined) {
    rows.push({
      ...describe(typeDefinition),
      id: type_row_id,
      translations: mapLocales(translations, (own) => own.fields),
      pathOf: (locale, field) => `translations.${locale}.fields.${field}`,
    })
    addItems(typeDefinition, { fields }, "")
  }
  for (const block of blocks) {
    const definition = blockTypes.get(block.type)
    // One of a type that is gone has no row.
    if (!definition) {
      continue
    }
    const blockPath = `blocks.${block.id}`
    add(definition, blockPath, block)
    addItems(definition, block, blockPath)
  }
  return new Map(rows.map((row) => [row.id, row]))
}

function describe({
  model,
  fields,
}: Pick<Definition, "model" | "fields">): Pick<
  TextRow,
  "reference" | "fields" | "normalize"
> {
  return {
    reference: toSnakeCase(model),
    fields: Object.keys(fields).filter((name) => isTranslatable(model, name)),
    normalize: (name, text) => {
      const field = fields[name]
      const parsed =
        field && field.kind !== "list" ? field.parse(text) : undefined
      return parsed && "value" in parsed ? String(parsed.value) : undefined
    },
  }
}

function mapLocales<Translation>(
  translations: Record<string, Translation>,
  fieldsOf: (translation: Translation) => TranslatedFields
): Record<string, TranslatedFields> {
  return Object.fromEntries(
    Object.entries(translations).map(([locale, translation]) => [
      locale,
      fieldsOf(translation),
    ])
  )
}
