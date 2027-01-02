import { FetchError } from "@medusajs/js-sdk"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import type {
  BlockDescription,
  ContentError,
  DefinitionDescription,
  DraftContent,
} from "../../../definitions"
import {
  RECORD_KEYS,
  type RecordIds,
  type RecordKind,
} from "../../../definitions/records"
import { toDay } from "../date-filter"
import { emptyContent } from "../texts/definitions"
import type {
  CreateEntry,
  PublishDraft,
  ReadEntry,
  ReadVersion,
  RestoreVersion,
  ScheduleDraft,
  SaveFailure,
  SendDraft,
  StoredDraft,
} from "../draft/draft-store"
import type { MedusaEdit } from "../draft/medusa-edits"
import { listPlacements } from "./placements"
import { definitionKeys, entryKeys, liveKeys, versionKeys } from "./query-keys"
import { deleteForSure, LISTED, OPENED, readFrom, SETTLED } from "./request"
import { deleteWithDetails, DetailedError, postWithDetails } from "./sdk"
import type { Refusal, Schedule, ScheduledTimes } from "../schedule"
import type { LanguageStatus } from "../draft/translation-status"
import { isRefusal } from "./errors"

/** The parts of a listed entry that the screens use. */
export type ListedEntry = RecordIds & {
  id: string
  type: string
  status: "draft" | "published" | "changed"
  /** When what is live goes offline. `null` for never. */
  ends_at: string | null
  end_refusal: Refusal | null
  scheduled: Schedule | null
  /** What visitors see. `null` when the entry is not live. */
  live: { title: string; slug: string } | null
  /** Where the entry is in use. A `null` channel is the default. */
  placements: { id: string; role: string; sales_channel_id: string | null }[]
  /** Of a category of posts, in a list: how many drafts are in it. */
  post_count?: number | null
  /** In a list: of the image that stands for it, such as the cover of a post. */
  image_url?: string | null
  draft: {
    title: string
    slug: string
    saved_at: string
    /** `null` for all sales channels. */
    sales_channel_ids: string[] | null
  }
}

/** Only a list has the status of the translations, for each language of the store. */
export type EntryInList = Omit<ListedEntry, "draft"> & {
  /**
   * And the number of items in the lists that the entry itself has, with those of its
   * own fields that the list of its type shows.
   */
  draft: ListedEntry["draft"] & { item_count: number | null; fields: Record<string, unknown> }
  translation_status: LanguageStatus[]
}

export type EntryList = { entries: EntryInList[]; count: number }

export const ENTRIES = "/admin/content/entries"

export const useEntries = (
  query: { type: string; offset: number; limit: number },
  { enabled }: { enabled: boolean }
) =>
  useQuery({
    ...LISTED,
    queryKey: entryKeys.list(query),
    queryFn: () => readFrom<EntryList>(ENTRIES, query),
    enabled,
  })

type Definitions = {
  content_types: DefinitionDescription[]
  block_types: BlockDescription[]
  /** Where a storefront shows menus, by the plugin's options. */
  menu_places: MenuPlace[]
}

export type MenuPlace = {
  /** What a storefront asks for. */
  role: string
  /** What to call it. */
  name: string
}

const loadDefinitions = () =>
  readFrom<Definitions>("/admin/content/definitions")

/** For the names of the content types, and the places of menus. */
export const useDefinitions = () =>
  useQuery({
    ...SETTLED,
    queryKey: definitionKeys.all,
    queryFn: loadDefinitions,
  })

/** An entry with its whole draft. */
export type Entry = Omit<ListedEntry, "draft"> & {
  /** When it was published last. `null` when it is not live. */
  published_at: string | null
  draft: ListedEntry["draft"] & StoredDraft
  medusa_edits: MedusaEdit[] | null
  /** The last one first. `null` when they could not be read. */
  old_addresses: OldAddress[] | null
}

/** One that a visitor is sent on from. The original's `locale` is `null`. */
export type OldAddress = {
  locale: string | null
  slug: string
  stopped_at: string
}

/** What an editor starts from. */
export type OpenedEntry = {
  definition: DefinitionDescription
  /**
   * The blocks that there are, in the order in which they are offered. One that is
   * switched off is only on the pages that have it already.
   */
  blockTypes: BlockDescription[]
  empty: DraftContent
  /** Missing for a new one. */
  entry: Entry | undefined
  /** Whether it is live, or ever was. */
  wasPublished: boolean
}

/** What the editor of a type starts from, with the entry that is loaded, if any. */
async function openEntry(
  type: string,
  loaded: Promise<LoadedEntry | undefined>
): Promise<OpenedEntry> {
  const [{ content_types, block_types }, opened] = await Promise.all([
    loadDefinitions(),
    loaded,
  ])
  const definition = content_types.find((definition) => definition.type === type)
  if (!definition) {
    throw new Error(`There is no content type "${type}".`)
  }
  if (opened && opened.entry.type !== type) {
    // An address that was changed by hand. Its form would fit nothing in it.
    throw new FetchError("Not found", "Not Found", 404)
  }
  return {
    definition,
    // Those from when the type had blocks are like blocks that are gone: they can
    // only be taken out.
    blockTypes: definition.has_blocks === false ? [] : block_types,
    empty: emptyContent(definition),
    entry: opened?.entry,
    wasPublished: opened?.wasPublished ?? false,
  }
}

const OPENED_ONCE = {
  ...OPENED,
  // The editor goes on from the answers to its saves, so what is loaded once
  // is never loaded again under it, nor kept for the next time.
  staleTime: Infinity,
  refetchOnReconnect: false,
} as const

/** An entry to edit, or without an id a new one of the type. */
export const useOpenedEntry = (type: string, id: string | undefined) =>
  useQuery({
    ...OPENED_ONCE,
    queryKey: entryKeys.detail(type, id),
    queryFn: () =>
      openEntry(type, id === undefined ? Promise.resolve(undefined) : loadEntry(id)),
  })

/** The content type of the site settings, and the role that says whose a set is. */
export const SETTINGS = "settings"

/**
 * The settings of one sales channel by their id, or without one those of all channels
 * that have none of their own. Until the first change there are no such default ones,
 * and looking at them stores nothing.
 */
export const useOpenedSettings = (id: string | undefined) =>
  useQuery({
    ...OPENED_ONCE,
    // Without an id, those of all channels and not new ones, as above.
    queryKey: entryKeys.detail("opened-settings", id),
    queryFn: () =>
      openEntry(
        SETTINGS,
        id === undefined ? loadDefaultSettings() : loadEntry(id)
      ),
  })

async function loadDefaultSettings(): Promise<LoadedEntry | undefined> {
  const placements = await listPlacements(SETTINGS)
  const own = placements.find(
    ({ sales_channel_id }) => sales_channel_id === null
  )
  return own && loadEntry(own.entry_id)
}

const pathOf = (id: string) => `${ENTRIES}/${encodeURIComponent(id)}`

/** An entry as it is stored now, and whether it is live or ever was. */
export type LoadedEntry = { entry: Entry; wasPublished: boolean }

export async function loadEntry(id: string): Promise<LoadedEntry> {
  const [{ entry }, { count }] = await Promise.all([
    readFrom<{ entry: Entry }>(pathOf(id)),
    loadVersions(id, { limit: 1 }),
  ])
  return { entry, wasPublished: count > 0 }
}

/** A published version, as a list has it. */
export type VersionInList = {
  number: number
  /** Of the draft that was published. */
  revision: number
  published_at: string
  /** `null` when it was no user, or one that is gone. */
  published_by: { id: string; name: string } | null
  /** The time that it was scheduled for. `null` when it was published by hand. */
  starts_at: string | null
}

/** A published version, as it was when it was published. */
export type PublishedVersion = VersionInList & DraftContent

const loadVersions = (
  id: string,
  query: { offset?: number; limit: number }
) =>
  readFrom<{ versions: VersionInList[]; count: number }>(
    `${pathOf(id)}/versions`,
    query
  )

async function loadVersion(
  id: string,
  number: number
): Promise<PublishedVersion> {
  const { version } = await readFrom<{ version: PublishedVersion }>(
    `${pathOf(id)}/versions/${number}`
  )
  return version
}

/**
 * The newest version, which is the one that is live when the entry is. `undefined`
 * when it was never published.
 */
export async function loadNewestVersion(
  id: string
): Promise<PublishedVersion | undefined> {
  const [newest] = (await loadVersions(id, { limit: 1 })).versions
  return newest && (await loadVersion(id, newest.number))
}

/** What visitors see of an entry that is live. */
export const useLiveVersion = (id: string, { enabled }: { enabled: boolean }) =>
  useQuery({
    ...OPENED,
    queryKey: liveKeys.detail("version", id),
    queryFn: async () => {
      const version = await loadNewestVersion(id)
      if (!version) {
        throw new Error("A live entry has a version.")
      }
      return version
    },
    enabled,
  })

/** How many versions of an entry are loaded at a time. */
const VERSIONS_PAGE = 20

/**
 * The versions of an entry, newest first and in pages, and whether the newest one is
 * live: it can have been taken offline since the editor was opened.
 */
export const useVersions = (id: string) =>
  useInfiniteQuery({
    ...OPENED,
    queryKey: versionKeys.list({ id }),
    queryFn: async ({ pageParam: offset }) => {
      const [page, opened] = await Promise.all([
        loadVersions(id, { offset, limit: VERSIONS_PAGE }),
        offset === 0
          ? readFrom<{ entry: Entry }>(pathOf(id))
          : undefined,
      ])
      return { ...page, isLive: opened != null && opened.entry.live !== null }
    },
    initialPageParam: 0,
    getNextPageParam: ({ versions, count }, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.versions.length, 0)
      return versions.length > 0 && loaded < count ? loaded : undefined
    },
    select: ({ pages }) => ({
      // A publish between two pages moves one of them to the next page.
      versions: [
        ...new Map(
          pages
            .flatMap(({ versions }) => versions)
            .map((version) => [version.number, version])
        ).values(),
      ],
      isLive: pages[0]?.isLive ?? false,
    }),
  })

/** Who published an entry last, where that can be told. */
export const useLastPublisher = (id: string, publishedAt: string | null) =>
  useQuery({
    ...SETTLED,
    // Another one after each publish.
    queryKey: versionKeys.detail(id, "last-publisher", publishedAt),
    queryFn: async () => {
      const { versions } = await loadVersions(id, { limit: 1 })
      return versions[0]?.published_by?.name ?? null
    },
    enabled: publishedAt !== null,
  }).data

/** A version, which never changes. */
export const useVersion = (id: string | undefined, number: number | undefined) =>
  useQuery({
    ...SETTLED,
    queryKey: versionKeys.detail(id, number),
    queryFn: () => loadVersion(id as string, number as number),
    enabled: id !== undefined && number !== undefined,
    staleTime: Infinity,
  })

/** Creates an entry of the type, or saves the draft of the one that is given. */
export const sendDraft =
  (type: string): SendDraft<Entry> =>
  (content, entry) =>
    entry
      ? sendChange<{ entry: Entry; warnings: ContentError[] }>(
          pathOf(entry.id),
          { revision: entry.draft.revision, ...content },
          true
        )
      : sendChange(ENTRIES, { type, ...content }, false)

/**
 * Creates the default settings, empty. It gives back those that are there when there
 * are some, so it can be repeated.
 */
export const createDefaultSettings: CreateEntry<Entry> = async () => {
  const result = await sendChange<{ entry: Entry }>(
    ENTRIES,
    { type: SETTINGS, sales_channel_id: null },
    false
  )
  // Nothing was typed into it, so no value can be refused.
  return "errors" in result
    ? { failure: { reason: "no_answer", mayBeStored: false } }
    : result
}

/** Saves the draft of the settings, which are created before. */
export const sendSettings = sendDraft(SETTINGS)

export const publishDraft: PublishDraft<Entry> = ({ id, draft }) =>
  sendChange(
    `${pathOf(id)}/publish`,
    {
      revision: draft.revision,
      // A post without a date gets the day where its editor is, not the server's.
      today: toDay(new Date()),
    },
    true
  )

export const scheduleDraft: ScheduleDraft<Entry> = ({ id, draft }, times) =>
  sendChange(
    `${pathOf(id)}/schedule`,
    { revision: draft.revision, ...times },
    true
  )

/** Another time for what is scheduled, which stays as it is. */
export const changeSchedule = (id: string, times: ScheduledTimes) =>
  postWithDetails<{ entry: Entry }>(`${pathOf(id)}/schedule`, times).then(
    ({ entry }) => entry
  )

export const cancelSchedule = (id: string) =>
  deleteWithDetails<{ parent: Entry }>(`${pathOf(id)}/schedule`).then(
    ({ parent }) => parent
  )

/** When what is live goes offline, `null` for never. */
export const changeEnd = (id: string, ends_at: string | null) =>
  postWithDetails<{ entry: Entry }>(`${pathOf(id)}/end`, { ends_at }).then(
    ({ entry }) => entry
  )

/**
 * Takes an entry offline at a time. What is scheduled to go live before that has an end
 * of its own, and gets this one too.
 */
export async function endAt(
  { id, scheduled }: Pick<Entry, "id" | "scheduled">,
  end: Date
): Promise<void> {
  const ends_at = end.toISOString()
  await changeEnd(id, ends_at)
  if (scheduled && !scheduled.refusal && new Date(scheduled.starts_at) < end) {
    const { starts_at } = scheduled
    await changeSchedule(id, { starts_at, ends_at, day: toDay(new Date(starts_at)) })
  }
}

export const restoreVersion: RestoreVersion<Entry> = ({ id, draft }, number) =>
  sendChange<{ entry: Entry; warnings: ContentError[] }>(
    `${pathOf(id)}/versions/${number}/restore`,
    { revision: draft.revision },
    true
  )

/** For when the answer to a restore was lost. */
export const readVersion: ReadVersion<Entry> = async ({ id }, number) => {
  try {
    return { content: await loadVersion(id, number) }
  } catch (error) {
    return { failure: toFailure(error, true) }
  }
}

/**
 * A token for a storefront to show the entry's draft with, or one published version,
 * for 15 minutes.
 */
export async function createPreviewToken(
  id: string,
  version?: number
): Promise<string> {
  const { token } = await postWithDetails<{ token: string }>(
    `${pathOf(id)}/preview-token`,
    { version }
  )
  return token
}

/** Sends a change to an entry, which `isStored` or is new. It never throws. */
async function sendChange<Answer extends { entry: Entry }>(
  path: string,
  body: object,
  isStored: boolean
): Promise<Answer | { errors: ContentError[] } | { failure: SaveFailure }> {
  const wasOffline = !navigator.onLine
  try {
    return await postWithDetails<Answer>(path, body)
  } catch (error) {
    const errors =
      error instanceof DetailedError && error.code === "invalid_content"
        ? (error.details.errors as ContentError[])
        : []
    if (errors.length > 0) {
      return { errors }
    }
    // What failed without a connection never reached the server. `fetch` throws
    // a `TypeError` then.
    const mayBeStored = !(wasOffline && error instanceof TypeError)
    return { failure: toFailure(error, isStored, mayBeStored) }
  }
}

/** The entry as it is stored now, for when the answer to a save was lost. */
export const readEntry: ReadEntry<Entry> = async ({ id }) => {
  try {
    return await readFrom<{ entry: Entry }>(pathOf(id))
  } catch (error) {
    return { failure: toFailure(error, true) }
  }
}

/** What a failed request says about an entry, which `isStored` or is new. */
export function toFailure(
  error: unknown,
  isStored: boolean,
  mayBeStored = false
): SaveFailure {
  if (!isRefusal(error)) {
    return { reason: "no_answer", mayBeStored }
  }
  if (error.status === 401) {
    return { reason: "signed_out" }
  }
  if (error.status === 404 && isStored) {
    return { reason: "deleted" }
  }
  if (error instanceof DetailedError && error.code === "revision_conflict") {
    const savedBy = error.details.saved_by as StoredDraft["saved_by"]
    return { reason: "conflict", savedBy: savedBy?.name ?? null }
  }
  return { reason: "refused", error }
}

/**
 * Creates the entry that describes a record of Medusa, with a first draft made from
 * Medusa's text. It gives back the one that is there when there is one, so it can be
 * repeated.
 */
export const createEntryFor = (kind: RecordKind, id: string) =>
  postWithDetails<{ entry: Entry }>(ENTRIES, {
    type: kind,
    [RECORD_KEYS[kind]]: id,
  })

export const duplicateEntry = (id: string) =>
  postWithDetails<{ entry: ListedEntry }>(`${ENTRIES}/${id}/duplicate`)

export const unpublishEntry = (id: string) =>
  postWithDetails(`${ENTRIES}/${id}/unpublish`)

export const deleteEntry = (id: string) =>
  deleteWithDetails(`${ENTRIES}/${id}`)

export const deleteForGood = ({ id }: Pick<Entry, "id">): Promise<void> =>
  deleteForSure(
    () => deleteEntry(id),
    () => readFrom(pathOf(id))
  )
