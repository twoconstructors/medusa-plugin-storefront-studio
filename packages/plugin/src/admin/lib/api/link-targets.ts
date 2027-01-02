import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { useEffect, useEffectEvent, useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../../definitions"
import { parseTarget, type TargetKind } from "../../../definitions/links"
import { QUERY_KEY } from "./entries"
import { kindKey } from "../link-kinds"
import { NAMED_FOR, REQUEST, REQUEST_TIMEOUT, type Listed } from "./products"
import { sdk } from "./sdk"
import { useTextsOf } from "../texts/type-texts"
import { asShown, usePageTitle } from "../texts/use-page-title"

/** What the content API tells of the target of a link. */
export type DescribedLink = {
  link: string
  kind: TargetKind
  /** Whether visitors can reach it, and if not, why. */
  status:
    | "available"
    | "not_live"
    | "not_published"
    | "no_channel"
    | "inactive"
    | "inactive_above"
    | "unknown"
    | "not_allowed"
  /** In the original. `null` when it cannot be told, and so is `url`. */
  name: string | null
  url: string | null
  /** Those outside which it cannot be reached. `null` without such a limit. */
  sales_channel_ids: string[] | null
  /** By the code of each language that the store has. */
  locales: Record<string, { name: string; url: string | null; is_enabled: boolean }>
}

export const toLink = (kind: TargetKind, id: string) => `${kind}:${id}`

const LINKS = "/admin/content/links"

/** The most that one request may name. */
const MAX_LINKS = 100

const nameKey = (link: string) => [QUERY_KEY, "link-name", link]

/** So that what is chosen from a list has its name at once, and one that is gone its last. */
export function rememberTargets(
  client: QueryClient,
  kind: TargetKind,
  listed: Listed[]
) {
  for (const { id, title } of listed) {
    client.setQueryData<string>(nameKey(toLink(kind, id)), title)
  }
}

async function readTargets(
  client: QueryClient,
  links: string[]
): Promise<DescribedLink[]> {
  const found: DescribedLink[] = []
  for (let start = 0; start < links.length; start += MAX_LINKS) {
    const answer = await sdk.client.fetch<{ links: DescribedLink[] }>(LINKS, {
      query: { link: links.slice(start, start + MAX_LINKS) },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    })
    found.push(...answer.links)
  }
  for (const { link, name } of found) {
    if (name !== null) {
      client.setQueryData<string>(nameKey(link), name)
    }
  }
  return found
}

/** The name that a link stands for where no text was given, as far as it is known. */
export const useKnownLinkName = () => {
  const client = useQueryClient()
  return (link: string): string => {
    const target = parseTarget(link)
    return target
      ? asShown(
          client.getQueryData<string>(nameKey(toLink(target.kind, target.id))) ??
            ""
        )
      : link
  }
}

/**
 * What these links lead to. One with an address of its own needs no request, and is
 * called by that address.
 */
export function useLinkTargets(
  links: string[],
  /** Why the server refused one of them, which is another object each time. */
  refusal?: ContentError
) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const known = [
    ...new Set(
      links.map((link) => link.trim()).filter((link) => parseTarget(link))
    ),
  ].sort()
  const { data, error, isPending, isFetching, refetch } = useQuery({
    ...REQUEST,
    queryKey: [QUERY_KEY, "links", known],
    queryFn: () => readTargets(client, known),
    enabled: known.length > 0,
    placeholderData: keepPreviousData,
    staleTime: NAMED_FOR,
  })
  const readAgain = useEffectEvent(() => {
    if (known.length > 0) {
      void refetch()
    }
  })
  useEffect(() => {
    // The server can know better, such as of a page that was deleted meanwhile.
    if (refusal) {
      readAgain()
    }
  }, [refusal])
  // TanStack Query forgets an error without data as soon as it tries again.
  const [lastError, setLastError] = useState(error)
  if (!isPending && lastError !== error) {
    setLastError(error)
  }
  const failure = known.length === 0 ? null : isPending ? lastError : error
  const find = (link: string) =>
    data?.find((one) => one.link === link.trim())
  const textsOf = useTextsOf()
  const pageTitle = usePageTitle()
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.editor.linkTarget.${key}`, values)

  return {
    /** Why they could not be loaded, also while that is tried again. */
    error: failure,
    isFetching,
    refetch,
    /** `undefined` for one with an address, and while it is not known. */
    find,
    /** What to call it, for a place that always needs a text. */
    textOf: (link: string): string => {
      const target = parseTarget(link)
      if (!target) {
        return link
      }
      const described = find(link)
      const title =
        described?.name ??
        client.getQueryData<string>(nameKey(toLink(target.kind, target.id)))
      const name = title === undefined ? undefined : pageTitle(title)
      if (described?.status === "unknown") {
        return name === undefined
          ? text(`gone.${kindKey(target.kind)}`, textsOf(target.kind))
          : text("goneNamed", { name })
      }
      return (
        name ??
        (failure || described
          ? text(`unnamed.${kindKey(target.kind)}`, textsOf(target.kind))
          : // It is there in a moment.
            "…")
      )
    },
    /** Why visitors do not get there, if that is so in every channel. */
    problemOf: (link: string): string | undefined => {
      const described = find(link)
      return !described || described.status === "available"
        ? undefined
        : text(`statuses.${described.status}`, {
            ...textsOf(described.kind),
            context: kindKey(described.kind),
          })
    },
  }
}

export type LinkTargets = ReturnType<typeof useLinkTargets>
