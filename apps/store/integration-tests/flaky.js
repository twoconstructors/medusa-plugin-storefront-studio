/**
 * What the gate says about a test that passes only the second time. Such a test is
 * flaky, or what it tests is, and both hide a fault sooner or later. So it is named,
 * and the run fails, unless it is in `known-flaky.json`, with the reason and the day
 * it was put there: `{ "test": "<as it is named>", "why": "…", "since": "2027-01-31" }`.
 */
const known = require("./known-flaky.json")

/** What to print about these tests, and whether the run fails because of them. */
function judge(tests, list = known) {
  const names = [...new Set(tests)].sort()
  const reasonOf = (name) => list.find(({ test }) => test === name)?.why
  const lines = names.map((name) =>
    reasonOf(name) ? `  ${name} (known: ${reasonOf(name)})` : `  ${name}`
  )
  const isFailed = names.some((name) => !reasonOf(name))
  return {
    isFailed,
    text: names.length
      ? [
          `Passed only the second time: ${names.length}`,
          ...lines,
          ...(isFailed
            ? ["Repair them, or put them in integration-tests/known-flaky.json."]
            : []),
        ].join("\n")
      : "",
  }
}

module.exports = { judge }
