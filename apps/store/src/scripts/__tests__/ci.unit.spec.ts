/** CI splits `pnpm gate` over several jobs. Nothing of it may get lost there. */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { parse } from "yaml"

type Step = {
  run?: string
  env?: Record<string, string>
  if?: string
  "continue-on-error"?: unknown
}
type Job = {
  steps: Step[]
  needs?: string[]
  strategy?: { matrix: Record<string, unknown[]> }
  if?: string
  "continue-on-error"?: unknown
}

const ROOT = join(__dirname, "../../../../..")
const read = (path: string) => readFileSync(join(ROOT, path), "utf8")

const scripts: Record<string, string> = JSON.parse(read("package.json")).scripts
const ci = parse(read(".github/workflows/ci.yml"))
const { gate, ...others }: { gate: Job } & Record<string, Job> = ci.jobs

const BROWSER_TESTS = "pnpm --filter store test:browser"

/** The commands behind one, with the root's scripts replaced by what they run. */
function expand(command: string): string[] {
  return command.split(/&&|\n/).flatMap((part) => {
    const [, name = "", args = ""] = /^pnpm (\S+)(.*)$/.exec(part.trim()) ?? []
    const script = scripts[name]
    return script ? expand(script + args) : [part.trim()]
  })
}

/** What always runs and can fail the job, once for each shard. */
function commandsOf(job: Job): string[] {
  const counts = (part: Job | Step) => !part.if && !part["continue-on-error"]
  if (!counts(job)) {
    return []
  }
  const shards = job.strategy?.matrix.shard ?? [undefined]
  const runs = job.steps.filter(counts).flatMap(({ run }) => run ?? [])
  return shards.flatMap((shard) =>
    runs.flatMap((run) =>
      expand(
        run
          .replace("${{ matrix.shard }}", String(shard))
          .replace("${{ strategy.job-total }}", String(shards.length))
          // Only on another version of Medusa. It runs the command that follows.
          .replace(/^\$ON_MEDUSA /, "")
      )
    )
  )
}

describe("CI", () => {
  const commands = Object.values(others).flatMap(commandsOf)

  it("runs every part of the gate", () => {
    const parts = expand("pnpm gate")
    expect(parts).toContain(BROWSER_TESTS)

    const ran = commands.map((command) => command.replace(/ --shard=\S+$/, ""))
    expect(parts.filter((part) => !ran.includes(part))).toEqual([])
  })

  it("runs every browser test in one of the shards", () => {
    const runs = commands.filter((command) => command.startsWith(BROWSER_TESTS))
    expect(runs).toEqual(
      runs.map((_, i) => `${BROWSER_TESTS} --shard=${i + 1}/${runs.length}`)
    )
    // Another key would multiply the jobs, and with them the job total.
    for (const { strategy } of Object.values(others)) {
      expect(Object.keys(strategy?.matrix ?? { shard: [] })).toEqual(["shard"])
    }
  })

  it("runs the whole gate on the newest Medusa each week", () => {
    expect(ci.on.schedule).toHaveLength(1)
    const runs = Object.values(others).flatMap(({ steps }) =>
      steps.flatMap(({ run }) => run ?? [])
    )
    const parts = ["pnpm check", "pnpm --filter store test", "pnpm test:browser"]
    for (const run of runs.filter((run) => parts.some((part) => run.includes(part)))) {
      expect(run).toMatch(/^\$ON_MEDUSA /)
    }
  })

  it("checks the packages as a store gets them", () => {
    expect(commands).toEqual(
      expect.arrayContaining([
        "node scripts/test-package.cjs",
        "node scripts/test-update.cjs",
      ])
    )
  })

  it("is green only when every other job passed", () => {
    expect([...gate.needs!].sort()).toEqual(Object.keys(others).sort())
    // Without it, a job that needs a failed one is skipped, which counts as passed.
    expect(gate.if).toBe("always()")
    expect(gate["continue-on-error"]).toBeUndefined()

    expect(gate.steps).toEqual([
      {
        env: { RESULTS: "${{ join(needs.*.result, ' ') }}" },
        run: expect.stringContaining('[ "$result" = success ] || exit 1'),
      },
    ])
  })
})
