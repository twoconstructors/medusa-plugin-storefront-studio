/**
 * Runs before the browser tests: starts the production builds of the store and
 * of the storefront, with a database and ports of their own, and gives back what
 * stops and removes them.
 */
import { spawn, type ChildProcess } from "node:child_process"
import { existsSync, mkdirSync, openSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { getFreePort, TestDatabaseUtils } from "@medusajs/test-utils"
import { Client } from "@medusajs/framework/pg"
import { loadEnv } from "@medusajs/framework/utils"
import { ADMIN } from "./test"

const STORE = join(__dirname, "../..")
const STORE_BUILD = join(STORE, ".medusa/server")
const STOREFRONT = join(STORE, "../storefront")
const RESULTS = join(STORE, "test-results")
const START_TIMEOUT = 120_000

export default async function startStore() {
  for (const built of [
    join(STORE_BUILD, "public/admin/index.html"),
    join(STOREFRONT, ".next/BUILD_ID"),
  ]) {
    if (!existsSync(built)) {
      throw new Error(`Run \`pnpm test:browser\`: ${built} is not there.`)
    }
  }
  loadEnv("test", STORE)

  const database = TestDatabaseUtils.dbTestUtilFactory()
  const databaseName = `storefront_studio_browser_${process.pid}`
  const databaseUrl = TestDatabaseUtils.getDatabaseURL(databaseName)
  // Only for this machine: the admin's password is in this repository. Two names
  // of it, so that the storefront is another site than the admin.
  const host = "127.0.0.1"
  const port = String(await getFreePort())
  const url = `http://${host}:${port}`
  const storefrontHost = "localhost"
  const storefrontPort = String(await getFreePort())
  const storefrontUrl = `http://${storefrontHost}:${storefrontPort}`

  mkdirSync(RESULTS, { recursive: true })
  const medusa = (...args: string[]) =>
    start(require.resolve("@medusajs/cli/cli.js"), args, {
      name: "store",
      cwd: STORE_BUILD,
      env: {
        DATABASE_URL: databaseUrl,
        STOREFRONT_URL: storefrontUrl,
        MEDUSA_DISABLE_TELEMETRY: "1",
      },
    })

  const running: ChildProcess[] = []
  const stop = async () => {
    await Promise.all(running.map(stopProcess))
    await database.shutdown(databaseName)
  }

  await database.create(databaseName)
  try {
    await finish(medusa("db:migrate"))
    await finish(medusa("user", "-e", ADMIN.email, "-p", ADMIN.password))
    const store = medusa("start", "--host", host, "--port", port)
    running.push(store)
    await isReady(store, `${url}/health`)

    const storefront = start(
      require.resolve("next/dist/bin/next", { paths: [STOREFRONT] }),
      ["start", "--hostname", storefrontHost, "--port", storefrontPort],
      {
        name: "storefront",
        cwd: STOREFRONT,
        env: {
          MEDUSA_URL: url,
          MEDUSA_ADMIN_URL: url,
          MEDUSA_PUBLISHABLE_KEY: await publishableKey(databaseUrl),
          NEXT_TELEMETRY_DISABLED: "1",
        },
      }
    )
    running.push(storefront)
    await isReady(storefront, storefrontUrl)
  } catch (error) {
    await stop()
    throw new Error(
      `The store or the storefront did not start: ${error.message}\n${lastLines("store")}\n${lastLines("storefront")}`
    )
  }

  // For the tests, which run in another process.
  process.env.BROWSER_TEST_URL = url
  process.env.BROWSER_TEST_STOREFRONT_URL = storefrontUrl
  process.env.BROWSER_TEST_DATABASE_URL = databaseUrl
  return stop
}

/** Without a shell or pnpm in between, so that a kill stops the program itself. */
function start(
  script: string,
  args: string[],
  { name, cwd, env }: { name: string; cwd: string; env: NodeJS.ProcessEnv }
): ChildProcess {
  const log = openSync(logOf(name), logs.has(name) ? "a" : "w")
  logs.add(name)
  return spawn(process.execPath, [script, ...args], {
    cwd,
    env: { ...process.env, NODE_ENV: "production", ...env },
    stdio: ["ignore", log, log],
  })
}

const logs = new Set<string>()
const logOf = (name: string) => join(RESULTS, `${name}.log`)
const lastLines = (name: string) =>
  logs.has(name)
    ? `${logOf(name)} ends with:\n${readFileSync(logOf(name), "utf8").slice(-5_000)}`
    : ""

/** The one that the store's first migration makes. */
async function publishableKey(connectionString: string): Promise<string> {
  const client = new Client({ connectionString })
  await client.connect()
  const { rows } = await client.query(
    "select token from api_key where type = 'publishable'"
  )
  await client.end()
  return rows[0].token
}

async function finish(command: ChildProcess): Promise<void> {
  const code = await new Promise((resolve, reject) => {
    command.on("error", reject).on("exit", resolve)
  })
  if (code !== 0) {
    throw new Error(`${command.spawnargs.slice(1).join(" ")} ended with ${code}`)
  }
}

/** A storefront without a homepage is ready too, and answers with a 404. */
async function isReady(running: ChildProcess, url: string): Promise<void> {
  const end = Date.now() + START_TIMEOUT
  while (Date.now() < end && !hasEnded(running)) {
    const isUp = await fetch(url).then(
      ({ status }) => status < 500,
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
