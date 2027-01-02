import {
  keepPreviousData,
  useQueryClient,
  type QueryKey,
  type UseQueryResult,
} from "@tanstack/react-query"
import { useState } from "react"
import { isMissing, isRefusal } from "./errors"
import { REQUEST_TIMEOUT, sdk } from "./sdk"

/** Reads from a route of ours. Medusa's have methods, which go through `inTime`. */
export const readFrom = <Answer>(
  path: string,
  query?: object,
  time = REQUEST_TIMEOUT
): Promise<Answer> =>
  sdk.client.fetch<Answer>(path, {
    query: query as Record<string, unknown>,
    signal: AbortSignal.timeout(time),
  })

/**
 * The answer to a request of Medusa's client whose methods take no signal, or an error
 * once that is late. The same one as `AbortSignal.timeout` gives.
 */
export async function inTime<Answer>(
  answer: Promise<Answer>,
  time = REQUEST_TIMEOUT
): Promise<Answer> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new DOMException("signal timed out", "TimeoutError")),
      time
    )
  })
  try {
    return await Promise.race([answer, late])
  } finally {
    clearTimeout(timer)
  }
}

/** All rows of a list that is read in pages. `read` gets how many there are already. */
export async function readAll<Row>(
  read: (offset: number) => Promise<{ rows: Row[]; count: number }>
): Promise<Row[]> {
  const all: Row[] = []
  for (;;) {
    const { rows, count } = await read(all.length)
    all.push(...rows)
    if (rows.length === 0 || all.length >= count) {
      return all
    }
  }
}

/** The most that one request of the content API gives. */
export const MOST_AT_ONCE = 100

/** Whether what `read` reads does not exist any more. Not when nobody can tell. */
export const isGone = (read: () => Promise<unknown>): Promise<boolean> =>
  read().then(() => false, isMissing)

/**
 * Deletes one for good. One that is gone already, or whose answer was lost, counts as
 * deleted too.
 */
export async function deleteForSure(
  remove: () => Promise<unknown>,
  read: () => Promise<unknown>
): Promise<void> {
  try {
    await remove()
  } catch (error) {
    if (!isMissing(error) && (isRefusal(error) || !(await isGone(read)))) {
      throw error
    }
  }
}

/**
 * Every query of ours takes one of the presets below. Without a connection, each has an error
 * now and not a wait until there is one, tries once more, and not at all when the server
 * said no. The time that a request may take is in `readFrom` and `inTime`.
 */
const SHARED = {
  networkMode: "always",
  retry: (count: number, error: Error) => !isRefusal(error) && count < 1,
} as const

/** What changes only when the server is started again. */
export const SETTLED = SHARED

/** What others can change while a screen shows it, also on Medusa's own screens. */
export const CURRENT = {
  ...SHARED,
  staleTime: 0,
  // `always` above would leave the error there when the connection is back.
  refetchOnReconnect: true,
} as const

/** The same for a list: while other filters load, `data` is the list before them. */
export const LISTED = { ...CURRENT, placeholderData: keepPreviousData } as const

/** One thing that is opened. Never what it was the last time. */
export const OPENED = { ...SHARED, staleTime: 0, gcTime: 0 } as const

/** How long a name is not read again, in milliseconds. */
const NAMED_FOR = 60_000

/** What to call what a form names. */
export const NAMED = { ...SHARED, staleTime: NAMED_FOR } as const

/**
 * The error of a query, also while it tries again, when TanStack Query forgets it
 * unless there is data. `of` says what the query is about, if that can change.
 */
export function useLastError(
  { error, isPending }: Pick<UseQueryResult, "error" | "isPending">,
  of = ""
): Error | null {
  const [last, setLast] = useState({ of, error })
  const isSame = last.of === of
  if (!isPending && !(isSame && last.error === error)) {
    setLast({ of, error })
  }
  if (!isPending) {
    return error
  }
  return isSame ? last.error : null
}

/** Loads again what a change has `touched`, and is done when the screen has it. */
export const useRefresh = (keys: readonly QueryKey[]) => {
  const client = useQueryClient()
  return () =>
    Promise.all(
      keys.map((queryKey) => client.invalidateQueries({ queryKey }))
    )
}
