/// <reference types="jest" />
import { FIRST_RETRY_DELAY, SAVE_DELAY } from "../../../../definitions/pauses"
import type {
  ContentError,
  DraftContent,
  DraftItem,
} from "../../../../definitions"
import { settingsType } from "../../../../definitions/content-types/settings"
import { describeContentType } from "../../../../definitions/describe"
import { mapItems } from "../../../../definitions/items"
import { itemsOf, newItem, type EditedItem } from "../blocks"
import { changesOf, groupChanges, withoutAddedParts } from "../changes"
import { emptyContent, itemDefinition } from "../../texts/definitions"
import {
  itemFieldPath,
  itemPath,
  ownFieldPath,
  ownPath,
  translationPath,
  wholeAt,
} from "../draft-parts"
import {
  contentBeside,
  DraftStore,
  type SaveFailure,
  type StoredDraft,
} from "../draft-store"
import { placesOf } from "../places"
import { problemsOf } from "../problems"
import { isSameDraft } from "../same-draft"

type Entry = {
  id: string
  status: "draft" | "published" | "changed"
  draft: StoredDraft
  medusa_edits: []
}
type Answer = { entry: Entry } | { errors: ContentError[] } | { failure: SaveFailure }

const SETTINGS = describeContentType(settingsType)
const LINKS = "social_links"
const PATH = ownFieldPath(LINKS)
const LINK = itemDefinition(
  SETTINGS,
  SETTINGS.fields.find(({ name }) => name === LINKS)!
)
const EMPTY = emptyContent(SETTINGS)

const link = (id: string, network: string, link: string): DraftItem => ({
  id,
  fields: { network, link },
  translations: {},
})
const INSTAGRAM = link("l1", "instagram", "https://instagram.com/baltic")
const FACEBOOK = link("l2", "facebook", "https://facebook.com/baltic")

const withLinks = (...links: DraftItem[]): DraftContent => ({
  ...EMPTY,
  fields: { ...EMPTY.fields, [LINKS]: links },
})
const entryWith = (
  content: DraftContent,
  revision: number,
  savedBy?: string
): Entry => ({
  id: "e1",
  status: "draft",
  draft: {
    ...content,
    revision,
    saved_by: savedBy === undefined ? null : { id: "u1", name: savedBy },
  },
  medusa_edits: [],
})

/** A store that creates the settings first. Its requests wait for the test's answers. */
function open(stored?: DraftContent) {
  const creates: ((answer: { entry: Entry } | { failure: SaveFailure }) => void)[] =
    []
  const saves: {
    content: DraftContent
    entry: Entry | undefined
    answer: (answer: Answer) => void
  }[] = []
  const store = new DraftStore<Entry>({
    entry: stored && entryWith(stored, 1),
    empty: EMPTY,
    create: () => new Promise((answer) => creates.push(answer)),
    send: (content, entry) =>
      new Promise((answer) => saves.push({ content, entry, answer })),
    publish: () => new Promise(() => {}),
    restore: () => new Promise(() => {}),
    read: () => new Promise(() => {}),
    readVersion: () => new Promise(() => {}),
  })
  const settle = () => jest.advanceTimersByTimeAsync(0)
  let ids = 0
  return {
    store,
    creates,
    saves,
    pause: () => jest.advanceTimersByTimeAsync(SAVE_DELAY),
    create: async (answer: Parameters<(typeof creates)[0]>[0]) => {
      creates.at(-1)!(answer)
      await settle()
    },
    /** Stores what was sent last, with an id for each new link. */
    accept: async () => {
      const { content, entry, answer } = saves.at(-1)!
      answer({
        entry: entryWith(
          mapItems(content, (item) => ({ ...item, id: item.id ?? `new${++ids}` })),
          (entry?.draft.revision ?? 0) + 1
        ),
      })
      await settle()
    },
    refuse: async (...errors: ContentError[]) => {
      saves.at(-1)!.answer({ errors })
      await settle()
    },
  }
}

const linksIn = (store: DraftStore<Entry>): EditedItem[] =>
  itemsOf(store.getState().content, LINKS)
const addLink = (store: DraftStore<Entry>): string => {
  const item = newItem(LINK)
  store.changeItems(PATH, (items) => [...items, item], itemPath(PATH, item.key))
  return item.key
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe("settings that are not stored yet", () => {
  it("are created by the first change, and then saved", async () => {
    const { store, creates, saves, pause, create, accept } = open()
    await pause()
    expect(creates).toHaveLength(0)

    store.change({ "fields.site_name": "Baltic" }, true)
    await pause()
    expect(creates).toHaveLength(1)
    expect(saves).toHaveLength(0)

    await create({ entry: entryWith(EMPTY, 1) })
    expect(saves).toHaveLength(1)
    expect(saves[0].entry?.draft.revision).toBe(1)
    expect(saves[0].content.fields.site_name).toBe("Baltic")
    await accept()
    expect(store.getState()).toMatchObject({
      progress: "saved",
      content: { fields: { site_name: "Baltic" } },
    })

    store.change({ "fields.site_name": "Baltic Linen" }, true)
    await pause()
    expect(creates).toHaveLength(1)
    expect(saves).toHaveLength(2)
  })

  it("are not replaced when someone else began at the same time", async () => {
    const { store, saves, pause, create } = open()
    store.change({ "fields.site_name": "Mine" }, true)
    await pause()
    const theirs = { ...EMPTY, fields: { ...EMPTY.fields, site_name: "Theirs" } }
    await create({ entry: entryWith(theirs, 2, "Ada") })
    expect(saves).toHaveLength(0)
    expect(store.getState()).toMatchObject({
      failure: { reason: "conflict", savedBy: "Ada" },
      failed: "save",
      isBlocked: true,
      content: { fields: { site_name: "Mine" } },
    })

    store.replace(entryWith(theirs, 2, "Ada"))
    expect(store.getState().failure).toBeUndefined()
    expect(store.getState().content.fields.site_name).toBe("Theirs")
  })

  it("are created again when the answer was lost, without a question", async () => {
    const { store, creates, saves, pause, create } = open()
    const close = store.open()
    store.change({ "fields.site_name": "Baltic" }, true)
    await pause()
    await create({ failure: { reason: "no_answer", mayBeStored: true } })
    expect(store.getState().failure).toMatchObject({ reason: "no_answer" })
    expect(saves).toHaveLength(0)

    await jest.advanceTimersByTimeAsync(FIRST_RETRY_DELAY)
    expect(creates).toHaveLength(2)
    await create({ entry: entryWith(EMPTY, 1) })
    expect(saves).toHaveLength(1)
    close()
  })
})

describe("a list that the entry itself has", () => {
  it("has paths by its keys, also for the errors of the server", async () => {
    const { store, pause, refuse } = open(withLinks(INSTAGRAM))
    const [{ key }] = linksIn(store)
    const path = itemFieldPath(PATH, key, "link")
    const { content } = store.getState()
    expect(ownPath("fields.social_links.l1.fields.link", content)).toBe(path)
    expect(ownPath("fields.social_links.0.fields.link", content)).toBe(path)
    expect(wholeAt(itemPath(PATH, key))).toEqual({ item: { list: LINKS, key } })
    expect(wholeAt(PATH)).toBeUndefined()
    expect(wholeAt(path)).toBeUndefined()

    store.change({ [path]: "example" }, true)
    await pause()
    await refuse({
      path: "fields.social_links.l1.fields.link",
      code: "invalid_link",
      message: "No link",
    })
    expect(Object.keys(store.getState().refused)).toEqual([path])
  })

  it("keeps the ids of its items when it is changed, moved and undone", async () => {
    const { store, saves, pause, accept } = open(withLinks(INSTAGRAM))
    const key = addLink(store)
    store.change({ [itemFieldPath(PATH, key, "link")]: "https://x.com/a" }, true)
    await pause()
    const sent = saves[0].content.fields[LINKS] as DraftItem[]
    expect(sent.map(({ id }) => id)).toEqual(["l1", undefined])
    expect(sent.every((item) => !("key" in item))).toBe(true)
    await accept()
    expect(linksIn(store)[1]).toMatchObject({ key, id: "new1" })

    store.changeItems(
      PATH,
      (items) => items.filter((item) => item.key !== key),
      itemPath(PATH, key)
    )
    expect(linksIn(store)).toHaveLength(1)
    expect(store.undo()?.path).toBe(itemPath(PATH, key))
    expect(linksIn(store)[1]).toMatchObject({
      key,
      id: "new1",
      fields: { link: "https://x.com/a" },
    })
    // The address, and then the link itself.
    store.undo()
    store.undo()
    expect(linksIn(store)).toHaveLength(1)
    expect(store.getState().canUndo).toBe(false)
  })

  it("is the same draft whatever the ids of its new items are", () => {
    const sent = {
      ...EMPTY,
      fields: {
        ...EMPTY.fields,
        [LINKS]: [{ fields: INSTAGRAM.fields, translations: {} }],
      },
    }
    expect(isSameDraft(withLinks(INSTAGRAM), sent)).toBe(true)
    expect(isSameDraft(withLinks(FACEBOOK), sent)).toBe(false)
  })

  it("says which items were added, removed and changed, in one group", () => {
    const { store } = open(withLinks(INSTAGRAM, FACEBOOK))
    const before = store.getState().content
    const [first, second] = linksIn(store)
    store.change({ "fields.site_name": "Baltic" })
    const added = addLink(store)
    store.change({
      [itemFieldPath(PATH, added, "network")]: "x",
      [itemFieldPath(PATH, first.key, "link")]: "https://instagram.com/b",
    })
    store.changeItems(PATH, (items) =>
      items.filter(({ key }) => key !== second.key)
    )
    const changes = withoutAddedParts(
      changesOf(
        { content: store.getState().content, stored: before },
        SETTINGS,
        []
      )
    )
    expect(changes).toMatchObject([
      { kind: "field", field: { name: "site_name" }, text: "Baltic" },
      {
        kind: "field",
        field: { name: "link" },
        item: { key: first.key },
        text: "https://instagram.com/b",
      },
      { kind: "added", item: { key: added } },
      { kind: "removed", item: { key: second.key } },
    ])
    expect(groupChanges(changes).map((group) => group.length)).toEqual([1, 3])
  })

  it("matches the items of a published version by their ids", () => {
    const { store } = open(withLinks(INSTAGRAM, FACEBOOK))
    const { content } = store.getState()
    const [first, second] = linksIn(store)
    const live = contentBeside(withLinks(FACEBOOK, INSTAGRAM), content)
    expect(itemsOf(live, LINKS).map(({ key }) => key)).toEqual([
      second.key,
      first.key,
    ])
    expect(
      changesOf({ content, stored: live }, SETTINGS, []).map(({ kind }) => kind)
    ).toEqual(["itemOrder"])
  })

  it("has a place for itself and for each of its fields, without a title", () => {
    const { store } = open(withLinks(INSTAGRAM))
    const [{ key }] = linksIn(store)
    const paths = placesOf(store.getState().content, SETTINGS, []).map(
      ({ path }) => path
    )
    const at = paths.indexOf(PATH)
    expect(paths.slice(at, at + 3)).toEqual([
      PATH,
      itemFieldPath(PATH, key, "network"),
      itemFieldPath(PATH, key, "link"),
    ])
    expect(paths[0]).toBe("fields.site_name")
    expect(paths).not.toContain("title")
    expect(paths).not.toContain("slug")
  })

  it("leads from the errors of a publish to its fields, until they are solved", () => {
    const { store } = open(withLinks(INSTAGRAM, link("l2", "facebook", "")))
    const refused = store.getState().content
    const [, second] = linksIn(store)
    const path = itemFieldPath(PATH, second.key, "link")
    const unpublished = {
      content: refused,
      errors: [
        { path: "fields.social_links.l2.fields.link", code: "required" },
        { path: "fields.site_name", code: "required" },
      ].map((error) => ({ ...error, message: "Missing" }) as ContentError),
    }
    const pathsNow = () =>
      problemsOf(
        { content: store.getState().content, unpublished },
        SETTINGS,
        [],
        [],
        []
      ).map(({ place }) => place?.path)
    expect(pathsNow()).toEqual(["fields.site_name", path])
    store.change({ [path]: "https://facebook.com/baltic" }, true)
    expect(pathsNow()).toEqual(["fields.site_name"])
    store.changeItems(PATH, () => [])
    expect(pathsNow()).toEqual(["fields.site_name"])
  })

  it("has translations in its items", () => {
    const { store } = open(withLinks(INSTAGRAM))
    const [{ key }] = linksIn(store)
    const path = translationPath(itemFieldPath(PATH, key, "link"), "de-DE")
    store.translate(path, "https://instagram.com/baltic.de")
    expect(linksIn(store)[0].translations).toEqual({
      "de-DE": {
        link: {
          value: "https://instagram.com/baltic.de",
          original: INSTAGRAM.fields.link,
        },
      },
    })
    expect(
      changesOf(
        {
          content: store.getState().content,
          stored: store.getState().stored,
        },
        SETTINGS,
        []
      )
    ).toMatchObject([{ kind: "field", locale: "de-DE", item: { key } }])
  })
})
