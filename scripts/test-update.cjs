// Updates a store from a released version to this one, and looks whether all of its
// content is still there. The store is new, and has every content type and block that
// the released version describes, filled, translated, published and changed again.
//   pnpm test:update            from the newest version on npm
//   pnpm test:update 0.3.0      from that one, the oldest that has all that is made here
// It needs PostgreSQL: the one of `apps/store/.env`, or that of DB_HOST, DB_PORT,
// DB_USERNAME and DB_PASSWORD.
const { execFileSync, spawn } = require("node:child_process")
const { existsSync, readFileSync } = require("node:fs")
const { createRequire } = require("node:module")
const { join } = require("node:path")
const { PLUGIN, ROOT, emptyFolder, manifestOf, pack, run, write } = require("./packed.cjs")

const OLDEST = "0.3.0"
const PORT = 9400
const URL = `http://localhost:${PORT}`
const ADMIN = { email: "admin@example.com", password: "supersecret" }
const DE = "de-DE"
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

/* What is asked of the store. */

let admin = {}
let visitor = {}

/** The answer's body. Any other status than the expected one ends the run. */
async function ask(method, path, body, headers = {}, status = 200) {
  const isForm = body instanceof FormData
  const response = await fetch(`${URL}${path}`, {
    method,
    headers: { ...(isForm ? {} : { "content-type": "application/json" }), ...headers },
    body: isForm ? body : body && JSON.stringify(body),
  })
  const text = await response.text()
  if (response.status !== status) {
    throw new Error(`${method} ${path} answered ${response.status}: ${text.slice(0, 2000)}`)
  }
  return text ? JSON.parse(text) : null
}
const studio = (method, path, body) => ask(method, `/admin/content${path}`, body, admin)

async function signIn() {
  const { token } = await ask("POST", "/auth/user/emailpass", ADMIN)
  admin = { authorization: `Bearer ${token}` }
}

/** What the content points to: products, a language, a channel and a storefront's key. */
async function prepareMedusa() {
  const medusa = (method, path, body) => ask(method, `/admin/${path}`, body, admin)
  const { stores } = await medusa("GET", "stores")
  await medusa("POST", `stores/${stores[0].id}`, {
    supported_locales: [{ locale_code: DE }],
  })
  const { sales_channel } = await medusa("POST", "sales-channels", { name: "Webshop" })
  const { api_key } = await medusa("POST", "api-keys", {
    title: "Storefront",
    type: "publishable",
  })
  await medusa("POST", `api-keys/${api_key.id}/sales-channels`, { add: [sales_channel.id] })
  visitor = { "x-publishable-api-key": api_key.token }

  const products = []
  for (const title of ["Shirt", "Cap"]) {
    const { product } = await medusa("POST", "products", {
      title,
      status: "published",
      options: [{ title: "Size", values: ["One"] }],
      sales_channels: [{ id: sales_channel.id }],
    })
    products.push(product.id)
  }
  const { collection } = await medusa("POST", "collections", { title: "Summer" })
  const { product_category } = await medusa("POST", "product-categories", {
    name: "Clothes",
    is_active: true,
  })
  return { products, collection: collection.id, category: product_category.id }
}

/* The content. */

const richText = (text) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  })

/** A value for a field, by its kind. A kind that is not here ends the run. */
function valueOf(field, made) {
  const text = `${field.name} text`
  const values = {
    text: () => (field.name === "email" ? "shop@example.com" : text),
    textarea: () => text,
    rich_text: () => richText(text),
    link: () => nextLink(made.links),
    image: () => made.image,
    boolean: () => !field.default,
    date: () => "2027-01-31",
    select: () => field.options.at(made.isSecond ? -1 : 0).value,
    number: () => (made.isSecond ? field.max : field.min),
    products: () => made.products,
    collection: () => made.collection,
    entries: () => (made.entries[field.entry_type] ? [made.entries[field.entry_type]] : []),
    list: () => [{ fields: fieldsOf(field.fields, made) }],
  }
  if (!values[field.kind]) {
    throw new Error(`The field "${field.name}" has the kind "${field.kind}", which ${__filename} cannot fill yet.`)
  }
  return values[field.kind]()
}
/** The links in turn, so that the fields of the store have one of each kind. */
function nextLink(links) {
  const link = links.shift()
  links.push(link)
  return link
}
const fieldsOf = (fields, made) =>
  Object.fromEntries(fields.map((field) => [field.name, valueOf(field, made)]))

/** The same text in German, with the original that it was made from. */
const TRANSLATED = ["text", "textarea", "rich_text"]
const inGerman = (fields, values) => ({
  [DE]: Object.fromEntries(
    fields
      .filter(({ kind, translatable }) => TRANSLATED.includes(kind) && translatable !== false)
      .map(({ name, kind }) => [
        name,
        {
          value: kind === "rich_text" ? richText(`${name} auf Deutsch`) : `${name} auf Deutsch`,
          original: values[name],
        },
      ])
  ),
})


/** What was made, to read it back. */
const entries = []

/** Creates an entry of a type, filled and translated, publishes it and changes it. */
async function makeEntry(type, blocks, made, { create = {}, title, slug } = {}) {
  const fields = fieldsOf(type.fields, made)
  const content = (title, slug) => ({
    ...(title && { title }),
    ...(slug && { slug }),
    fields,
    translations: {
      [DE]: {
        is_enabled: true,
        // Of a menu, the title is a name for editors.
        ...(slug && {
          slug: `${slug}-deutsch`,
          title: { value: `${title} auf Deutsch`, original: title },
        }),
        fields: inGerman(type.fields, fields)[DE],
      },
    },
    blocks: !type.has_blocks
      ? []
      : blocks.flatMap((block) =>
          [false, true].map((isSecond) => {
            const values = fieldsOf(block.fields, { ...made, isSecond })
            return {
              type: block.type,
              fields: values,
              translations: inGerman(block.fields, values),
            }
          })
        ),
  })
  const save = async (entry, more) =>
    (await studio("POST", `/entries/${entry.id}`, { revision: entry.draft.revision, ...more })).entry
  const publish = async (entry) =>
    (
      await studio("POST", `/entries/${entry.id}/publish`, {
        revision: entry.draft.revision,
        today: "2027-01-02",
      })
    ).entry

  const { entry: created } = await studio("POST", "/entries", { type: type.type, ...create })
  let entry = await publish(await save(created, content(title, slug)))
  if (slug) {
    // So that it has an old address, and a second version.
    entry = await publish(await save(entry, sent(entry, { slug: `${slug}-2` })))
  }
  // What an editor left unfinished.
  const text = type.fields.find(({ kind }) => TRANSLATED.includes(kind))
  if (text) {
    const unfinished = text.kind === "rich_text" ? richText("Unfinished") : "Unfinished"
    const changed = { ...entry.draft.fields, [text.name]: unfinished }
    await save(entry, sent(entry, { fields: changed }))
  }
  entries.push({
    id: entry.id,
    type: type.type,
    slugs: slug && { "": `${slug}-2`, [DE]: `${slug}-deutsch` },
  })
  return entry.id
}

/** The draft of an entry, as it is sent for a save. */
const sent = ({ draft }, more) => ({
  ...("title" in draft && { title: draft.title, slug: draft.slug }),
  fields: draft.fields,
  blocks: draft.blocks,
  translations: draft.translations,
  ...more,
})

/** Fills the store through the API of the released version. */
async function makeContent() {
  const medusa = await prepareMedusa()
  const { content_types, block_types: blocks } = await studio("GET", "/definitions")

  const form = new FormData()
  form.append("file", new Blob([new Uint8Array(PNG)]), "photo.png")
  const { image } = await studio("POST", "/images", form)
  await studio("POST", `/images/${image.id}`, {
    alt: "A photo",
    translations: { [DE]: "Ein Foto" },
  })

  const links = [
    `product:${medusa.products[0]}`,
    "https://example.com/a?b=c",
    `collection:${medusa.collection}`,
    `category:${medusa.category}`,
  ]
  const made = { ...medusa, image: image.id, entries: {}, links }
  const how = {
    product: { create: { product_id: medusa.products[0] } },
    collection: { create: { collection_id: medusa.collection } },
    category: { create: { category_id: medusa.category } },
    menu: { create: { role: "header" }, title: "Main menu" },
  }
  // Those that others name come first.
  const named = content_types.flatMap(({ fields }) => fields.flatMap(({ entry_type }) => entry_type ?? []))
  for (const type of [...content_types].sort(
    (a, b) => named.includes(b.type) - named.includes(a.type)
  )) {
    made.entries[type.type] = await makeEntry(
      type,
      blocks,
      made,
      type.is_addressed
        ? { title: type.label, slug: type.type.replaceAll("_", "-") }
        : how[type.type]
    )
    if (type.is_addressed) {
      links.unshift(`${type.type}:${made.entries[type.type]}`)
    }
  }

  const { page } = made.entries
  await studio("POST", "/placements", { role: "homepage", entry_id: page, sales_channel_id: null })
  await studio("POST", "/redirects", { path: "/shop/old.html?id=1", url: "https://example.com/new" })
  const { entry: later } = await studio("POST", "/entries", { type: "page", title: "Later", slug: "later" })
  await studio("POST", `/entries/${later.id}/schedule`, {
    revision: later.draft.revision,
    starts_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  })
  entries.push({ id: later.id, type: "page" })
  const { entry } = await studio("GET", `/entries/${page}`)
  const contact = entry.draft.blocks.find(({ type }) => type === "contact_form")
  await ask(
    "POST",
    `/store/content/forms/${page}/${contact.id}`,
    { name: "Visitor", email: "visitor@example.com", message: "Hello" },
    visitor
  )
  return { ...made, page }
}

/** All that editors and visitors can read, by its path. */
async function readAll(made) {
  const all = {}
  const keep = async (path, headers) => (all[path] = await ask("GET", path, undefined, headers))
  for (const list of ["entries", "images", "redirects", "form-messages", "placements", "products", "languages"]) {
    await keep(`/admin/content/${list}?limit=100`.replace(/(languages).*/, "$1"), admin)
  }
  await keep(`/admin/content/images/${made.image}`, admin)
  for (const { id } of entries) {
    await keep(`/admin/content/entries/${id}`, admin)
    const { versions } = await keep(`/admin/content/entries/${id}/versions`, admin)
    for (const { number } of versions) {
      await keep(`/admin/content/entries/${id}/versions/${number}`, admin)
    }
  }
  for (const locale of ["", DE]) {
    const paths = [
      "home",
      "settings",
      "menus/header",
      `products/${made.products[0]}`,
      `collections/${made.collection}`,
      `categories/${made.category}`,
      ...entries.flatMap(({ type, slugs }) =>
        slugs ? [`entries/${type}`, `entries/${type}/${slugs[locale]}`] : []
      ),
    ]
    for (const path of paths) {
      await keep(`/store/content/${path}${locale && `?locale=${locale}`}`, visitor)
    }
  }
  await keep(`/store/content/redirects?path=${encodeURIComponent("/shop/old.html?id=1")}`, visitor)
  await keep("/store/content/redirects/page/page", visitor)
  return all
}

/** Where `after` has not all of `before`. What a new version adds is no difference. */
function differences(before, after, path = "") {
  if (before !== null && typeof before === "object") {
    if (after === null || typeof after !== "object") {
      return [`${path} is gone`]
    }
    if (Array.isArray(before) && before.length !== after.length) {
      return [`${path} had ${before.length} and has ${after.length}`]
    }
    return Object.keys(before).flatMap((key) =>
      differences(before[key], after[key], `${path}.${key}`)
    )
  }
  return before === after
    ? []
    : [`${path} was ${JSON.stringify(before)} and is ${JSON.stringify(after)}`]
}

/* The store itself. */

/** The server of PostgreSQL, as `apps/store/.env` or the environment names it. */
function databaseServer() {
  const file = join(ROOT, "apps/store/.env")
  const settings = existsSync(file) ? readFileSync(file, "utf8") : ""
  const of = (name, other) =>
    process.env[name] ?? new RegExp(`^${name}=(.*)$`, "m").exec(settings)?.[1].trim() ?? other
  const user = `${of("DB_USERNAME", "postgres")}:${encodeURIComponent(of("DB_PASSWORD", "postgres"))}`
  return `postgres://${user}@${of("DB_HOST", "localhost")}:${of("DB_PORT", "5432")}`
}

const DATABASE = "storefront_studio_update"

/** Takes the store's database away, and makes an empty one unless it is the end. */
async function dropDatabase(folder, { again = false } = {}) {
  const { Client } = createRequire(join(folder, "package.json"))("pg")
  const client = new Client({ connectionString: `${databaseServer()}/postgres` })
  await client.connect()
  await client.query(`drop database if exists ${DATABASE} with (force)`)
  if (again) {
    await client.query(`create database ${DATABASE}`)
  }
  await client.end()
}

const medusaIn = (folder) =>
  join(folder, "node_modules/@medusajs/cli/cli.js")

/** Starts the store, runs something with it, and stops it also when that fails. */
async function withStore(folder, work) {
  const server = spawn(process.execPath, [medusaIn(folder), "start", "--port", PORT], {
    cwd: folder,
    env: { ...process.env, NODE_ENV: "production", MEDUSA_DISABLE_TELEMETRY: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  })
  let log = ""
  for (const stream of [server.stdout, server.stderr]) {
    stream.on("data", (data) => (log = (log + data).slice(-10_000)))
  }
  const ended = new Promise((resolve) => server.once("exit", resolve))
  try {
    const end = Date.now() + 120_000
    while (!(await fetch(`${URL}/health`).then(({ ok }) => ok, () => false))) {
      if (server.exitCode !== null || Date.now() > end) {
        throw new Error("The store did not start.")
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    return await work()
  } catch (error) {
    console.error(log)
    throw error
  } finally {
    server.kill()
    await ended
  }
}

async function main([version = "latest"]) {
  const released = execFileSync(`npm view ${PLUGIN}@${version} version`, {
    shell: true,
    encoding: "utf8",
  }).trim()
  if (!/^\d+\.\d+\.\d+$/.test(released)) {
    console.error(`There is no version "${version}" of ${PLUGIN} on npm.`)
    return 1
  }
  if (released.localeCompare(OLDEST, "en", { numeric: true }) < 0) {
    console.error(`${released} has no redirects and no schedule, which this fills. Start from ${OLDEST} or later.`)
    return 1
  }
  const packed = pack()[PLUGIN]
  const medusa = manifestOf(join(ROOT, "apps/store")).dependencies["@medusajs/medusa"]

  const folder = emptyFolder("update")
  write(folder, {
    "package.json": {
      name: "updated-store",
      private: true,
      dependencies: {
        "@medusajs/cli": medusa,
        "@medusajs/framework": medusa,
        "@medusajs/medusa": medusa,
        [PLUGIN]: released,
      },
    },
    "medusa-config.js": `const { defineConfig } = require("@medusajs/framework/utils")
module.exports = defineConfig({
  projectConfig: {
    databaseUrl: ${JSON.stringify(`${databaseServer()}/${DATABASE}`)},
    http: {
      storeCors: "${URL}",
      adminCors: "${URL}",
      authCors: "${URL}",
      jwtSecret: "supersecret",
      cookieSecret: "supersecret",
    },
  },
  admin: { disable: true },
  plugins: [{ resolve: "${PLUGIN}", options: { defaultLocale: "en-US", updateCheck: false } }],
})
`,
  })
  const medusaRun = (line) => run(`node "${medusaIn(folder)}" ${line}`, folder)
  run("npm install --no-audit --no-fund", folder)
  await dropDatabase(folder, { again: true })
  medusaRun("db:migrate")
  medusaRun(`user -e ${ADMIN.email} -p ${ADMIN.password}`)

  console.log(`\nContent with ${released}`)
  const { made, before } = await withStore(folder, async () => {
    await signIn()
    const made = await makeContent()
    return { made, before: await readAll(made) }
  })

  run(`npm install --no-audit --no-fund "${packed}"`, folder)
  medusaRun("db:migrate")

  const now = manifestOf(join(folder, "node_modules", PLUGIN)).version
  console.log(`\nThe same content with this build of ${now}`)
  const problems = await withStore(folder, async () => {
    await signIn()
    const after = await readAll(made)
    const found = Object.keys(before).flatMap((path) => differences(before[path], after[path], path))
    // What was unfinished can be published, and is then what visitors get.
    for (const { id } of entries.filter(({ type }) => type !== "menu")) {
      const { entry } = await studio("GET", `/entries/${id}`)
      const answer = await studio("POST", `/entries/${id}/publish`, {
        revision: entry.draft.revision,
      })
      if (answer.entry.status !== "published") {
        found.push(`The ${entry.type} ${id} could not be published.`)
      }
    }
    return found
  })
  console.log(
    problems.length
      ? problems.map((problem) => `✘ ${problem}`).join("\n")
      : `✓ ${Object.keys(before).length} answers about ${entries.length} entries are the same after the update from ${released}.`
  )
  if (problems.length) {
    console.log(`The store is in ${folder}, with the database ${DATABASE}.`)
    return 1
  }
  await dropDatabase(folder)
  return 0
}

module.exports = { differences, valueOf }

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (error) => {
      console.error(error)
      process.exitCode = 1
    }
  )
}
