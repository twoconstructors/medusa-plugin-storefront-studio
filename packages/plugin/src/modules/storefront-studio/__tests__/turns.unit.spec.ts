import { inTurn, oneAtATime } from "../turns"

/** A change that ends when `end` is called. */
const change = (log: string[], name: string) => {
  let end = (_error?: Error) => {}
  const done = new Promise<void>((resolve, reject) => {
    end = (error) => (error ? reject(error) : resolve())
  })
  return {
    end: (error?: Error) => end(error),
    run: async () => {
      log.push(name)
      await done
    },
  }
}

const settle = async () => {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve()
  }
}

describe("inTurn", () => {
  it("runs three changes of one entry at once, and the next when one ends", async () => {
    const log: string[] = []
    const changes = ["a", "b", "c", "d"].map((name) => change(log, name))
    const all = changes.map(({ run }) => inTurn(["entry"], run))
    const other = change(log, "other")
    const others = inTurn(["another entry"], other.run)
    await settle()
    expect(log).toEqual(["a", "b", "c", "other"])

    changes[1]!.end(new Error("It failed"))
    await settle()
    expect(log).toEqual(["a", "b", "c", "other", "d"])

    ;[...changes, other].forEach(({ end }) => end())
    await Promise.allSettled([...all, others])
  })
})

describe("oneAtATime", () => {
  it("runs one change after the other, also after one that fails", async () => {
    const log: string[] = []
    const changes = ["a", "b", "c"].map((name) => change(log, name))
    const all = changes.map(({ run }) => oneAtATime(run))
    await settle()
    expect(log).toEqual(["a"])

    changes[0]!.end(new Error("It failed"))
    await expect(all[0]).rejects.toThrow("It failed")
    await settle()
    expect(log).toEqual(["a", "b"])

    changes[1]!.end()
    await settle()
    expect(log).toEqual(["a", "b", "c"])
    changes[2]!.end()
    await Promise.allSettled(all)
  })

  it("does not wait for longer than a minute for one that hangs", async () => {
    jest.useFakeTimers()
    try {
      const log: string[] = []
      const [hangs, next] = ["hangs", "next"].map((name) => change(log, name))
      void oneAtATime(hangs!.run)
      const last = oneAtATime(next!.run)
      await jest.advanceTimersByTimeAsync(59_000)
      expect(log).toEqual(["hangs"])
      await jest.advanceTimersByTimeAsync(1_000)
      expect(log).toEqual(["hangs", "next"])
      next!.end()
      await last
    } finally {
      jest.useRealTimers()
    }
  })
})
