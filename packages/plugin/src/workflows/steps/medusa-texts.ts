import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Draft, EntryWith } from "../../modules/storefront-studio/entries"
import { InvalidContentError } from "../../modules/storefront-studio/errors"
import {
  translatedRowIds,
  type PreviousLive,
} from "../../modules/storefront-studio/live"
import type { LiveChange } from "../../modules/storefront-studio/service"
import {
  compareTexts,
  editErrors,
  textIn,
  textRowIds,
  toEdit,
  type ComparedText,
  type MedusaEdit,
  type MedusaTexts,
  type TextChange,
  type TextSource,
  type TextState,
} from "../../modules/storefront-studio/texts"

/*
 * Medusa's Translation Module has what visitors read in other languages. It is
 * written after the plugin's own transaction, in one of its own, while the
 * entry's row is locked. That takes a second connection to the database. The alt
 * texts of images are in `image-texts.ts`.
 */

const serviceOf = (container: MedusaContainer) =>
  container.resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

/** After this time, the next one no longer waits for one that hangs. */
const MAX_WAIT = 60 * 1000

let last: Promise<unknown> = Promise.resolve()

/**
 * One after the other on each server: many publishes at once could otherwise
 * hold every connection, and each would wait for its second one. `inTurn` limits
 * the changes that wait for the lock of the entry that is being written.
 */
export function oneAtATime<Result>(
  run: () => Promise<Result>
): Promise<Result> {
  const result = last.then(run)
  last = last.then(
    () =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, MAX_WAIT)
        const end = () => {
          clearTimeout(timer)
          resolve()
        }
        result.then(end, end)
      })
  )
  return result
}

/**
 * The live texts of an entry that were edited in Medusa. Without those of fields
 * that are switched off there. `null` when Medusa's texts cannot be read: an
 * answer about a change that is saved must not fail for that.
 */
export async function findMedusaEdits(
  container: MedusaContainer,
  entry: EntryWith<Draft>
): Promise<MedusaEdit[] | null> {
  try {
    return (await findEdits(container, entry)).map(toEdit)
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `The texts of the entry "${entry.id}" that were edited in Medusa could not be read: ${messageOf(error)}`
      )
    return null
  }
}

/** The errors of publishing the draft: the edits that it has not settled. */
export async function findUnsettledEdits(
  container: MedusaContainer,
  entry: EntryWith<Draft>
) {
  const edits = await findEdits(container, entry)
  return editErrors(edits.filter(({ is_settled }) => !is_settled))
}

async function findEdits(
  container: MedusaContainer,
  { id, published_at, draft }: EntryWith<Draft>
): Promise<ComparedText[]> {
  if (published_at === null) {
    return []
  }
  const find = async (state: TextState) => {
    if (!state.live) {
      return []
    }
    const wanted: TextSource = { revision: draft.revision, content: draft }
    const medusa = await readMedusa(container, rowIds(state, wanted))
    return compareTexts(state, wanted, medusa.texts).filter(
      (text) => text.is_edited && medusa.isServed(text)
    )
  }
  const service = serviceOf(container)
  let edits = await find(await service.readTextState(id))
  if (edits.length > 0) {
    // They can be the texts of a publish that is writing them right now, so look
    // again when nobody is.
    const lock: LiveChange = { entry_id: id, changed_at: null, row_ids: [] }
    await oneAtATime(() =>
      service.changeTexts(lock, async (state) => {
        edits = await find(state)
        return false
      })
    )
  }
  return edits
}

/** What a step changed, so that it can be undone with the entry. */
export type WrittenTexts = { previous: PreviousLive; changes: TextChange[] }

/**
 * Writes the texts of a published entry to Medusa, unless it was published,
 * unpublished or deleted since: that change then takes care of them. Refuses to
 * overwrite an edit that the draft has not settled. `onChange` gets what is about
 * to be written, for the case that writing fails halfway.
 */
export async function writePublishedTexts(
  container: MedusaContainer,
  previous: PreviousLive,
  onChange: (changes: TextChange[]) => void
): Promise<WrittenTexts> {
  const wasLive = previous.live.published_at !== null
  let changes: TextChange[] = []
  const changedAt = await oneAtATime(() =>
    serviceOf(container).changeTexts(
      toLiveChange(previous),
      async (state, isCurrent) => {
        const { live } = state
        const publishes = live !== null && isCurrent
        const medusa = await readMedusa(
          container,
          publishes ? rowIds(state, live) : state.gone_ids,
          true
        )
        const compared = publishes ? compareTexts(state, live, medusa.texts) : []
        const unsettled = compared.filter(
          (text) => wasLive && text.is_edited && !text.is_settled
        )
        const refused = unsettled.filter(medusa.isServed)
        if (refused.length > 0) {
          throw new InvalidContentError(editErrors(refused))
        }
        changes = [
          ...changesTo(compared.filter((text) => !unsettled.includes(text))),
          ...removals(medusa.texts, state.gone_ids),
        ]
        onChange(changes)
        await writeMedusa(container, medusa.texts, changes, state.gone_ids)
        return publishes
      }
    )
  )
  return {
    previous: { ...previous, changed_at: changedAt ?? previous.changed_at },
    changes,
  }
}

/**
 * Removes the texts of an entry that went offline, also those edited in Medusa.
 * When it is live again, only those of rows that are not.
 */
export async function removeUnpublishedTexts(
  container: MedusaContainer,
  previous: PreviousLive,
  onChange: (changes: TextChange[]) => void
): Promise<void> {
  await oneAtATime(() =>
    serviceOf(container).changeTexts(toLiveChange(previous), async (state) => {
      onChange(await removeGoneTexts(container, state))
      return false
    })
  )
}

/**
 * Undoes a publish or an unpublish, with the texts that it changed in Medusa. An
 * edit made there since stays. Medusa's failure does not keep the page from
 * being put back; the log then names the entry.
 */
export async function undoLiveChange(
  container: MedusaContainer,
  { previous, changes }: WrittenTexts
): Promise<void> {
  await oneAtATime(() =>
    serviceOf(container).undoLiveChange(previous, async (state, isUndone) => {
      try {
        if (isUndone) {
          await putBack(container, changes, state.gone_ids)
        }
        return await writeMissedTexts(container, state)
      } catch (error) {
        logFailedUndo(container, previous.entry_id, error)
        return false
      }
    })
  )
}

/**
 * Deletes an entry with `remove`, and its texts in Medusa before it. If that
 * fails, they are put back, unless the entry was changed since.
 */
export async function deleteWithTexts<Result>(
  container: MedusaContainer,
  id: string,
  remove: (removeTexts: (state: TextState) => Promise<void>) => Promise<Result>
): Promise<Result> {
  let changedAt: TextState["changed_at"] = null
  let changes: TextChange[] = []
  try {
    return await oneAtATime(() =>
      remove(async (state) => {
        changedAt = state.changed_at
        const medusa = await readMedusa(container, state.gone_ids, true)
        changes = removals(medusa.texts, state.gone_ids)
        await writeMedusa(container, medusa.texts, [], state.gone_ids)
      })
    )
  } catch (error) {
    if (changes.length > 0) {
      const change = { entry_id: id, changed_at: changedAt, row_ids: [] }
      await oneAtATime(() =>
        serviceOf(container).changeTexts(change, async (_state, isCurrent) => {
          if (isCurrent) {
            await putBack(container, changes, [])
          }
          return false
        })
      ).catch((failure) => logFailedUndo(container, id, failure))
    }
    throw error
  }
}

function toLiveChange({ entry_id, changed_at, live }: PreviousLive): LiveChange {
  return { entry_id, changed_at, row_ids: translatedRowIds(entry_id, live) }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function logFailedUndo(
  container: MedusaContainer,
  id: string,
  error: unknown
): void {
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .error(
      `The translations of the entry "${id}" in Medusa may not be the ones that are live, because undoing a change failed: ${messageOf(error)}`
    )
}

/** All rows whose texts matter when `wanted` is published. */
function rowIds({ live, base, gone_ids }: TextState, wanted: TextSource) {
  return live
    ? [...textRowIds(live, base?.content, wanted.content), ...gone_ids]
    : gone_ids
}

/**
 * When two publishes overlap, the first leaves its texts to the second. If the
 * second is undone, they are still missing. An edit made in Medusa stays.
 */
async function writeMissedTexts(
  container: MedusaContainer,
  state: TextState
): Promise<boolean> {
  const { live, base } = state
  if (!live || base?.version_id === live.version_id) {
    return false
  }
  const { texts } = await readMedusa(container, rowIds(state, live), true)
  const changes = changesTo(
    compareTexts(state, live, texts).filter(
      (text) => !text.is_edited || text.is_settled
    )
  )
  await writeMedusa(container, texts, changes, [])
  return true
}

async function removeGoneTexts(
  container: MedusaContainer,
  { gone_ids }: TextState
): Promise<TextChange[]> {
  const { texts } = await readMedusa(container, gone_ids, true)
  await writeMedusa(container, texts, [], gone_ids)
  return removals(texts, gone_ids)
}

/** Puts back every text that is still the one that was written. */
export async function putBack(
  container: MedusaContainer,
  changes: TextChange[],
  goneIds: string[]
): Promise<void> {
  const ids = changes.map(({ reference_id }) => reference_id)
  const { texts } = await readMedusa(container, [...ids, ...goneIds], true)
  const rows = new Map(texts.map((row) => [rowKey(row), row]))
  const reversed = changes
    .filter(({ reference_id }) => !goneIds.includes(reference_id))
    .filter(
      (change) =>
        textIn(rows.get(changeKey(change)), change.field) === change.to
    )
    .map((change) => ({ ...change, from: change.to, to: change.from }))
  await writeMedusa(container, texts, reversed, goneIds)
}

/** What brings Medusa from the texts it has to the ones that are wanted. */
function changesTo(texts: ComparedText[]): TextChange[] {
  return texts
    .filter(({ is_kept, wanted, medusa }) => is_kept && wanted !== medusa)
    .map(({ reference, reference_id, locale, field, medusa, wanted }) => ({
      reference,
      reference_id,
      locale,
      field,
      from: medusa,
      to: wanted,
    }))
}

/** The change of deleting the texts of these rows. */
export function removals(
  texts: MedusaTexts[],
  goneIds: string[]
): TextChange[] {
  return texts
    .filter(({ reference_id }) => goneIds.includes(reference_id))
    .flatMap((row) =>
      Object.keys(row.translations).flatMap((field) => {
        const from = textIn(row, field)
        const { reference, reference_id, locale_code: locale } = row
        return from === ""
          ? []
          : [{ reference, reference_id, locale, field, from, to: "" }]
      })
    )
}

/**
 * The texts of these rows in every language. `isServed` tells whether a field is
 * switched on in Medusa's settings. Medusa's list leaves the texts of the others
 * out; `whole` includes them.
 */
export async function readMedusa(
  container: MedusaContainer,
  ids: string[],
  whole = false
): Promise<{
  texts: MedusaTexts[]
  isServed: (text: { reference: string; field: string }) => boolean
}> {
  const translations = container.resolve(Modules.TRANSLATION)
  const listed =
    ids.length > 0
      ? await translations.listTranslations({
          reference_id: [...new Set(ids)],
        })
      : []
  // An update without a change writes nothing, and returns the whole rows.
  const texts =
    whole && listed.length > 0
      ? await translations.updateTranslations(listed.map(({ id }) => ({ id })))
      : listed
  const served = await translations.getTranslatableFields()
  return {
    texts,
    isServed: ({ reference, field }) =>
      served[reference]?.includes(field) ?? false,
  }
}

/** `texts` is what Medusa has of the rows that change or are gone. */
export async function writeMedusa(
  container: MedusaContainer,
  texts: MedusaTexts[],
  changes: TextChange[],
  goneIds: string[]
): Promise<void> {
  const rows = new Map(texts.map((row) => [rowKey(row), row]))
  const byRow = new Map<string, TextChange[]>()
  for (const change of changes) {
    if (!goneIds.includes(change.reference_id)) {
      const key = changeKey(change)
      byRow.set(key, [...(byRow.get(key) ?? []), change])
    }
  }
  const added = []
  const updated = []
  for (const [key, rowChanges] of byRow) {
    const row = rows.get(key)
    const [first] = rowChanges
    const written = rowChanges.map(({ field, to }) => [field, to] as const)
    if (row) {
      updated.push({
        id: row.id,
        reference: row.reference,
        // The whole row, because Medusa counts the translated fields in it.
        translations: { ...row.translations, ...Object.fromEntries(written) },
      })
    } else if (first) {
      const { reference, reference_id, locale } = first
      added.push({
        reference,
        reference_id,
        locale_code: locale,
        translations: Object.fromEntries(written.filter(([, to]) => to !== "")),
      })
    }
  }
  const removed = texts.filter(({ reference_id }) =>
    goneIds.includes(reference_id)
  )

  const translations = container.resolve(Modules.TRANSLATION)
  if (added.length > 0) {
    await translations.createTranslations(added)
  }
  if (updated.length > 0) {
    await translations.updateTranslations(updated)
  }
  if (removed.length > 0) {
    await translations.deleteTranslations(removed.map(({ id }) => id))
  }
}

const rowKey = ({ reference_id, locale_code }: MedusaTexts) =>
  `${reference_id} ${locale_code}`

const changeKey = ({ reference_id, locale }: TextChange) =>
  `${reference_id} ${locale}`
