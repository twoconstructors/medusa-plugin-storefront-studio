/**
 * How many changes to one entry may wait for its lock at once on a server. Each
 * holds a connection to the database while it waits, and whoever has the lock
 * can need a second one, to write the entry's texts to Medusa.
 */
const MAX_PER_ENTRY = 3

const turns = new Map<string, { running: number; waiting: (() => void)[] }>()

/** Runs a change to an entry. The ones over the limit wait without a connection. */
export async function inTurn<Result>(
  entryId: string,
  run: () => Promise<Result>
): Promise<Result> {
  const turn = turns.get(entryId) ?? { running: 0, waiting: [] }
  turns.set(entryId, turn)
  if (turn.running < MAX_PER_ENTRY) {
    turn.running++
  } else {
    // Whoever ends hands its place over, so `running` stays the same.
    await new Promise<void>((resolve) => turn.waiting.push(resolve))
  }
  try {
    return await run()
  } finally {
    const next = turn.waiting.shift()
    if (next) {
      next()
    } else if (--turn.running === 0) {
      turns.delete(entryId)
    }
  }
}
