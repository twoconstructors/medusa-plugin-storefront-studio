/** Fails the browser tests when one of them passes only the second time. */
import { basename } from "node:path"
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
} from "@playwright/test/reporter"
import { judge } from "../flaky"

export default class FlakyReporter implements Reporter {
  private suite?: Suite

  onBegin(_config: FullConfig, suite: Suite): void {
    this.suite = suite
  }

  async onEnd({
    status,
  }: FullResult): Promise<{ status: FullResult["status"] }> {
    const flaky = (this.suite?.allTests() ?? [])
      .filter((test) => test.outcome() === "flaky")
      .map(({ location, title }) => `${basename(location.file)} › ${title}`)
    const { text, isFailed } = judge(flaky)
    if (text) {
      console.error(`\n${text}`)
    }
    return { status: isFailed && status === "passed" ? "failed" : status }
  }

  /** It prints nothing else, so Playwright's own reporter stays. */
  printsToStdio(): boolean {
    return false
  }
}
