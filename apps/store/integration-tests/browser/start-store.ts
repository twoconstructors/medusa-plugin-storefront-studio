/**
 * Runs before the browser tests: starts the store's production build, with a
 * database and a port of its own, and gives back what stops and removes both.
 */
import { spawn, type ChildProcess } from "node:child_process"
import { existsSync, mkdirSync, openSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { getFreePort, TestDatabaseUtils } from "@medusajs/test-utils"
import { loadEnv } from "@medusajs/framework/utils"
import { ADMIN } from "./test"

const STORE = join(__dirname, "../..")
const BUILD = join(STORE, ".medusa/server")
const LOG = join(STORE, "test-results/store.log")
const START_TIMEOUT = 120_000

export default async function startStore() {
  if (!existsSync(join(BUILD, "public/admin/index.html"))) {
    throw new Error("Build the store first, or run `pnpm test:browser`.")
  }
  loadEnv("test", STORE)

  const database = TestDatabaseUtils.dbTestUtilFactory()
  const databaseName = `storefront_studio_browser_${process.pid}`
  const databaseUrl = TestDatabaseUtils.getDatabaseURL(databaseName)
  // Only for this machine: the admin's password is in this repository.
  const host = "127.0.0.1"
  const port = String(await getFreePort())
  const url = `http://${host}:${port}`

  mkdirSync(join(STORE, "test-results"), { recursive: true })
  const log = openSync(LOG, "w")
  /** Without a shell or pnpm in between, so that a kill stops the store itself. */
  const medusa = (...args: string[]) =>
    spawn(process.execPath, [require.resolve("@medusajs/cli/cli.js"), ...args], {
      cwd: BUILD,
      env: {
        ...process.env,
        NODE_ENV: "production",
        DATABASE_URL: databaseUrl,
        MEDUSA_DISABLE_TELEMETRY: "1",
      },
      stdio: ["ignore", log, log],
    })

  let store: ChildProcess | undefined
  const stop = async () => {
    if (store) {
      await stopProcess(store)
    }
    await database.shutdown(databaseName)
  }

  await database.create(databaseName)
  try {
    await finish(medusa("db:migrate"))
    await finish(medusa("user", "-e", ADMIN.email, "-p", ADMIN.password))
    store = medusa("start", "--host", host, "--port", port)
    await isReady(store, url)
  } catch (error) {
    await stop()
    const lastLines = readFileSync(LOG, "utf8").slice(-5_000)
    throw new Error(
      `The store did not start: ${error.message}\n${LOG} ends with:\n${lastLines}`
    )
  }

  // For the tests, which run in another process.
  process.env.BROWSER_TEST_URL = url
  process.env.BROWSER_TEST_DATABASE_URL = databaseUrl
  return stop
}

async function finish(command: ChildProcess): Promise<void> {
  const code = await new Promise((resolve, reject) => {
    command.on("error", reject).on("exit", resolve)
  })
  if (code !== 0) {
    throw new Error(`${command.spawnargs.slice(1).join(" ")} ended with ${code}`)
  }
}

async function isReady(store: ChildProcess, url: string): Promise<void> {
  const end = Date.now() + START_TIMEOUT
  while (Date.now() < end && !hasEnded(store)) {
    const isUp = await fetch(`${url}/health`).then(
      ({ ok }) => ok,
      () => false
    )
    if (isUp) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`No answer from ${url}`)
}

/** By itself, or by a signal, which leaves no exit code. */
const hasEnded = ({ exitCode, signalCode }: ChildProcess) =>
  exitCode !== null || signalCode !== null

/** Medusa ends its open requests first, but is not waited for longer than 10 s. */
async function stopProcess(running: ChildProcess): Promise<void> {
  if (hasEnded(running)) {
    return
  }
  const ended = new Promise((resolve) => running.on("exit", resolve))
  running.kill()
  const force = setTimeout(() => running.kill("SIGKILL"), 10_000)
  await ended
  clearTimeout(force)
}
