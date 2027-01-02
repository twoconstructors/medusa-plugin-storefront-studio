/** @jest-environment ./jest.browser.js */
import { FetchError } from "@medusajs/js-sdk"
import { renderHook } from "@testing-library/react"
import type { DraftStore } from "../../draft/draft-store"
import { loadEntry, type Entry } from "../entries"
import { useScheduleNews } from "../use-schedule-news"

jest.mock("../entries", () => ({ loadEntry: jest.fn() }))
const load = jest.mocked(loadEntry)

const MINUTE = 60_000
const takeNews = jest.fn()
const store = {
  isBusy: () => false,
  takeNews,
} as unknown as DraftStore<Entry>

/** Live, and due to go offline a second ago. */
const entry = () =>
  ({
    id: "page_1",
    status: "published",
    ends_at: new Date(Date.now() - 1000).toISOString(),
    end_refusal: null,
    scheduled: null,
  }) as unknown as Entry

beforeEach(() => {
  jest.useFakeTimers()
  load.mockReset()
  takeNews.mockReset()
})
afterEach(() => jest.useRealTimers())

it("tells the editor what came of a time that is past", async () => {
  const loaded = { entry: { id: "page_1" } } as Awaited<
    ReturnType<typeof loadEntry>
  >
  load.mockResolvedValue(loaded)
  renderHook(() => useScheduleNews(store, entry()))
  await jest.advanceTimersByTimeAsync(20_000)
  expect(takeNews).toHaveBeenCalledWith(loaded.entry)
})

it.each([403, 404])("does not ask again after a %i", async (status) => {
  load.mockRejectedValue(new FetchError("No", "", status))
  const opened = entry()
  const { rerender } = renderHook(
    ({ opened }) => useScheduleNews(store, opened),
    { initialProps: { opened } }
  )
  await jest.advanceTimersByTimeAsync(5 * MINUTE)
  rerender({ opened: { ...opened, title: "Other" } as Entry })
  expect(load).toHaveBeenCalledTimes(1)
})

it.each([
  ["a login that has run out", new FetchError("No", "", 401)],
  ["too many requests", new FetchError("No", "", 429)],
  ["a lost connection", new TypeError("Failed to fetch")],
])("goes on after %s", async (_, error) => {
  load.mockRejectedValue(error)
  const { unmount } = renderHook(() => useScheduleNews(store, entry()))
  await jest.advanceTimersByTimeAsync(MINUTE)
  expect(load).toHaveBeenCalledTimes(3)
  unmount()
  await jest.advanceTimersByTimeAsync(MINUTE)
  expect(load).toHaveBeenCalledTimes(3)
})
