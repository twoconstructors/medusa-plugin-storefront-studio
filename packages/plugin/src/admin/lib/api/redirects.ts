import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { entryLink, parseTarget } from "../../../definitions/links"
import { isRecord } from "../../../definitions/is-record"
import { deleteBatch, findIds } from "./batch"
import { QUERY_KEY } from "./entries"
import type { DescribedLink } from "./link-targets"
import { REQUEST, REQUEST_TIMEOUT } from "./products"
import {
  deleteWithDetails,
  DetailedError,
  postFile,
  postWithDetails,
  sdk,
} from "./sdk"
import type { SalesChannel } from "./sales-channels"
import { isMissing, isRefusal } from "../texts/use-error-text"

/** What visitors see at an old address, so that nobody is sent on from there. */
export type HiddenBy = {
  type: string
  id: string
  title: string
  /** Those in which visitors see it, or `null` for all that the redirect is for. */
  sales_channel_ids: string[] | null
}

export type Redirect = {
  id: string
  /** The whole old address, with what is after the `?`. */
  path: string
  /** Either these two, or `url`. */
  reference: string | null
  reference_id: string | null
  url: string | null
  /** `null` for all. */
  sales_channel_id: string | null
  hidden_by: HiddenBy | null
}

/** What a form has of it, with what it leads to as the link of a field has it. */
export type RedirectValues = Pick<Redirect, "path" | "sales_channel_id"> & {
  link: string
}

const REDIRECTS = "/admin/content/redirects"
const IMPORTS = `${REDIRECTS}/imports`

const pathOf = (id: string) => `${REDIRECTS}/${encodeURIComponent(id)}`

const timeout = () => AbortSignal.timeout(REQUEST_TIMEOUT)

export const linkOfRedirect = ({
  reference,
  reference_id,
  url,
}: Pick<Redirect, "reference" | "reference_id" | "url">): string =>
  reference !== null && reference_id !== null
    ? entryLink(reference, reference_id)
    : (url ?? "")

/** While another page or other filters load, `data` is the list before them. */
export const useRedirects = (
  query: { offset: number; limit: number },
  { enabled }: { enabled: boolean }
) =>
  useQuery({
    ...REQUEST,
    queryKey: [QUERY_KEY, "redirects", query],
    queryFn: () =>
      sdk.client.fetch<{ redirects: Redirect[]; count: number }>(REDIRECTS, {
        query,
        signal: timeout(),
      }),
    placeholderData: keepPreviousData,
    enabled,
    // What is live at an address changes without a change of the redirect.
    staleTime: 0,
  })

const readRedirect = async (id: string): Promise<Redirect> => {
  const { redirect } = await sdk.client.fetch<{ redirect: Redirect }>(
    pathOf(id),
    { signal: timeout() }
  )
  return redirect
}

export const useRedirect = (id: string | undefined) =>
  useQuery({
    ...REQUEST,
    queryKey: [QUERY_KEY, "redirect", id],
    queryFn: () => readRedirect(id!),
    enabled: id !== undefined,
    staleTime: 0,
    gcTime: 0,
  })

const readAddress = (path: string, salesChannelId: string | null) =>
  sdk.client.fetch<{
    /** As a redirect has it. An address can be written in several ways. */
    path: string | null
    hidden_by: HiddenBy | null
  }>(`${REDIRECTS}/address`, {
    query: {
      path,
      ...(salesChannelId !== null && { sales_channel_id: salesChannelId }),
    },
    signal: timeout(),
  })

/** What visitors would see at an address that is typed, or does not say so yet. */
export const useHiddenBy = (path: string, salesChannelId: string | null) =>
  useQuery({
    ...REQUEST,
    queryKey: [QUERY_KEY, "redirect-address", path, salesChannelId],
    queryFn: async () => {
      return (await readAddress(path, salesChannelId)).hidden_by
    },
    enabled: path.startsWith("/"),
    staleTime: 0,
  }).data ?? null

const isSame = (redirect: Redirect, values: RedirectValues): boolean =>
  redirect.path === values.path &&
  redirect.sales_channel_id === values.sales_channel_id &&
  linkOfRedirect(redirect) === values.link

/**
 * Adds a redirect, or changes the one with the id. When the answer is lost, it looks
 * whether it is stored before it says that it failed.
 */
export async function saveRedirect(
  id: string | undefined,
  values: RedirectValues
): Promise<void> {
  const target = parseTarget(values.link)
  try {
    await postWithDetails(
      id === undefined ? REDIRECTS : pathOf(id),
      {
        path: values.path,
        reference: target?.kind ?? null,
        reference_id: target?.id ?? null,
        url: target ? null : values.link,
        sales_channel_id: values.sales_channel_id,
      },
      timeout()
    )
  } catch (error) {
    if (
      isRefusal(error) ||
      !(await isStored(id, values).catch(() => false))
    ) {
      throw error
    }
  }
}

async function isStored(
  id: string | undefined,
  typed: RedirectValues
): Promise<boolean> {
  const { path } = await readAddress(typed.path, null)
  if (path === null) {
    return false
  }
  const values = { ...typed, path }
  if (id !== undefined) {
    return isSame(await readRedirect(id), values)
  }
  const { redirects } = await sdk.client.fetch<{ redirects: Redirect[] }>(
    REDIRECTS,
    { query: { q: values.path, limit: 100 }, signal: timeout() }
  )
  return redirects.some((redirect) => isSame(redirect, values))
}

/** Deletes it for good. One that is gone already counts as deleted too. */
export async function deleteRedirect(id: string): Promise<void> {
  try {
    await deleteWithDetails(pathOf(id), timeout())
  } catch (error) {
    const isGone =
      isMissing(error) ||
      (!isRefusal(error) &&
        (await readRedirect(id).then(() => false, isMissing)))
    if (!isGone) {
      throw error
    }
  }
}

/** The ids of all that a list with this query finds, on any page. */
export const findRedirectIds = (query: object): Promise<string[]> =>
  findIds(REDIRECTS, "redirects", query)

/** Deletes them for good, all or none. */
export const deleteRedirects = (ids: string[]): Promise<void> =>
  deleteBatch(REDIRECTS, ids, readRedirect)

/** The fields of the form that a refusal is about. */
export type RedirectField = "address" | "target" | "channel"

const FIELDS: Record<string, RedirectField> = {
  path: "address",
  url: "target",
  reference: "target",
  reference_id: "target",
  sales_channel_id: "channel",
}

/** In our own words, by field. Empty when the server refused it for another reason. */
export function useRefusedFields() {
  const { t, i18n } = useTranslation()
  return (error: unknown): Partial<Record<RedirectField, string>> => {
    const problems =
      error instanceof DetailedError && Array.isArray(error.details.errors)
        ? error.details.errors.filter(isRecord)
        : []
    return Object.fromEntries(
      problems.flatMap(({ path, code, message }) => {
        const field = FIELDS[String(path)]
        const key = `storefrontStudio.redirects.refused.${
          field === "target" && String(code).startsWith("unknown_")
            ? "unknown_target"
            : String(code)
        }`
        return field
          ? [[field, i18n.exists(key) ? t(key) : String(message)]]
          : []
      })
    )
  }
}

/** Whether no visitor at all is sent on. */
export const isInAll = (
  { sales_channel_ids }: HiddenBy,
  channels: SalesChannel[] | undefined
): boolean =>
  sales_channel_ids === null ||
  (channels?.every(({ id }) => sales_channel_ids.includes(id)) ?? false)

export type RedirectStatus =
  | "active"
  | "live"
  | "liveInSome"
  | "offline"
  | "unknown"

/**
 * Whether visitors are sent on. `target` is what the redirect leads to, and missing when
 * that could not be told.
 */
export function statusOf(
  redirect: Redirect,
  target: DescribedLink | undefined,
  channels: SalesChannel[] | undefined
): RedirectStatus {
  const { hidden_by } = redirect
  if (hidden_by) {
    return isInAll(hidden_by, channels) ? "live" : "liveInSome"
  }
  if (redirect.reference === null) {
    return "active"
  }
  if (!target || target.status === "not_allowed") {
    return "unknown"
  }
  return isReached(target, redirect.sales_channel_id) ? "active" : "offline"
}

/** Whether visitors of the channel, or of any with `null`, can see what a link names. */
export const isReached = (
  { status, sales_channel_ids }: DescribedLink,
  salesChannelId: string | null
): boolean =>
  status === "available" &&
  (salesChannelId === null ||
    sales_channel_ids === null ||
    sales_channel_ids.includes(salesChannelId))

/** An address as people say it. */
export const withoutProtocol = (address: string): string =>
  address.replace(/^https?:\/\//i, "")

/** A line of a file that is not imported. */
export type LeftOut = {
  line: number
  path: string
  code: string
  with_line: number | null
}

export type ImportSummary = {
  created: number
  updated: number
  /** Those that are there already as the file has them. */
  unchanged: number
  left_out: LeftOut[]
}

/** A file that the server has read, and waits to import. */
export type CheckedFile = { transaction_id: string; summary: ImportSummary }

/** Sends a file, and gets what it would do. Nothing changes. */
export const checkRedirectFile = (
  file: File,
  signal: AbortSignal
): Promise<CheckedFile> =>
  postFile<CheckedFile>(IMPORTS, file, { signal, onProgress: () => undefined })

/** An import of a file with as many lines as it can have takes some seconds. */
const IMPORT_TIMEOUT = 5 * 60_000

/** Does what was told of the file, by now, and gives back what was done. */
export const importRedirects = async ({
  transaction_id,
}: CheckedFile): Promise<ImportSummary> => {
  const { summary } = await postWithDetails<{ summary: ImportSummary }>(
    `${IMPORTS}/${encodeURIComponent(transaction_id)}/confirm`,
    {},
    AbortSignal.timeout(IMPORT_TIMEOUT)
  )
  return summary
}
