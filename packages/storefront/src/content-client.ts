import type {
  CategoryEntry,
  CollectionEntry,
  Entry,
  EntryList,
  FieldValues,
  Menu,
  PageFields,
  PreviewEntry,
  ProductEntry,
  Redirect,
  SettingsEntry,
} from "./types.js"

/**
 * What a request can have besides its path: what `fetch` takes, and so also what
 * your framework adds to it, such as `next` for the cache of Next.js.
 */
export type StoreRequest = Omit<RequestInit, "body" | "headers" | "method"> & {
  query?: Record<string, string | number>
  headers?: Record<string, string>
}

/**
 * What asks Medusa. The `client` of Medusa's JS SDK is one. Any other takes a path
 * such as `/store/content/home`, gives back the JSON of the answer, and throws an
 * error with the `status` for an answer that is not OK.
 */
export type StoreClient = {
  fetch<Answer>(path: string, request?: StoreRequest): Promise<Answer>
}

export type ContentQuery = {
  /**
   * The code of a language that the store has, such as `lv-LV`. Without one, or
   * with `""`, the answer is in the original.
   */
  locale?: string | null
  /** For a publishable key with several sales channels: the one to answer for. */
  sales_channel_id?: string
}

export type ListQuery = ContentQuery & {
  /** At most 100. Without it, the plugin answers with 20. */
  limit?: number
  offset?: number
  /** Only for posts: the whole address of a category, in the same language. */
  category?: string
}

export type ContentClient = ReturnType<typeof createContentClient>

/**
 * Loads what `medusa-plugin-storefront-studio` has for visitors. Each function gives
 * back `null` for what is not there, and throws what the client does for any other
 * problem. `request` is for every request, such as its cache, which a preview does not get.
 */
export function createContentClient(client: StoreClient, request?: StoreRequest) {
  const ask = <Answer>(
    path: string,
    { locale, ...query }: ListQuery & { path?: string } = {},
    options = request
  ) =>
    client.fetch<Answer>(`/store/content/${path}`, {
      ...options,
      query: {
        ...options?.query,
        ...withoutEmpty({ ...query, locale: locale || undefined }),
      },
    })

  /** `null` for a `404`. */
  const find = <Answer>(...asked: Parameters<typeof ask>) =>
    ask<Answer>(...asked).catch((error: unknown) => {
      if (statusOf(error) === 404) {
        return null
      }
      throw error
    })

  const findEntry = async <Found>(path: string, query?: ContentQuery) =>
    (await find<{ entry: Found }>(path, query))?.entry ?? null

  return {
    /** The homepage, whatever its address is. */
    getHomepage: (query?: ContentQuery) =>
      findEntry<Entry<PageFields>>("home", query),

    /** The entry at an address, which can have slashes, such as `help/shipping`. */
    getEntry: <Fields = FieldValues>(
      type: string,
      slug: string,
      query?: ContentQuery
    ) =>
      findEntry<Entry<Fields>>(`entries/${part(type)}/${part(slug)}`, query),

    /** A part of the entries of a type, without their blocks. */
    listEntries: <Fields = FieldValues>(type: string, query?: ListQuery) =>
      find<EntryList<Fields>>(`entries/${part(type)}`, query),

    /** The rich description of a product of Medusa. */
    getProductContent: (productId: string, query?: ContentQuery) =>
      findEntry<ProductEntry>(`products/${part(productId)}`, query),

    getCollectionContent: (collectionId: string, query?: ContentQuery) =>
      findEntry<CollectionEntry>(`collections/${part(collectionId)}`, query),

    getCategoryContent: (categoryId: string, query?: ContentQuery) =>
      findEntry<CategoryEntry>(`categories/${part(categoryId)}`, query),

    /** What every page shares. */
    getSettings: (query?: ContentQuery) =>
      findEntry<SettingsEntry>("settings", query),

    /** The menu for a place, such as `header`. */
    getMenu: async (role: string, query?: ContentQuery) =>
      (await find<{ menu: Menu }>(`menus/${part(role)}`, query))?.menu ?? null,

    /**
     * Where a visitor goes on who opened an address at which there is nothing.
     * `path` is the whole address, with what is after the `?`.
     */
    getRedirect: async (path: string, query?: ContentQuery) =>
      (await find<{ redirect: Redirect }>("redirects", { ...query, path }))
        ?.redirect ?? null,

    /**
     * A draft or an earlier version, for the preview page. Never from a cache.
     * `"refused"` for a token that is wrong or too old, and `"missing"` for what
     * this storefront does not show.
     */
    getPreview: async <Previewed = PreviewEntry>(
      id: string,
      token: string,
      query?: ContentQuery
    ): Promise<Previewed | "refused" | "missing"> => {
      // `fetch` repeats a header that it cannot send in its error.
      if (!SENDABLE.test(token)) {
        return "refused"
      }
      try {
        const { entry } = await ask<{ entry: Previewed }>(
          `preview/${part(id)}`,
          query,
          {
            cache: "no-store",
            query: request?.query,
            headers: {
              ...request?.headers,
              "x-storefront-studio-preview-token": token,
            },
          }
        )
        return entry
      } catch (error) {
        const status = statusOf(error)
        if (status === 401) {
          return "refused"
        }
        if (status === 404) {
          return "missing"
        }
        throw error
      }
    },
  }
}

/** What a header can hold without a change. No token has anything else. */
const SENDABLE = /^[\x21-\x7e]*$/

const part = encodeURIComponent

const withoutEmpty = (query: Record<string, string | number | undefined>) =>
  Object.fromEntries(
    Object.entries(query).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, value]]
    )
  )

function statusOf(error: unknown): unknown {
  return typeof error === "object" && error !== null && "status" in error
    ? error.status
    : undefined
}
