/** Fails the API tests when one of them passes only the second time. */
const { basename } = require("node:path")
const { judge } = require("../flaky")

module.exports = class FlakyReporter {
  flaky = []

  onTestFileResult(_test, { testFilePath, testResults }) {
    for (const { fullName, status, invocations } of testResults) {
      if (status === "passed" && invocations > 1) {
        this.flaky.push(`${basename(testFilePath)} › ${fullName}`)
      }
    }
  }

  onRunComplete() {
    const { text } = judge(this.flaky)
    if (text) {
      console.error(`\n${text}`)
    }
  }

  /** Jest asks for this after the run, and fails when there is one. */
  getLastError() {
    if (judge(this.flaky).isFailed) {
      return new Error("A test passed only the second time.")
    }
  }
}
