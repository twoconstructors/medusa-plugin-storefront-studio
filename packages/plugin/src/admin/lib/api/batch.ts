import { postWithDetails, sdk } from "./sdk"
import { isMissing, isRefusal } from "../texts/use-error-text"

/** The most that the server takes in one request. */
export const MAX_BATCH = 10_000

/** How long a request for so many may take, in milliseconds. */
const BATCH_TIMEOUT = 120_000

/** How many are looked for to tell whether a delete was done. A page of a list. */
const LOOKED_FOR = 20

/**
 * The ids of all that a list finds, on any of its pages, as far as one request can
 * delete them. `path` is the list's route, and `key` what its answer calls them.
 */
export async function findIds(
  path: string,
  key: string,
  query: object
): Promise<string[]> {
  const answer = await sdk.client.fetch<Record<string, { id: string }[]>>(
    path,
    {
      query: { ...query, fields: "id", offset: 0, limit: MAX_BATCH },
      signal: AbortSignal.timeout(BATCH_TIMEOUT),
    }
  )
  return answer[key].map(({ id }) => id)
}

/**
 * Deletes them for good, all or none. When the answer is lost, it looks whether they
 * are gone before it says that it failed. `read` fails for one that is gone.
 */
export async function deleteBatch(
  path: string,
  ids: string[],
  read: (id: string) => Promise<unknown>
): Promise<void> {
  try {
    await postWithDetails(
      `${path}/batch`,
      { delete: ids },
      AbortSignal.timeout(BATCH_TIMEOUT)
    )
  } catch (error) {
    if (isRefusal(error)) {
      throw error
    }
    const areGone = await Promise.all(
      ids.slice(0, LOOKED_FOR).map((id) => read(id).then(() => false, isMissing))
    )
    if (areGone.includes(false)) {
      throw error
    }
  }
}
