import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, toSnakeCase } from "@medusajs/framework/utils"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import {
  imageNotFound,
  type ImageColumns,
  type ImageWithTranslations,
} from "../../modules/storefront-studio/images"
import { StorefrontStudioImage } from "../../modules/storefront-studio/models"
import {
  textIn,
  type MedusaTexts,
  type TextChange,
} from "../../modules/storefront-studio/texts"
import {
  messageOf,
  oneAtATime,
  putBack,
  readMedusa,
  removals,
  writeMedusa,
} from "./medusa-texts"

/*
 * The translations of an image's alt text are only in Medusa, and live at once.
 * They are written while the image's row is locked, which takes a second
 * connection to the database, so every change to an image waits for its turn
 * without a connection.
 */

const reference = toSnakeCase(StorefrontStudioImage.name)
const FIELD = "alt"

const serviceOf = (container: MedusaContainer) =>
  container.resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

/** What to change of an image. Only what is there is changed. */
export type ImageChanges = ImageColumns & {
  id: string
  /** By language code. An empty text removes the translation. */
  translations: Record<string, string>
  /** The languages that the answer has a text for. */
  locales: string[]
}

/** What a save changed, so that it can be undone. */
export type SavedImage = {
  id: string
  previous: ImageColumns
  saved: ImageColumns
  changes: TextChange[]
}

/** The alt text of an image in each of these languages, also when it is empty. */
export async function imageTranslations(
  container: MedusaContainer,
  id: string,
  locales: string[]
): Promise<Record<string, string>> {
  const { texts } = await readMedusa(container, [id], true)
  return byLocale(texts, locales)
}

/** Saves an image and its translations, or nothing of either. */
export async function saveImage(
  container: MedusaContainer,
  { id, translations, locales, ...columns }: ImageChanges
): Promise<{ image: ImageWithTranslations; undo: SavedImage }> {
  const undo: SavedImage = { id, previous: {}, saved: columns, changes: [] }
  let texts: Record<string, string> = {}
  const image = await withTexts(container, id, (onChange) =>
    serviceOf(container).changeImage(id, async ({ name, alt }) => {
      undo.previous = { name, alt }
      const medusa = await readMedusa(container, [id], true)
      const before = byLocale(medusa.texts, Object.keys(translations))
      undo.changes = Object.entries(translations)
        .map(([locale, to]) => ({
          reference,
          reference_id: id,
          locale,
          field: FIELD,
          from: before[locale],
          to,
        }))
        .filter(({ from, to }) => from !== to)
      onChange(undo.changes)
      await writeMedusa(container, medusa.texts, undo.changes, [])
      texts = { ...byLocale(medusa.texts, locales), ...translations }
      return columns
    })
  )
  if (!image) {
    throw imageNotFound(id)
  }
  return { image: { ...image, translations: texts }, undo }
}

/**
 * Undoes a save, but leaves what was changed since. Medusa's failure does not
 * keep the image itself from being put back.
 */
export async function undoSaveImage(
  container: MedusaContainer,
  { id, previous, saved, changes }: SavedImage
): Promise<void> {
  await oneAtATime(() =>
    serviceOf(container).changeImage(id, async (current) => {
      await putBackTexts(container, id, changes)
      return Object.fromEntries(
        (["name", "alt"] as const)
          .filter((column) => current[column] === saved[column])
          .map((column) => [column, previous[column]])
      )
    })
  )
}

/**
 * Deletes an image and its translations, or nothing of either. Its file is still
 * there, because a file cannot be put back: the answer is the file's id, or
 * `undefined` when there is no such image.
 */
export async function deleteImageWithTexts(
  container: MedusaContainer,
  id: string
): Promise<string | undefined> {
  return await withTexts(container, id, (onChange) =>
    serviceOf(container).deleteImage(id, async () => {
      const { texts } = await readMedusa(container, [id], true)
      onChange(removals(texts, [id]))
      await writeMedusa(container, texts, [], [id])
    })
  )
}

/**
 * Runs a change that writes to Medusa inside the plugin's transaction. When that
 * fails, what it wrote is put back. `onChange` takes it before it is written,
 * because writing can fail halfway.
 */
async function withTexts<Result>(
  container: MedusaContainer,
  id: string,
  run: (onChange: (changes: TextChange[]) => void) => Promise<Result>
): Promise<Result> {
  let changes: TextChange[] = []
  try {
    return await oneAtATime(() =>
      run((all) => {
        changes = all
      })
    )
  } catch (error) {
    if (changes.length > 0) {
      const undo = { id, previous: {}, saved: {}, changes }
      await undoSaveImage(container, undo).catch((failure) =>
        logFailedUndo(container, id, failure)
      )
    }
    throw error
  }
}

async function putBackTexts(
  container: MedusaContainer,
  id: string,
  changes: TextChange[]
): Promise<void> {
  if (changes.length === 0) {
    return
  }
  try {
    await putBack(container, changes, [])
  } catch (error) {
    logFailedUndo(container, id, error)
  }
}

function logFailedUndo(
  container: MedusaContainer,
  id: string,
  error: unknown
): void {
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .error(
      `The alt texts of the image "${id}" in Medusa may not be the ones from before, because undoing a change failed: ${messageOf(error)}`
    )
}

function byLocale(
  texts: MedusaTexts[],
  locales: string[]
): Record<string, string> {
  const rows = new Map(texts.map((row) => [row.locale_code, row]))
  return Object.fromEntries(
    locales.map((locale) => [locale, textIn(rows.get(locale), FIELD)])
  )
}
