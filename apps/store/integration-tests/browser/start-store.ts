/**
 * The store and the storefront of the browser tests. Before the tests, one
 * database is filled. Each worker of Playwright then starts the production
 * builds with a copy of it and with ports of its own, so that the workers do not
 * see each other's content.
 */
import { spawn, type ChildProcess } from "node:child_process"
import { existsSync, mkdirSync, openSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { getFreePort, TestDatabaseUtils } from "@medusajs/test-utils"
import { Client } from "@medusajs/framework/pg"
import { loadEnv } from "@medusajs/framework/utils"

/** What the store and a storefront that caches have in common. */
export const REVALIDATE_SECRET = "browser-tests"

export const ADMIN = { email: "admin@example.com", password: "supersecret" }

const STORE = join(__dirname, "../..")
const STORE_BUILD = join(STORE, ".medusa/server")
export const STOREFRONT = join(STORE, "../storefront")
const RESULTS = join(STORE, "test-results")
/**
 * For each of the two servers. One that ends by itself fails at once, so a long
 * wait only helps on a computer that is busy with something else.
 */
const START_TIMEOUT = 300_000

/** `command` makes them. */
export function expectBuilds(command: string) {
  for (const built of [
    join(STORE_BUILD, "public/admin/index.html"),
    join(STOREFRONT, ".next/BUILD_ID"),
  ]) {
    if (!existsSync(built)) {
      throw new Error(`Run \`${command}\`: ${built} is not there.`)
    }
  }
}

/** Playwright runs this once, before its workers, and what it returns at the end. */
export default async function prepareDatabase() {
  expectBuilds("pnpm test:browser")
  // Images that an earlier run uploaded, when the build is still the same.
  rmSync(join(STORE_BUILD, "static"), { recursive: true, force: true })
  // The workers get these too.
  loadEnv("test", STORE)

  const database = `storefront_studio_browser_${process.pid}`
  process.env.BROWSER_TEST_DATABASE = database
  const env = { DATABASE_URL: TestDatabaseUtils.getDatabaseURL(database) }

  await onServer(`create database "${database}"`)
  try {
    await finish(medusa("prepare", ["db:migrate"], env))
    await finish(
      medusa("prepare", ["user", "-e", ADMIN.email, "-p", ADMIN.password], env)
    )
  } catch (error) {
    await drop(database)
    throw new Error(
      `The database was not made: ${error.message}\n${lastLines("prepare")}`
    )
  }
  return () => drop(database)
}

/**
 * Starts a worker's own store and storefront. `worker` is no other worker's. The
 * storefront caches only for `isCaching`: a change is on a page a moment after the
 * answer to it then, and most tests look at once.
 */
export async function startStore(worker: number, isCaching: boolean) {
  const database = `${process.env.BROWSER_TEST_DATABASE}_${worker}`
  const databaseUrl = TestDatabaseUtils.getDatabaseURL(database)
  // Only for this machine: the admin's password is in this repository. Two names
  // of it, so that the storefront is another site than the admin.
  const host = "127.0.0.1"
  const port = String(await getFreePort())
  const url = `http://${host}:${port}`
  const storefrontHost = "localhost"
  const storefrontPort = String(await getFreePort())
  const storefrontUrl = `http://${storefrontHost}:${storefrontPort}`
  // Empty rather than missing, so that a developer's `.env` does not fill it in.
  const cacheEnv = { REVALIDATE_SECRET: isCaching ? REVALIDATE_SECRET : "" }
  const storeLog = `store-${worker}`
  const storefrontLog = `storefront-${worker}`

  const running: ChildProcess[] = []
  const stop = async () => {
    await Promise.all(running.map(stopProcess))
    await drop(database)
  }

  await onServer(
    `create database "${database}" template "${process.env.BROWSER_TEST_DATABASE}"`
  )
  try {
    const store = medusa(storeLog, ["start", "--host", host, "--port", port], {
      DATABASE_URL: databaseUrl,
      STOREFRONT_URL: storefrontUrl,
      UPDATE_CHECK: "false",
      ...cacheEnv,
    })
    running.push(store)
    await isReady(store, `${url}/health`)

    const storefront = start(
      require.resolve("next/dist/bin/next", { paths: [STOREFRONT] }),
      ["start", "--hostname", storefrontHost, "--port", storefrontPort],
      {
        name: storefrontLog,
        cwd: STOREFRONT,
        env: {
          MEDUSA_URL: url,
          MEDUSA_ADMIN_URL: url,
          STOREFRONT_URL: storefrontUrl,
          // As in the store's `medusa-config.ts`.
          DEFAULT_LOCALE: "en-US",
          MEDUSA_PUBLISHABLE_KEY: await publishableKey(databaseUrl),
          NEXT_TELEMETRY_DISABLED: "1",
          ...cacheEnv,
        },
      }
    )
    running.push(storefront)
    await isReady(storefront, storefrontUrl)
  } catch (error) {
    await stop()
    throw new Error(
      `The store or the storefront did not start: ${error.message}\n${lastLines(storeLog)}\n${lastLines(storefrontLog)}`
    )
  }
  return { url, storefrontUrl, databaseUrl, stop }
}

export const drop = (database: string) =>
  onServer(`drop database if exists "${database}" with (force)`)

/** Runs one statement about a database, which needs a connection to another. */
export async function onServer(statement: string): Promise<any[]> {
  const client = new Client({
    connectionString: TestDatabaseUtils.getDatabaseURL("postgres"),
  })
  await client.connect()
  try {
    return (await client.query(statement)).rows
  } finally {
    await client.end()
  }
}

export const medusa = (name: string, args: string[], env: NodeJS.ProcessEnv) =>
  start(require.resolve("@medusajs/cli/cli.js"), args, {
    name,
    cwd: STORE_BUILD,
    env: { MEDUSA_DISABLE_TELEMETRY: "1", ...env },
  })

/** Without a shell or pnpm in between, so that a kill stops the program itself. */
export function start(
  script: string,
  args: string[],
  { name, cwd, env }: { name: string; cwd: string; env: NodeJS.ProcessEnv }
): ChildProcess {
  mkdirSync(RESULTS, { recursive: true })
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
export const lastLines = (name: string) =>
  logs.has(name)
    ? `${logOf(name)} ends with:\n${readFileSync(logOf(name), "utf8").slice(-5_000)}`
    : ""

/** The one that the store's first migration makes. */
export async function publishableKey(connectionString: string): Promise<string> {
  const client = new Client({ connectionString })
  await client.connect()
  const { rows } = await client.query(
    "select token from api_key where type = 'publishable'"
  )
  await client.end()
  return rows[0].token
}

export async function finish(command: ChildProcess): Promise<void> {
  const code = await new Promise((resolve, reject) => {
    command.on("error", reject).on("exit", resolve)
  })
  if (code !== 0) {
    throw new Error(`${command.spawnargs.slice(1).join(" ")} ended with ${code}`)
  }
}

/** A storefront without a homepage is ready too, and answers with a 404. */
export async function isReady(running: ChildProcess, url: string): Promise<void> {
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
export async function stopProcess(running: ChildProcess): Promise<void> {
  if (hasEnded(running)) {
    return
  }
  const ended = new Promise((resolve) => running.on("exit", resolve))
  running.kill()
  const force = setTimeout(() => running.kill("SIGKILL"), 10_000)
  await ended
  clearTimeout(force)
}
