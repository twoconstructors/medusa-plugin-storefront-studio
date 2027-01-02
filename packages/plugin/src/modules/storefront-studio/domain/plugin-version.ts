import { PLUGIN_NAME } from "../../../constants"
import { isRecord } from "../../../definitions/is-record"

const LATEST = `https://registry.npmjs.org/${PLUGIN_NAME}/latest`
const DAY = 24 * 60 * 60 * 1000
/** Somebody waits for it. */
const TIMEOUT = 3_000

/** The one that is installed. The plugin finds its own package by its name. */
export const installedVersion = (): string =>
  // Not an `import`, or the build would copy the file.
  require(`${PLUGIN_NAME}/package.json`).version

/** What npm said last, and when. */
type Answer = { version: string; checkedAt: Date }

/**
 * Asks npm for the newest version of the plugin, at most once a day, also when there was
 * no answer. npm gets the name of the package and nothing about the store.
 */
export class UpdateCheck {
  private askedAt_: number | undefined
  private asking_: Promise<void> | undefined
  private answer_: Answer | null = null

  /** `null` when npm has never answered. */
  async latest(): Promise<Answer | null> {
    const now = Date.now()
    if (this.askedAt_ === undefined || now - this.askedAt_ >= DAY) {
      this.askedAt_ = now
      this.asking_ = this.ask()
    }
    // Who comes in the meantime waits for the same answer.
    await this.asking_
    return this.answer_
  }

  /** Never throws: without an answer, the one from before stays. */
  private async ask(): Promise<void> {
    try {
      const response = await fetch(LATEST, {
        signal: AbortSignal.timeout(TIMEOUT),
      })
      const body: unknown = response.ok ? await response.json() : null
      if (
        isRecord(body) &&
        typeof body.version === "string" &&
        VERSION.test(body.version)
      ) {
        this.answer_ = { version: body.version, checkedAt: new Date() }
      }
    } catch {
      // Such as a server that cannot reach npm.
    }
  }
}

/** Such as `0.3.0`, `1.0.0-beta.1` or, from a local build, `0.3.0+a1b2c3`. */
const VERSION = /^(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?(\+[\w.-]+)?$/

/**
 * Whether `version` comes after `other`. One before a release comes before it,
 * and two before the same release are not compared.
 */
export function isNewer(version: string, other: string): boolean {
  const one = VERSION.exec(version)
  const two = VERSION.exec(other)
  if (!one || !two) {
    return false
  }
  for (const part of [1, 2, 3]) {
    const difference = Number(one[part]) - Number(two[part])
    if (difference !== 0) {
      return difference > 0
    }
  }
  return one[4] === undefined && two[4] !== undefined
}
