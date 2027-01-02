/**
 * What the API tests share: who asks, what they send, and what a test makes before
 * it starts. A file keeps only what is about its own subject.
 */
import type { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

export const ENTRIES = "/admin/content/entries"
export const PLACEMENTS = "/admin/content/placements"
export const DE = "de-DE"
export const FR = "fr-FR"

export type Row = Record<string, any>
/** Whoever asks: a user with a token, or a storefront with a publishable key. */
export type Config = { headers: Record<string, string> }
/** What Medusa's test runner hands to a file. */
export type Suite = Parameters<
  Parameters<typeof medusaIntegrationTestRunner>[0]["testSuite"]
>[0]

/** An error of axios cannot be sent from a worker, and would hide the test. */
export const answer = async (request: Promise<Row>): Promise<Row> =>
  await request.catch(({ response }) => response)

/** Waits for something that happens by itself, such as an event. */
export async function until(
  isDone: () => boolean | Promise<boolean>
): Promise<void> {
  for (let tries = 0; tries < 200; tries++) {
    if (await isDone()) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error("It did not happen")
}

/** The answer of the Store API for what visitors cannot see. */
export const NOT_LIVE = {
  status: 404,
  data: {
    type: "not_found",
    message: "There is no published content at this address.",
  },
}

/** The key of the lock on the address of a page. */
export const slugLock = (slug: string) => `storefront_studio_slug:page:${slug}`

/** What the editor makes of plain paragraphs. */
export const documentOf = (...paragraphs: string[]) => ({
  type: "doc",
  content: paragraphs.map((text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
})
/** The same, as it is stored. */
export const rich = (...paragraphs: string[]): string =>
  JSON.stringify(documentOf(...paragraphs))

/** What the Store API shows for an image of `addImage`. */
export const shownImage = (name: string, alt = "") => ({
  url: `https://files.example.com/${name}.png`,
  alt,
  width: 300,
  height: 200,
})

/** The path and the code of each problem that a refused change was answered with. */
export const problems = ({ status, data }: Row): string[] => {
  expect({ status, code: data.code }).toEqual({
    status: 400,
    code: "invalid_content",
  })
  return data.errors.map(({ path, code }: Row) => `${path} ${code}`)
}

type Table = {
  create(data: object[]): Promise<{ id: string }[]>
  create(data: object): Promise<{ id: string }>
  update(data: object): Promise<unknown>
}

/**
 * Medusa's services for the tables of the plugin, by the model's name without
 * `StorefrontStudio`. For what a test needs that no route makes: the service of the
 * plugin refuses the methods that Medusa generates for it.
 */
export const rowsOf = (service: object, model: string): Table =>
  (service as { __container__: Record<string, Table> }).__container__[
    `storefrontStudio${model}Service`
  ]!

/** The columns that every version has, for one without blocks. */
export const NO_IDS = { entry_ids: [], block_ids: [] }

/** What a test makes in Medusa and in the plugin, past the admin API. */
export function helpersOf({ api, dbConnection, getContainer }: Suite) {
  const service = () =>
    getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

  /** Every row of a table, by its full name. */
  const rows = async (table: string, order = "id"): Promise<Row[]> =>
    (await dbConnection.raw("select * from ?? order by ??", [table, order])).rows

  /** Waits until this many requests stand before a lock in the database. */
  const untilWaiting = async (count = 1): Promise<void> =>
    await until(async () => {
      const { rows: waiting } = await dbConnection.raw(
        `select count(*)::int as count from pg_stat_activity
         where datname = current_database() and wait_event_type = 'Lock'`
      )
      return waiting[0].count === count
    })

  return {
    service,
    products: () => getContainer().resolve(Modules.PRODUCT),
    /** Medusa's Translation Module. */
    medusa: () => getContainer().resolve(Modules.TRANSLATION),

    /** Makes a user of the admin, and gives back the headers for their requests. */
    signIn: async (
      first_name?: string,
      last_name?: string
    ): Promise<Config & { userId: string }> => {
      const email = `${(first_name ?? "anna").toLowerCase()}@example.com`
      const login = { email, password: "supersecret" }
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: login })
      const { result: user } = await createUserAccountWorkflow(
        getContainer()
      ).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email, first_name, last_name },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", login)
      return {
        headers: { authorization: `Bearer ${data.token}` },
        userId: user.id,
      }
    },
    /** Makes sales channels, and gives back their ids in the same order. */
    createChannels: async <Names extends string[]>(
      ...names: Names
    ): Promise<{ [Place in keyof Names]: string }> => {
      const { result } = await createSalesChannelsWorkflow(getContainer()).run({
        input: { salesChannelsData: names.map((name) => ({ name })) },
      })
      return names.map(
        (name) => result.find((made) => made.name === name)!.id
      ) as { [Place in keyof Names]: string }
    },
    /** The requests of a storefront whose key has these channels. */
    createStorefront: async (...channelIds: string[]): Promise<Config> => {
      const { result: keys } = await createApiKeysWorkflow(getContainer()).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      if (channelIds.length > 0) {
        await linkSalesChannelsToApiKeyWorkflow(getContainer()).run({
          input: { id: keys[0]!.id, add: channelIds },
        })
      }
      return { headers: { "x-publishable-api-key": keys[0]!.token } }
    },
    /** Chooses the store's languages. A new store has none. */
    setStoreLocales: async (...codes: string[]): Promise<void> => {
      const stores = getContainer().resolve(Modules.STORE)
      const { id } = (await stores.listStores())[0]!
      await stores.updateStores(id, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    },
    /** An image of the library, without a file. Gives back its id. */
    addImage: async (name = "photo.png", more: object = {}): Promise<string> => {
      const file = name.includes(".") ? name : `${name}.png`
      const { id } = await service().createImage({
        id: `sfimage_${name}`,
        file_id: `file_${name}`,
        url: `https://files.example.com/${file}`,
        name,
        type: "image/png",
        size: 70,
        width: 300,
        height: 200,
        created_by: null,
        ...more,
      })
      return id
    },

    /** Creates an entry with the workflow. */
    runCreate: async (
      content: object,
      entry: object = { type: "page" }
    ): Promise<Row> => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({ input: { content, user_id: null, ...entry } as never })
      return result.entry
    },
    /** Saves a draft with the workflow. */
    runSave: async (
      id: string,
      revision: number,
      content: object
    ): Promise<Row> => {
      const { result } = await storefrontStudioSaveDraftWorkflow(
        getContainer()
      ).run({ input: { id, revision, content, user_id: null } })
      return result.entry
    },
    /** Publishes with the workflow. */
    runPublish: async (id: string, revision = 1): Promise<Row> => {
      const { result } = await storefrontStudioPublishEntryWorkflow(
        getContainer()
      ).run({ input: { id, revision, user_id: null } })
      return result.entry
    },

    rows,
    /** Every row of one of the plugin's tables, by its name without the prefix. */
    contentRows: async (table: string, order?: string) =>
      await rows(`storefront_studio_${table}`, order),
    untilWaiting,
    /**
     * Holds the locks with these keys, starts the requests one by one, each when
     * those before it wait for a lock, and then lets them go. So all have started
     * before any can write, and the first in line goes first.
     */
    atOnce: async <T>(
      keys: string[],
      requests: (() => Promise<T>)[]
    ): Promise<T[]> => {
      const holder = await dbConnection.transaction()
      const started: Promise<T>[] = []
      try {
        for (const key of keys) {
          await holder.raw(
            "select pg_advisory_xact_lock(hashtextextended(?, 0))",
            [key]
          )
        }
        for (const request of requests) {
          started.push(request())
          await untilWaiting(started.length)
        }
      } finally {
        await holder.commit()
      }
      return await Promise.all(started)
    },
  }
}

/**
 * The requests of a user to the routes under `base`. The user is asked for with each
 * request, because a test signs in only when it starts. What only asks gives back
 * the whole answer, also of an error. What changes an entry has to succeed.
 */
export function requestsOf(
  { api }: Pick<Suite, "api">,
  user: () => Config,
  base = ENTRIES
) {
  const get = async (path: string, config: object = user()): Promise<Row> =>
    await answer(api.get(`${base}${path}`, config))
  const post = async (
    path: string,
    body: object = {},
    config: object = user()
  ): Promise<Row> => await answer(api.post(`${base}${path}`, body, config))

  /** A change that has to succeed. Gives back all that the answer has. */
  const send = async (path: string, body: object = {}): Promise<Row> => {
    const { status, data } = await post(path, body)
    expect({ path, status, errors: data.errors ?? data.message }).toEqual({
      path,
      status: 200,
      errors: undefined,
    })
    return data
  }
  /** The same. Gives back the entry. */
  const change = async (path: string, body: object = {}): Promise<Row> =>
    (await send(path, body)).entry

  const read = async (id: string): Promise<Row> =>
    (await get(`/${id}`)).data.entry
  const publish = async (
    id: string,
    revision = 1,
    more: object = {}
  ): Promise<Row> => await change(`/${id}/publish`, { revision, ...more })

  return {
    get,
    post,
    remove: async (path: string, config: object = user()): Promise<Row> =>
      await answer(api.delete(`${base}${path}`, config)),
    send,
    change,
    read,
    createPage: async (body: object = {}): Promise<Row> =>
      await change("", { type: "page", ...body }),
    save: async (id: string, revision: number, content: object): Promise<Row> =>
      await change(`/${id}`, { revision, ...content }),
    publish,
    /** Publishes the draft as an answer before gave it. */
    publishEntry: async ({ id, draft }: Row, more?: object): Promise<Row> =>
      await publish(id, draft.revision, more),
    /** Publishes the draft as it is stored now. */
    publishStored: async (id: string): Promise<Row> =>
      await publish(id, (await read(id)).draft.revision),
  }
}
