/** A test that passes only the second time is named, and fails the run. */
import { judge } from "../../../integration-tests/flaky"
import known from "../../../integration-tests/known-flaky.json"

const KNOWN = [{ test: "a.spec.ts › slow", why: "waits for npm", since: "2027-01-31" }]

describe("Flaky tests", () => {
  it("are nothing to say when there are none", () => {
    expect(judge([], KNOWN)).toEqual({ isFailed: false, text: "" })
  })

  it("fail the run by their names", () => {
    const { isFailed, text } = judge(["b.spec.ts › new", "a.spec.ts › slow"], KNOWN)
    expect(isFailed).toBe(true)
    expect(text).toContain("  a.spec.ts › slow (known: waits for npm)\n  b.spec.ts › new\n")
  })

  it("are only named when all are on the list", () => {
    const { isFailed, text } = judge(["a.spec.ts › slow"], KNOWN)
    expect(isFailed).toBe(false)
    expect(text).toContain("a.spec.ts › slow")
  })

  it("are on the list with a reason and a day, and are few", () => {
    for (const entry of known) {
      expect(entry).toEqual({
        test: expect.stringContaining(" › "),
        why: expect.stringMatching(/\S/),
        since: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      })
    }
    expect(known.length).toBeLessThanOrEqual(5)
  })
})
