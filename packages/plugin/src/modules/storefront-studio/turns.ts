/**
 * How many changes that need the lock of one entry or one image may run at once
 * on a server. Each holds a connection to the database while it waits, and
 * whoever has the lock can need a second one, to write texts to Medusa.
 */
const MAX_AT_ONCE = 3

const turns = new Map<string, { running: number; waiting: (() => void)[] }>()

/**
 * Runs a change that needs the locks of these entries and images. The ones over
 * the limit wait without a connection. The turns are taken in sorted order, so
 * that two changes never wait for each other.
 */
export async function inTurn<Result>(
  ids: string[],
  run: () => Promise<Result>
): Promise<Result> {
  const taken: string[] = []
  try {
    for (const id of [...new Set(ids)].sort()) {
      await start(id)
      taken.push(id)
    }
    return await run()
  } finally {
    taken.forEach(end)
  }
}

async function start(id: string): Promise<void> {
  const turn = turns.get(id) ?? { running: 0, waiting: [] }
  turns.set(id, turn)
  if (turn.running < MAX_AT_ONCE) {
    turn.running++
  } else {
    // Whoever ends hands its place over, so `running` stays the same.
    await new Promise<void>((resolve) => turn.waiting.push(resolve))
  }
}

function end(id: string): void {
  const turn = turns.get(id)
  const next = turn?.waiting.shift()
  if (next) {
    next()
  } else if (turn && --turn.running === 0) {
    turns.delete(id)
  }
}

/** After this time, the next one no longer waits for one that hangs. */
const MAX_WAIT = 60 * 1000

let last: Promise<unknown> = Promise.resolve()

/**
 * Runs the changes that can write texts to Medusa, which takes a second connection to
 * the database, one after the other on each server: many at once could otherwise hold
 * every connection, and each would wait for its second one. `inTurn` goes inside it, or
 * those that wait here would hold the turns of an entry.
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
