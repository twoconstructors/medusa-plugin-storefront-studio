import { useEffect } from "react"
import type { DraftStore } from "../draft/draft-store"
import { isRefusal } from "./errors"
import { loadEntry, type Entry } from "./entries"
import { nextDueOf } from "../schedule"

/** How often it is asked whether what is due is done, in milliseconds. */
const ASK_AGAIN = 20_000

/** Once a time of the entry has come, asks what came of it until that is known. */
export function useScheduleNews(
  store: DraftStore<Entry>,
  entry: Entry | undefined
): void {
  const id = entry?.id
  const due = entry && nextDueOf(entry)
  useEffect(() => {
    if (id === undefined || due === undefined) {
      return
    }
    const timer = setInterval(() => {
      if (Date.now() > due && !store.isBusy()) {
        loadEntry(id).then(
          (loaded) => store.takeNews(loaded.entry),
          (error) => {
            // Such as of one that is deleted. Without a connection, or until someone
            // has signed in again, it is asked again.
            if (isRefusal(error) && error.status !== 401) {
              clearInterval(timer)
            }
          }
        )
      }
    }, ASK_AGAIN)
    return () => clearInterval(timer)
  }, [store, id, due])
}
