/**
 * Puts a throwaway store and the example storefront on two public addresses for
 * the hosting check, and takes both away at the end, also when it fails. Only
 * Ctrl+C while it is still putting them there leaves something: a database, which
 * the next run drops, and a project on Vercel. How to delete it is said when it is
 * made. Vercel can do that by itself after an hour, but not for every team.
 *
 * The store runs on this computer, behind a temporary tunnel of Cloudflare. The
 * storefront is on Vercel, or behind a second tunnel with
 * `HOSTING_CHECK_STOREFRONT=tunnel`.
 */
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import { promises as dns } from "node:dns"
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { getFreePort, TestDatabaseUtils } from "@medusajs/test-utils"
import { loadEnv } from "@medusajs/framework/utils"
import {
  drop,
  expectBuilds,
  finish,
  isReady,
  lastLines,
  medusa,
  onServer,
  publishableKey,
  start,
  stopProcess,
  STOREFRONT,
} from "../browser/start-store"

const STORE = join(__dirname, "../..")
const REACT_PACKAGE = join(STORE, "../../packages/storefront")
const HOST = "127.0.0.1"
const DATABASES = "storefront_studio_hosting_"
const VERCEL = "npx --yes vercel@69.11.1"

type Cleanup = () => unknown

export default async function putOnline() {
  expectBuilds("pnpm test:hosting")
  loadEnv("test", STORE)
  const isOnVercel = process.env.HOSTING_CHECK_STOREFRONT !== "tunnel"
  expectTools(isOnVercel)

  const cleanups: Cleanup[] = []
  const takeOffline = async () => {
    // The last first. One that fails does not keep the others from running.
    for (const cleanup of cleanups.splice(0).reverse()) {
      try {
        await cleanup()
      } catch (error) {
        console.error(`Not cleaned up: ${(error as Error).message}`)
      }
    }
  }

  try {
    const database = `${DATABASES}${process.pid}`
    const databaseUrl = TestDatabaseUtils.getDatabaseURL(database)
    // The admin is on the internet for as long as the check takes.
    const admin = {
      email: "admin@example.com",
      password: randomBytes(24).toString("hex"),
    }
    const env = {
      DATABASE_URL: databaseUrl,
      JWT_SECRET: randomBytes(32).toString("hex"),
      COOKIE_SECRET: randomBytes(32).toString("hex"),
      REVALIDATE_SECRET: "",
    }
    await dropLeftOvers()
    await onServer(`create database "${database}"`)
    cleanups.push(() => drop(database))
    await finish(medusa("prepare", ["db:migrate"], env))
    await finish(
      medusa("prepare", ["user", "-e", admin.email, "-p", admin.password], env)
    )

    const port = String(await getFreePort())
    const adminUrl = await openTunnel(port, cleanups)
    const storefrontEnv = {
      MEDUSA_URL: adminUrl,
      MEDUSA_ADMIN_URL: adminUrl,
      MEDUSA_PUBLISHABLE_KEY: await publishableKey(databaseUrl),
      REVALIDATE_SECRET: "",
    }
    const storefrontUrl = isOnVercel
      ? deployToVercel(storefrontEnv, cleanups)
      : await serveBehindTunnel(storefrontEnv, cleanups)

    const store = medusa("store-online", ["start", "--host", HOST, "--port", port], {
      ...env,
      STOREFRONT_URL: storefrontUrl,
    })
    cleanups.push(() => stopProcess(store))
    await isReady(store, `http://${HOST}:${port}/health`)
    await expectOnline(`${adminUrl}/health`, 200)
    // There is no homepage.
    await expectOnline(storefrontUrl, 404)

    Object.assign(process.env, {
      HOSTING_ADMIN_URL: adminUrl,
      HOSTING_ADMIN_EMAIL: admin.email,
      HOSTING_ADMIN_PASSWORD: admin.password,
      HOSTING_STOREFRONT_URL: storefrontUrl,
    })
    console.log(`Store: ${adminUrl}\nStorefront: ${storefrontUrl}`)
  } catch (error) {
    await takeOffline()
    throw new Error(
      `${(error as Error).message}\n${lastLines("prepare")}\n${lastLines("store-online")}\n${lastLines("storefront-online")}`
    )
  }
  return takeOffline
}

/** Of runs that were interrupted, and not of one that still goes on. */
async function dropLeftOvers() {
  const rows = await onServer(
    `select datname from pg_database
     where starts_with(datname, '${DATABASES}')
       and datname not in (select datname from pg_stat_activity where datname is not null)`
  )
  for (const { datname } of rows) {
    await drop(datname)
  }
}

/** Asked first, so that nothing is made when one is missing. */
function expectTools(isOnVercel: boolean) {
  if (spawnSync("cloudflared", ["--version"]).status !== 0) {
    throw new Error(
      "Install cloudflared first: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/"
    )
  }
  if (isOnVercel && spawnSync(`${VERCEL} whoami`, { shell: true }).status !== 0) {
    throw new Error(
      `Sign in to Vercel first: ${VERCEL} login\nOr run the check without Vercel: pnpm test:hosting:tunnel`
    )
  }
}

/** Without an account. Its address is new each time, and gone with the process. */
async function openTunnel(port: string, cleanups: Cleanup[]): Promise<string> {
  const tunnel: ChildProcess = spawn(
    "cloudflared",
    ["tunnel", "--no-autoupdate", "--url", `http://${HOST}:${port}`],
    { stdio: ["ignore", "ignore", "pipe"] }
  )
  cleanups.push(() => stopProcess(tunnel))
  const url = await new Promise<string>((resolve, reject) => {
    let said = ""
    const fail = () => reject(new Error(`cloudflared opened no tunnel:\n${said}`))
    const timeout = setTimeout(fail, 60_000)
    tunnel.on("error", fail).on("exit", fail)
    // Read to the end, or cloudflared would wait for someone who does.
    tunnel.stderr!.setEncoding("utf8").on("data", (text: string) => {
      said = (said + text).slice(-5_000)
      const [url] = said.match(/https:\/\/(?!api\.)[a-z\d-]+\.trycloudflare\.com/) ?? []
      if (url) {
        clearTimeout(timeout)
        resolve(url)
      }
    })
  })
  await waitForName(new URL(url).hostname)
  return url
}

/**
 * Cloudflare can take more than 20 minutes to publish the name of a new tunnel
 * (github.com/cloudflare/cloudflared/issues/1835). Until then only its own name
 * servers are asked: any other one, also that of this computer or of Vercel, would
 * go on saying for a while that there is no such name.
 */
async function waitForName(name: string): Promise<void> {
  const resolver = new dns.Resolver()
  try {
    // Node does not always find the name servers that Windows uses.
    resolver.setServers(["1.1.1.1", "8.8.8.8"])
    const [server] = await resolver.resolveNs("trycloudflare.com")
    const { address } = await dns.lookup(server!, { family: 4 })
    resolver.setServers([address])
  } catch (error) {
    const { message } = error as Error
    console.log(`Cloudflare's name servers were not found: ${message}`)
    return
  }
  const end = Date.now() + 40 * 60_000
  let isTold = false
  while (Date.now() < end) {
    try {
      await resolver.resolve4(name)
      return
    } catch (error) {
      const { code, message } = error as NodeJS.ErrnoException
      if (code !== dns.NOTFOUND && code !== dns.NODATA) {
        // The network does not let them be asked, so the first visit will tell.
        console.log(`Cloudflare's name servers cannot be asked: ${message}`)
        return
      }
    }
    if (!isTold) {
      console.log(`Waiting until Cloudflare publishes ${name}, up to 40 minutes`)
      isTold = true
    }
    await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
  throw new Error(`Cloudflare did not publish ${name} in 40 minutes. Try again later.`)
}

async function serveBehindTunnel(env: NodeJS.ProcessEnv, cleanups: Cleanup[]) {
  const port = String(await getFreePort())
  const storefront = start(
    require.resolve("next/dist/bin/next", { paths: [STOREFRONT] }),
    ["start", "--hostname", HOST, "--port", port],
    { name: "storefront-online", cwd: STOREFRONT, env }
  )
  cleanups.push(() => stopProcess(storefront))
  return await openTunnel(port, cleanups)
}

/**
 * Deploys a copy of the example, with the React package as npm would give it, to a
 * project of its own.
 */
function deployToVercel(env: Record<string, string>, cleanups: Cleanup[]): string {
  const folder = mkdtempSync(join(tmpdir(), "storefront-studio-"))
  cleanups.push(() => rmSync(folder, { recursive: true, force: true }))
  cpSync(STOREFRONT, folder, {
    recursive: true,
    filter: (path) => !/^(node_modules|\.next|\.env.*|.*\.tsbuildinfo)$/.test(basename(path)),
  })
  execFileSync(`pnpm pack --out "${join(folder, "react.tgz")}"`, {
    cwd: REACT_PACKAGE,
    shell: true,
    stdio: "ignore",
  })
  const manifest = join(folder, "package.json")
  const { dependencies, ...rest } = JSON.parse(readFileSync(manifest, "utf8"))
  dependencies["medusa-storefront-studio-react"] = "file:./react.tgz"
  writeFileSync(manifest, JSON.stringify({ ...rest, dependencies }, null, 2))

  const name = `storefront-studio-check-${randomBytes(4).toString("hex")}`
  const scope = process.env.VERCEL_SCOPE ? ` --scope ${process.env.VERCEL_SCOPE}` : ""
  const settings = Object.entries(env)
    .filter(([, value]) => value)
    .map(([key, value]) => ` --env ${key}=${value}`)
    .join("")
  const remove = `${VERCEL} project delete ${name} --confirm-name ${name}${scope}`
  console.log(
    `Deploying to Vercel as ${name}. If this is interrupted, delete it with:\n${remove}`
  )
  cleanups.push(() => {
    const { status } = spawnSync(remove, { shell: true, stdio: "inherit" })
    if (status !== 0) {
      throw new Error(
        `the project ${name} on Vercel. If Vercel's list of projects has it, run:\n${remove}`
      )
    }
  })
  const { status } = spawnSync(
    `${VERCEL} deploy --prod --yes --project ${name} --create-if-missing${scope}${settings}`,
    { cwd: folder, shell: true, stdio: "inherit" }
  )
  if (status !== 0) {
    throw new Error(
      "Vercel did not deploy the storefront, and says why above. To use another team, name it in VERCEL_SCOPE."
    )
  }
  return `https://${name}.vercel.app`
}

/** A new address can take a while until it is known everywhere. */
async function expectOnline(url: string, expected: number): Promise<void> {
  const end = Date.now() + 120_000
  let last: unknown
  while (Date.now() < end) {
    last = await fetch(url).then(
      ({ status }) => status,
      (error) => error.cause?.message ?? error.message
    )
    if (last === expected) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000))
  }
  throw new Error(`${url} answers ${last}, and not ${expected}`)
}
