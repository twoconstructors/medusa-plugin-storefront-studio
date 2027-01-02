import type { Internals } from "../internals"
import { readRows_ } from "../live-rows"

describe("readRows_", () => {
  it("keeps what a store calls as the relations of a join table", async () => {
    const row = { id: "1", entry_id: "entry", category: "shipping", entry: "x" }
    const table = { list: async () => [{ ...row, updated_at: "now" }] }
    const internals = {
      live: new Map([
        ["Event", table],
        ["StorefrontStudioPostInCategory", table],
      ]),
      repository: { serialize: async (rows: unknown) => rows },
    } as unknown as Internals

    const rows = await readRows_(
      internals,
      [...internals.live.keys()],
      ["entry"],
      {}
    )

    expect(rows.get("entry")).toEqual({
      Event: [row],
      StorefrontStudioPostInCategory: [{ id: "1", entry_id: "entry" }],
    })
  })
})
