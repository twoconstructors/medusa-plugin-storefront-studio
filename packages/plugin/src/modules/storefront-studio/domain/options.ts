import { MedusaError, normalizeLocale } from "@medusajs/framework/utils"
import { PLUGIN_NAME } from "../../../constants"
import { isLocaleCode, type RecordKind } from "../../../definitions"
import { isRecord } from "../../../definitions/is-record"
import { isStorableText } from "../../../definitions/storable-text"
import { isEmail } from "./form-messages"

export type ExtraLocale = { code: string; name: string }

/** A site that can show a draft in the editor's preview. */
export type Storefront = {
  name: string
  /** Where its pages begin, without a slash at the end. */
  url: string
  /** `null` for a storefront that shows all sales channels. */
  sales_channel_ids: string[] | null
  /** Where its preview page is, below `url`. Starts with a slash. */
  preview_path: string
  /** Where its pages are, below `url`: `paths.page` for all storefronts. */
  page_path: string
  /** Where a product's page is, below `url`, with `:handle` for its handle. */
  product_path: string
}

/** The plugin's own content types whose entries have addresses. */
const ADDRESSED = ["page", "post", "post_category"] as const
type Addressed = (typeof ADDRESSED)[number]

/**
 * Where a storefront has the pages of a kind, below its own address, with `:slug`
 * for the address of an entry and `:handle` for the handle of a record of Medusa.
 */
export type Paths = Record<Addressed | RecordKind, string>

/** A place of a storefront that has a menu, such as its header. */
export type MenuPlace = {
  /** What a storefront asks for. */
  role: string
  /** What an editor sees. */
  name: string
}

/** Who gets an email about each message of a contact form. */
export type FormNotifications = {
  to: string
  /** For an email provider that needs the name of a template. */
  template: string
}

/** What holds for contact forms and their messages. */
export type FormOptions = {
  /** The most messages that one form takes in an hour. 0 for no limit. */
  maxPerHour: number
  /** After how many days a message is deleted. `null` for never. */
  keepDays: number | null
  /** `null` when nobody gets an email. */
  notifications: FormNotifications | null
}

export type PluginOptions = {
  /** The language that the originals are in. */
  defaultLocale: string | null
  /** Languages to add to Medusa's list. */
  extraLocales: ExtraLocale[]
  /** Without one, there is no preview. */
  storefronts: Storefront[]
  paths: Paths
  menus: MenuPlace[]
  forms: FormOptions
  /** Whether npm is asked for a newer version of the plugin. */
  updateCheck: boolean
}

const DEFAULT_PATHS: Paths = {
  page: "/:slug",
  post: "/blog/:slug",
  post_category: "/blog/categories/:slug",
  product: "/products/:handle",
  collection: "/collections/:handle",
  category: "/categories/:handle",
}

const DEFAULT_MENUS: MenuPlace[] = [
  { role: "header", name: "Header" },
  { role: "footer", name: "Footer" },
]

/** It is a part of an address, and of the role of a placement. */
const MENU_ROLE = /^[a-z][a-z0-9_-]{0,49}$/

const STOREFRONT_KEYS = [
  "name",
  "url",
  "sales_channel_ids",
  "preview_path",
  "product_path",
]

/** One or more parts, each after a slash, and none that is `.` or `..`. */
const PATH = /^(\/(?!\.{1,2}(\/|$))[^/?#\\\s]+)+\/?$/

/**
 * Checks the plugin's options from the store's Medusa config, and names the one
 * that is wrong. Medusa adds keys of its own to them, so others are ignored.
 * `registerStoreDefinitions` checks `blocks`, `contentTypes` and `disabledBlocks`,
 * which takes the store's modules too.
 */
export function parseOptions(
  options: Record<string, unknown> = {}
): PluginOptions {
  const extraLocales = options.extraLocales ?? []
  if (!Array.isArray(extraLocales)) {
    throw malformed("extraLocales", "a list of { code, name }")
  }
  const codes = new Set<string>()
  const paths = parsePaths(options.paths ?? {})
  return {
    defaultLocale:
      options.defaultLocale === undefined || options.defaultLocale === null
        ? null
        : parseCode(options.defaultLocale, "defaultLocale"),
    extraLocales: extraLocales.map((locale: unknown, index) => {
      const path = `extraLocales[${index}]`
      if (!isRecord(locale)) {
        throw malformed(path, "an object with a code and a name")
      }
      const code = parseCode(locale.code, `${path}.code`)
      if (codes.has(code)) {
        throw malformed(`${path}.code`, `there once, but "${code}" is repeated`)
      }
      codes.add(code)
      return {
        code,
        name: parseName(locale.name, `${path}.name`, "the name of the language"),
      }
    }),
    storefronts: parseStorefronts(options.storefronts ?? [], paths),
    paths,
    menus: parseMenus(options.menus ?? DEFAULT_MENUS),
    forms: parseForms(options.forms ?? {}, options.formNotifications ?? null),
    updateCheck: parseUpdateCheck(options.updateCheck ?? true),
  }
}

/** A text such as "false", from a variable of the environment, would count as true. */
function parseUpdateCheck(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw malformed("updateCheck", "true or false")
  }
  return value
}

const FORM_KEYS = ["maxPerHour", "keepDays", "notifications"]

/** A hundred years. Far more than that is no date in the database any more. */
const MAX_KEEP_DAYS = 36_500

/** `oldNotifications` is the option `formNotifications`, the name until 0.4.0, which still works. */
function parseForms(value: unknown, oldNotifications: unknown): FormOptions {
  const path = "forms"
  if (!isRecord(value)) {
    throw malformed(path, `an object with ${FORM_KEYS.join(", ")}`)
  }
  const unknown = Object.keys(value).find(
    (key) => !FORM_KEYS.includes(key)
  )
  if (unknown !== undefined) {
    throw malformed(
      `${path}.${unknown}`,
      `left out: there are only ${FORM_KEYS.join(", ")}`
    )
  }
  const maxPerHour = value.maxPerHour ?? 60
  if (
    typeof maxPerHour !== "number" ||
    !Number.isSafeInteger(maxPerHour) ||
    maxPerHour < 0
  ) {
    throw malformed(`${path}.maxPerHour`, "a whole number, or 0 for no limit")
  }
  const keepDays = value.keepDays ?? null
  // Not 0, which could mean at once or never.
  if (
    keepDays !== null &&
    (typeof keepDays !== "number" ||
      !Number.isInteger(keepDays) ||
      keepDays < 1 ||
      keepDays > MAX_KEEP_DAYS)
  ) {
    throw malformed(
      `${path}.keepDays`,
      `a whole number of days from 1 to ${MAX_KEEP_DAYS}, or left out to keep messages`
    )
  }
  const notifications = value.notifications ?? null
  if (notifications !== null && oldNotifications !== null) {
    throw malformed(
      "formNotifications",
      `left out: it is the old name of ${path}.notifications, which is there too`
    )
  }
  return {
    maxPerHour,
    keepDays,
    notifications:
      notifications === null
        ? parseNotifications(oldNotifications, "formNotifications")
        : parseNotifications(notifications, `${path}.notifications`),
  }
}

function parseNotifications(
  value: unknown,
  path: string
): FormNotifications | null {
  if (value === null) {
    return null
  }
  if (!isRecord(value)) {
    throw malformed(path, "an object with an address as its to")
  }
  const unknown = Object.keys(value).find(
    (key) => key !== "to" && key !== "template"
  )
  if (unknown !== undefined) {
    throw malformed(`${path}.${unknown}`, "left out: there are only to, template")
  }
  if (typeof value.to !== "string" || !isEmail(value.to.trim())) {
    throw malformed(`${path}.to`, "one email address")
  }
  return {
    to: value.to.trim(),
    template: parseName(
      value.template ?? "storefront-studio-form-message",
      `${path}.template`,
      "the name of a template of the email provider"
    ),
  }
}

function parseMenus(menus: unknown): MenuPlace[] {
  if (!Array.isArray(menus)) {
    throw malformed("menus", "a list of { role, name }")
  }
  const roles = new Set<string>()
  return menus.map((menu: unknown, index) => {
    const path = `menus[${index}]`
    if (!isRecord(menu)) {
      throw malformed(path, "an object with a role and a name")
    }
    const { role, name, ...others } = menu
    const [unknown] = Object.keys(others)
    if (unknown !== undefined) {
      throw malformed(
        `${path}.${unknown}`,
        "left out: a menu has only role, name"
      )
    }
    if (typeof role !== "string" || !MENU_ROLE.test(role)) {
      throw malformed(
        `${path}.role`,
        'a short name of lower-case letters, digits, "-" and "_" that starts with a letter, such as "header"'
      )
    }
    if (roles.has(role)) {
      throw malformed(`${path}.role`, `there once, but "${role}" is repeated`)
    }
    roles.add(role)
    return { role, name: parseName(name, `${path}.name`, "the name of the place") }
  })
}

export function parsePaths(paths: unknown): Paths {
  if (!isRecord(paths)) {
    throw malformed("paths", "an object with a path for each kind of content")
  }
  const kinds = Object.keys(DEFAULT_PATHS)
  const unknown = Object.keys(paths).find((kind) => !kinds.includes(kind))
  if (unknown !== undefined) {
    throw malformed(
      `paths.${unknown}`,
      `left out: there are only ${kinds.join(", ")}`
    )
  }
  const parse = (kind: keyof Paths) =>
    parsePattern(
      paths[kind] ?? DEFAULT_PATHS[kind],
      `paths.${kind}`,
      ADDRESSED.some((type) => type === kind) ? ":slug" : ":handle",
      DEFAULT_PATHS[kind]
    )
  return {
    page: parse("page"),
    post: parse("post"),
    post_category: parse("post_category"),
    product: parse("product"),
    collection: parse("collection"),
    category: parse("category"),
  }
}

function parseStorefronts(storefronts: unknown, paths: Paths): Storefront[] {
  if (!Array.isArray(storefronts)) {
    throw malformed("storefronts", "a list of { name, url }")
  }
  return storefronts.map((storefront: unknown, index) => {
    const path = `storefronts[${index}]`
    if (!isRecord(storefront)) {
      throw malformed(path, "an object with a name and a url")
    }
    // A misspelt `sales_channel_ids` would mean all channels.
    const unknown = Object.keys(storefront).find(
      (key) => !STOREFRONT_KEYS.includes(key)
    )
    if (unknown !== undefined) {
      throw malformed(
        `${path}.${unknown}`,
        `left out: a storefront has only ${STOREFRONT_KEYS.join(", ")}`
      )
    }
    return {
      name: parseName(
        storefront.name,
        `${path}.name`,
        "the name of the storefront"
      ),
      url: parseUrl(storefront.url, `${path}.url`),
      sales_channel_ids: parseChannels(
        storefront.sales_channel_ids ?? null,
        `${path}.sales_channel_ids`
      ),
      preview_path: parsePath(
        storefront.preview_path ?? "/preview",
        `${path}.preview_path`
      ),
      page_path: paths.page,
      product_path: parsePattern(
        storefront.product_path ?? paths.product,
        `${path}.product_path`,
        ":handle",
        DEFAULT_PATHS.product
      ),
    }
  })
}

export function parseName(
  value: unknown,
  path: string,
  expected: string
): string {
  if (
    typeof value !== "string" ||
    value.trim() === "" ||
    !isStorableText(value)
  ) {
    throw malformed(path, expected)
  }
  return value.trim()
}

/** A page's address is added to it, so there can be nothing after its path. */
function parseUrl(value: unknown, path: string): string {
  const url =
    typeof value === "string" &&
    /^https?:\/\/[^?#]+$/i.test(value) &&
    URL.canParse(value)
      ? new URL(value)
      : null
  if (!url || url.username !== "" || url.password !== "") {
    throw malformed(
      path,
      "an address that starts with https:// or http://, without a query, hash or login"
    )
  }
  return url.origin + url.pathname.replace(/\/+$/, "")
}

function parseChannels(value: unknown, path: string): string[] | null {
  if (value === null) {
    return null
  }
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every((id) => typeof id === "string" && id.trim() !== "")
  ) {
    throw malformed(
      path,
      "a list of the ids of sales channels, or left out for all of them"
    )
  }
  return [...new Set<string>(value)]
}

function parsePath(value: unknown, path: string): string {
  if (typeof value !== "string" || !PATH.test(value)) {
    throw malformed(path, 'a path that starts with one slash, such as "/preview"')
  }
  return value
}

/**
 * Nothing but its one placeholder is filled in, so a link would have any other placeholder
 * in it as it is, also one in the form of a router: `[country]`, `{locale}`, `*`.
 */
export function parsePattern(
  value: unknown,
  path: string,
  placeholder: string,
  example: string
): string {
  const names =
    typeof value === "string" && PATH.test(value) && !/[[\]{}*<>]/.test(value)
      ? (value.match(/:\w+/g) ?? [])
      : []
  if (names.length === 0 || names.some((name) => name !== placeholder)) {
    throw malformed(
      path,
      `a path that starts with one slash and has "${placeholder}" as its only placeholder, such as "${example}"`
    )
  }
  return value as string
}

function parseCode(value: unknown, path: string): string {
  if (typeof value !== "string" || !isLocaleCode(value)) {
    throw malformed(path, 'a language code, such as "lv-LV"')
  }
  return normalizeLocale(value)
}

export function malformed(path: string, expected: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.INVALID_ARGUMENT,
    `The option "${path}" of ${PLUGIN_NAME} must be ${expected}.`
  )
}
