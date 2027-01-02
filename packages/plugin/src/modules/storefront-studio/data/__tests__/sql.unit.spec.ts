import type { Context } from "@medusajs/framework/types"
import { lockKeys, readLocked, textArray } from "../sql"

/** A connection to the database, as Medusa gives it to a method. */
const contextOf = (isInTransaction: boolean) => {
  const execute = jest.fn(async () => [{ id: "a" }])
  const manager = { execute, isInTransaction: () => isInTransaction }
  return {
    execute,
    context: {
      manager,
      ...(isInTransaction && { transactionManager: manager }),
    } as unknown as Context,
  }
}

describe("readLocked", () => {
  it("locks inside a transaction", async () => {
    const { context } = contextOf(true)

    expect(await readLocked("select … for update", [], context)).toEqual([
      { id: "a" },
    ])
  })

  it("fails outside one, before it asks the database", async () => {
    const { context, execute } = contextOf(false)

    for (const run of [
      () => readLocked("select … for update", [], context),
      () => lockKeys(["a"], context),
      // One that is over.
      () =>
        readLocked("select … for update", [], {
          transactionManager: context.manager,
        }),
    ]) {
      await expect(run()).rejects.toThrow("outside a transaction")
    }
    expect(execute).not.toHaveBeenCalled()
  })
})

describe("textArray", () => {
  it.each([
    [[], "{}"],
    [["a", ""], '{"a",""}'],
    [
      ["a,b", 'a"b', "a\\b", "{null}", "null"],
      '{"a,b","a\\"b","a\\\\b","{null}","null"}',
    ],
  ])("writes %j as PostgreSQL reads it", (texts, expected) => {
    expect(textArray(texts)).toBe(expected)
  })
})
