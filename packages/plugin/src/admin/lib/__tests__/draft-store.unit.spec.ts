/// <reference types="jest" />
import type { ContentError, DraftContent } from "../../../definitions"
import { moved, withKey, type EditedBlock } from "../blocks"
import {
  blockFieldPath,
  DraftStore,
  SAVE_DELAY,
  type StoredDraft,
} from "../draft-store"

type Entry = { id: string; draft: StoredDraft }
type Answer = { entry: Entry } | { errors: ContentError[] }

const EMPTY: DraftContent = {
  title: "",
  slug: "",
  sales_channel_ids: null,
  fields: { seo_title: "", hide_from_search: false },
  translations: {},
  blocks: [],
}

const HIDDEN = {
  translations: { "de-DE": { is_enabled: false, slug: "x", fields: {} } },
  blocks: [
    { id: "b1", type: "hero", locales: null, fields: {}, translations: {} },
  ],
}

const refusedAt = (path: string): ContentError => ({
  path,
  code: "invalid_slug",
  message: `No ${path}`,
})

/** A store whose requests wait until the test answers them. */
function open(draft?: Partial<DraftContent>) {
  const requests: {
    content: DraftContent
    entry: Entry | undefined
    answer: (answer: Answer) => void
    fail: (error: unknown) => void
  }[] = []
  const store = new DraftStore<Entry>({
    entry: draft && { id: "e1", draft: { ...EMPTY, ...draft, revision: 1 } },
    empty: EMPTY,
    send: (content, entry) =>
      new Promise((answer, fail) => {
        requests.push({ content, entry, answer, fail })
      }),
  })
  /** Lets the answer arrive, and what follows from it happen. */
  const settle = () => jest.advanceTimersByTimeAsync(0)
  return {
    store,
    requests,
    pause: () => jest.advanceTimersByTimeAsync(SAVE_DELAY),
    /** Stores what was sent, as the server does. */
    accept: async (index: number, change: Partial<DraftContent> = {}) => {
      const { content, entry, answer } = requests[index]
      const revision = (entry?.draft.revision ?? 0) + 1
      answer({
        entry: { id: "e1", draft: { ...content, ...change, revision } },
      })
      await settle()
    },
    refuse: async (index: number, ...paths: string[]) => {
      requests[index].answer({ errors: paths.map(refusedAt) })
      await settle()
    },
    fail: async (index: number, error: unknown) => {
      requests[index].fail(error)
      await settle()
    },
  }
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe("DraftStore", () => {
  it("saves once, a pause after the last change", async () => {
    const { store, requests, accept } = open({ title: "A" })
    store.change({ title: "Ab" })
    await jest.advanceTimersByTimeAsync(SAVE_DELAY - 1)
    store.change({ title: "Abc" })
    await jest.advanceTimersByTimeAsync(SAVE_DELAY - 1)
    expect(requests).toHaveLength(0)
    expect(store.getState().progress).toBe("saving")

    await jest.advanceTimersByTimeAsync(1)
    expect(requests).toHaveLength(1)
    expect(requests[0].content.title).toBe("Abc")
    expect(requests[0].entry?.draft.revision).toBe(1)
    await accept(0)
    expect(store.getState().progress).toBe("saved")
    expect(store.isUnsaved()).toBe(false)
  })

  it("does not save a change that was undone", async () => {
    const { store, requests, pause } = open()
    store.change({ title: "A" })
    store.change({ title: "" })
    await pause()
    expect(requests).toHaveLength(0)
    expect(store.getState().progress).toBe("saved")
  })

  it("creates once, and saves then what was typed meanwhile", async () => {
    const { store, requests, pause, accept } = open()
    store.change({ title: "A" })
    await pause()
    store.change({ title: "Ab" })
    await pause()
    store.change({ slug: "ab" })
    await pause()
    expect(requests).toHaveLength(1)

    await accept(0)
    expect(requests).toHaveLength(2)
    expect(requests[1].entry?.id).toBe("e1")
    expect(requests[1].content).toMatchObject({ title: "Ab", slug: "ab" })
    await accept(1)
    expect(requests).toHaveLength(2)
    expect(store.getState().content).toMatchObject({ title: "Ab", slug: "ab" })
    expect(store.getState().progress).toBe("saved")
  })

  it("waits for a pause also after a slow save", async () => {
    const { store, requests, pause, accept } = open({ title: "A" })
    store.change({ title: "Ab" })
    await pause()
    store.change({ title: "Abc" })
    await accept(0)
    expect(requests).toHaveLength(1)
    expect(store.getState()).toMatchObject({
      content: { title: "Abc" },
      progress: "saving",
    })
    await pause()
    expect(requests).toHaveLength(2)
  })

  it("saves a change that was undone while it was on its way", async () => {
    const { store, requests, pause, accept } = open({ title: "A" })
    store.change({ title: "Ab" })
    await pause()
    store.change({ title: "A" })
    expect(store.isUnsaved()).toBe(true)
    await accept(0)
    expect(requests[1].content.title).toBe("A")
  })

  it("takes over what the server made of a value and of what is not shown", async () => {
    const { store, requests, pause, accept } = open({ ...HIDDEN, title: "A" })
    store.change({ title: "  ", "fields.seo_title": "S" })
    await pause()
    expect(requests[0].content).toEqual({
      ...EMPTY,
      ...HIDDEN,
      title: "  ",
      fields: { seo_title: "S", hide_from_search: false },
    })
    await accept(0, { title: "", translations: {} })
    expect(store.getState().content).toMatchObject({
      title: "",
      translations: {},
    })
    expect(requests).toHaveLength(1)
  })

  it("saves the rest without a refused value", async () => {
    const { store, requests, pause, accept, refuse } = open({ slug: "old" })
    store.change({ title: "New", slug: "No!" })
    await pause()
    await refuse(0, "slug")
    expect(requests[1].content).toMatchObject({ title: "New", slug: "old" })
    await accept(1)
    expect(store.getState()).toMatchObject({
      content: { title: "New", slug: "No!" },
      refused: { slug: refusedAt("slug") },
      progress: "incomplete",
    })
    expect(store.isUnsaved()).toBe(true)
    expect(await store.finish()).toBe(false)
    expect(requests).toHaveLength(2)

    // Another value is tried again.
    store.change({ slug: "new" })
    expect(store.getState().refused).toEqual({})
    await pause()
    expect(requests[2].content.slug).toBe("new")
    await accept(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("fails when what is refused cannot be left out", async () => {
    const { store, requests, pause, refuse } = open({ title: "A" })
    store.change({ title: "B" })
    await pause()
    await refuse(0, "")
    expect(requests).toHaveLength(1)
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failure: refusedAt(""),
      refused: {},
    })
  })

  it("keeps what could not be sent, and tries again", async () => {
    const { store, requests, pause, accept, fail } = open({ title: "A" })
    const error = new Error("offline")
    store.change({ title: "B" })
    await pause()
    await fail(0, error)
    expect(store.getState()).toMatchObject({
      content: { title: "B" },
      progress: "failed",
      failure: error,
    })
    const saved = store.save()
    expect(store.getState().progress).toBe("saving")
    await accept(1)
    await saved
    expect(requests).toHaveLength(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("finishes at once, with what is typed meanwhile", async () => {
    const { store, requests, accept } = open({ title: "A" })
    store.change({ title: "B" })
    const finished = store.finish()
    expect(requests).toHaveLength(1)
    store.change({ title: "C" })
    await accept(0)
    expect(requests[1].content.title).toBe("C")
    await accept(1)
    expect(await finished).toBe(true)
  })

  it("does not finish when a save fails", async () => {
    const { store, requests, fail } = open({ title: "A" })
    store.change({ title: "B" })
    const finished = store.finish()
    await fail(0, new Error("offline"))
    expect(await finished).toBe(false)
    expect(requests).toHaveLength(1)
  })
})

describe("DraftStore with blocks", () => {
  const hero = (heading: string, id?: string) => ({
    ...(id !== undefined && { id }),
    type: "hero",
    locales: null,
    fields: { heading, link: "" },
    translations: {},
  })
  /** As the server does: each new block gets an id. */
  const withIds = (content: DraftContent) => ({
    blocks: content.blocks.map((block, index) => ({
      ...block,
      id: block.id ?? `new${index}`,
      fields: { ...block.fields, link: block.fields.link ?? "" },
    })),
  })
  const headings = (blocks: { fields: object }[]) =>
    blocks.map(({ fields }) => (fields as { heading: string }).heading)
  const shown = (store: DraftStore<Entry>) => store.getState().content.blocks
  const add = (store: DraftStore<Entry>, block: EditedBlock) =>
    store.changeBlocks((blocks) => [...blocks, block])

  it("gives a new block its id, and keeps its key and what was typed meanwhile", async () => {
    const { store, requests, pause, accept } = open()
    const block = withKey(hero(""))
    add(store, block)
    await pause()
    expect(requests[0].content.blocks).toEqual([hero("")])
    store.change({ [blockFieldPath(block.key, "heading")]: "Typed" })
    await accept(0, withIds(requests[0].content))
    expect(shown(store)).toEqual([{ ...hero("Typed", "new0"), key: block.key }])

    await pause()
    expect(requests[1].content.blocks).toEqual([hero("Typed", "new0")])
    await accept(1)
    expect(store.getState().progress).toBe("saved")
    expect(requests).toHaveLength(2)
  })

  it("keeps the order, a new block and a removal from during a save", async () => {
    const { store, requests, pause, accept } = open({
      blocks: [hero("A", "a"), hero("B", "b"), hero("C", "c")],
    })
    const [a, , c] = shown(store)
    store.change({ title: "T" })
    await pause()
    store.changeBlocks((blocks) => moved(blocks, a.key, 1))
    store.changeBlocks((blocks) => blocks.filter(({ key }) => key !== c.key))
    add(store, withKey(hero("D")))
    await accept(0)
    expect(headings(shown(store))).toEqual(["B", "A", "D"])
    await pause()
    expect(requests[1].content.blocks).toEqual([
      hero("B", "b"),
      hero("A", "a"),
      hero("D"),
    ])
    await accept(1, withIds(requests[1].content))
    expect(requests).toHaveLength(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("removes a new block also when the save that stores it is under way", async () => {
    const { store, requests, pause, accept } = open({ title: "A" })
    const block = withKey(hero("New"))
    add(store, block)
    await pause()
    store.changeBlocks(() => [])
    expect(store.isUnsaved()).toBe(true)
    await accept(0, withIds(requests[0].content))
    expect(shown(store)).toEqual([])
    await pause()
    expect(requests[1].content.blocks).toEqual([])
  })

  it("does not save a move that was undone", async () => {
    const { store, requests, pause } = open({
      blocks: [hero("A", "a"), hero("B", "b")],
    })
    const [a] = shown(store)
    store.changeBlocks((blocks) => moved(blocks, a.key, 1))
    store.changeBlocks((blocks) => moved(blocks, a.key, -1))
    await pause()
    expect(requests).toHaveLength(0)
    expect(store.getState().progress).toBe("saved")
  })

  it("saves the rest without a block's refused value, by id and by position", async () => {
    const { store, requests, pause, accept, refuse } = open({
      blocks: [hero("A", "a")],
    })
    const [a] = shown(store)
    const added = withKey({ ...hero("B"), fields: { heading: "B", link: "no" } })
    store.change({
      [blockFieldPath(a.key, "heading")]: "Aa",
      [blockFieldPath(a.key, "link")]: "bad",
    })
    add(store, added)
    await pause()
    await refuse(0, "blocks.a.fields.link", "blocks.1.fields.link")
    expect(requests[1].content.blocks).toEqual([
      hero("Aa", "a"),
      { ...hero("B"), fields: { heading: "B", link: null } },
    ])
    await accept(1, withIds(requests[1].content))
    expect(shown(store)).toMatchObject([
      { id: "a", fields: { heading: "Aa", link: "bad" } },
      { id: "new1", fields: { heading: "B", link: "no" } },
    ])
    expect(store.getState().progress).toBe("incomplete")
    expect(Object.keys(store.getState().refused)).toEqual([
      blockFieldPath(a.key, "link"),
      blockFieldPath(added.key, "link"),
    ])

    // Without the blocks there is nothing left to refuse.
    store.changeBlocks(() => [])
    expect(store.getState().refused).toEqual({})
    await pause()
    await accept(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("fails when a block as a whole is refused", async () => {
    const { store, pause, refuse } = open()
    add(store, withKey(hero("A")))
    await pause()
    await refuse(0, "blocks.0.type")
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failure: refusedAt("blocks.0.type"),
    })
  })
})
