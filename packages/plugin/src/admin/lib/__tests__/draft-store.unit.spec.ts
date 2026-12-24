/// <reference types="jest" />
import type { ContentError, DraftContent } from "../../../definitions"
import { DraftStore, SAVE_DELAY, type StoredDraft } from "../draft-store"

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
