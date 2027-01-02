import type { Context } from "@medusajs/framework/types"
import { generateEntityId, MedusaError } from "@medusajs/framework/utils"
import { isStorableText } from "../../../definitions/storable-text"
import { InvalidRedirectsError } from "../domain/errors"
import {
  findConflicts,
  ownAddress,
  pathsTo,
  pickRedirect,
  REDIRECT_ID_PREFIX,
  redirectNotFound,
  toRedirect,
  TYPED_ADDRESS,
  wholeAddress,
  type Address,
  type NewRedirect,
  type Redirect,
  type RedirectChange,
  type RedirectFilters,
  type RedirectOrder,
  type PreviousRedirect,
  type RedirectRow,
  type StoredRedirect,
} from "../domain/redirects"
import {
  planImport,
  summaryOf,
  type ImportedRedirect,
  type ImportPlan,
  type ImportSummary,
  type LeftOut,
} from "../domain/redirect-import"
import type { Internals } from "./internals"
import {
  containing,
  lockKeys,
  read,
  readPage_,
  selection,
  singleChannel,
  textArray,
  timeOf,
  type Page,
  type Selection,
} from "./sql"

/* Typed redirects. */

export async function listAndCountRedirects_(
  internals: Internals,
  filters: RedirectFilters,
  page: Page<RedirectOrder>,
  sharedContext: Context
): Promise<[rows: RedirectRow[], count: number]> {
  return await readPage_<RedirectRow>(
    internals,
    "r.*",
    redirectsPassing(filters),
    { ...page, order: redirectsSortedBy[page.order] },
    sharedContext
  )
}

export async function listAndCountRedirectIds_(
  internals: Internals,
  filters: RedirectFilters,
  page: Page<RedirectOrder>,
  sharedContext: Context
): Promise<[rows: { id: string }[], count: number]> {
  return await readPage_<{ id: string }>(
    internals,
    "r.id",
    redirectsPassing(filters),
    { ...page, order: redirectsSortedBy[page.order] },
    sharedContext
  )
}

export async function retrieveRedirect(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<Redirect> {
  const [row] = await readByIds([id], sharedContext)
  return toRedirect(row!)
}

export async function listChannelRedirectIds(
  internals: Internals,
  channelId: string,
  sharedContext: Context
): Promise<string[]> {
  const rows = await read<{ id: string }>(
    `select id from storefront_studio_redirect
     where sales_channel_id = ? and deleted_at is null`,
    [channelId],
    sharedContext
  )
  return rows.map(({ id }) => id)
}

export async function findRedirectFrom_(
  internals: Internals,
  address: Address,
  channelIds: string[],
  sharedContext: Context
): Promise<StoredRedirect | undefined> {
  const [channelId = null] = singleChannel(channelIds)
  const seen = new Map<string, StoredRedirect>()
  let next: Address | null = address
  while (next !== null) {
    const parameters: string[] = next.query.split("&")
    const redirects: StoredRedirect[] = await read<StoredRedirect>(
      // Old shops have thousands of pages at one path.
      `select ${redirectColumns} from storefront_studio_redirect
       where path = ? and deleted_at is null
         and string_to_array(query, '&') <@ ?::text[]`,
      [next.path, textArray(parameters)],
      sharedContext
    )
    const found = pickRedirect(redirects, next.query, channelId)
    if (!found) {
      break
    }
    if (seen.has(found.id)) {
      return undefined
    }
    seen.set(found.id, found)
    next = ownAddress(found.url, internals.options.storefronts, channelId)
  }
  const [first] = seen.values()
  return first
}

export async function createRedirects_(
  internals: Internals,
  input: NewRedirect[],
  sharedContext: Context
): Promise<RedirectRow[]> {
  await lockRedirects(sharedContext)
  const added = input.map((redirect) => ({
    id: generateEntityId(undefined, REDIRECT_ID_PREFIX),
    ...redirect,
  }))
  const before = await readInTheWay(internals, added, [], sharedContext)
  refuseConflicts_(internals, added, before)
  return await internals.redirects.create(added, sharedContext)
}

export async function updateRedirects_(
  internals: Internals,
  changes: RedirectChange[],
  sharedContext: Context
): Promise<{ rows: RedirectRow[]; previous: PreviousRedirect[] }> {
  await lockRedirects(sharedContext)
  if (new Set(changes.map(({ id }) => id)).size < changes.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A redirect can be changed only once at the same time."
    )
  }
  const previous = await readByIds(
    changes.map(({ id }) => id),
    sharedContext
  )
  const changed = previous.map((redirect, index) => ({
    ...redirect,
    ...changes[index],
  }))
  const before = await readInTheWay(internals, changed, previous, sharedContext)
  refuseConflicts_(internals, changed, before)
  const rows = await internals.redirects.update(
    changed.map((redirect) => ({ ...redirect, updated_at: new Date() })),
    sharedContext
  )
  return { rows, previous }
}

export async function previewRedirectImport_(
  internals: Internals,
  redirects: ImportedRedirect[],
  others: LeftOut[],
  sharedContext: Context
): Promise<ImportSummary> {
  const before = await readInTheWay(internals, redirects, [], sharedContext)
  return summaryOf(planImport_(internals, redirects, before), others)
}

export async function importRedirects_(
  internals: Internals,
  redirects: ImportedRedirect[],
  sharedContext: Context
): Promise<{
  plan: ImportPlan
  created: RedirectRow[]
  updated: RedirectRow[]
  previous: PreviousRedirect[]
}> {
  await lockRedirects(sharedContext)
  const before = await readInTheWay(internals, redirects, [], sharedContext)
  const plan = planImport_(internals, redirects, before)
  const changedIds = new Set(plan.updated.map(({ id }) => id))
  return {
    plan,
    created:
      plan.created.length > 0
        ? await internals.redirects.create(plan.created, sharedContext)
        : [],
    updated:
      plan.updated.length > 0
        ? await internals.redirects.update(
            plan.updated.map((row) => ({ ...row, updated_at: new Date() })),
            sharedContext
          )
        : [],
    previous: before.filter(({ id }) => changedIds.has(id)),
  }
}

function planImport_(
  internals: Internals,
  redirects: ImportedRedirect[],
  before: StoredRedirect[]
): ImportPlan {
  return planImport(redirects, before, internals.options.storefronts, () =>
    generateEntityId(undefined, REDIRECT_ID_PREFIX)
  )
}

export async function deleteRedirects_(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  await lockRedirects(sharedContext)
  const deleted = await readByIds([...new Set(ids)], sharedContext)
  await internals.redirects.delete(
    deleted.map(({ id }) => id),
    sharedContext
  )
  return deleted
}

export async function undoRedirectChange_(
  internals: Internals,
  { left, previous }: { left: Redirect[]; previous: PreviousRedirect[] },
  sharedContext: Context
): Promise<void> {
  await lockRedirects(sharedContext)
  const before = await readInTheWay(
    internals,
    previous,
    await findByIds(
      [...left, ...previous].map(({ id }) => id),
      sharedContext
    ),
    sharedContext
  )
  const nowById = new Map(before.map((redirect) => [redirect.id, redirect]))
  const leftById = new Map(left.map((redirect) => [redirect.id, redirect]))
  const isUntouched = (id: string) =>
    timeOf(nowById.get(id)?.updated_at) === timeOf(leftById.get(id)?.updated_at)

  const previousIds = new Set(previous.map(({ id }) => id))
  const added = new Set(
    left.flatMap(({ id }) =>
      !previousIds.has(id) && nowById.has(id) && isUntouched(id) ? [id] : []
    )
  )
  if (added.size > 0) {
    await internals.redirects.delete([...added], sharedContext)
  }

  const wanted = previous.filter(({ id }) => isUntouched(id))
  const others = before.filter(({ id }) => !added.has(id))
  const conflicts = new Map(
    findConflicts(wanted, others, internals.options.storefronts).map(
      (error) => [error.index, error.message]
    )
  )
  const putBack = wanted.filter((redirect, index) => {
    const problem = conflicts.get(index)
    if (problem !== undefined) {
      internals.logger.warn(
        `The redirect from "${wholeAddress(redirect)}" is not put back, although the change is undone. ${problem}`
      )
    }
    return problem === undefined
  })
  if (putBack.length > 0) {
    await internals.redirects.upsert(
      putBack.map(({ created_at, ...redirect }) => ({
        ...redirect,
        created_at: new Date(created_at),
        updated_at: new Date(),
      })),
      sharedContext
    )
  }
}

function refuseConflicts_(
  internals: Internals,
  changed: StoredRedirect[],
  before: StoredRedirect[]
): void {
  const errors = findConflicts(changed, before, internals.options.storefronts)
  if (errors.length > 0) {
    throw new InvalidRedirectsError(errors)
  }
}

const redirectsSortedBy: Record<RedirectOrder, string> = {
  path: "r.path, r.query, r.id",
  "-path": "r.path desc, r.query desc, r.id",
  created_at: "r.created_at, r.id",
  "-created_at": "r.created_at desc, r.id",
}

/** The redirects that pass the filters, each as `r`. */
function redirectsPassing({
  q,
  sales_channel_id,
  reference,
}: RedirectFilters): Selection {
  const conditions: string[] = []
  const values: string[] = []
  if (q) {
    // As the addresses are stored.
    const pattern = containing(q.normalize("NFC"))
    conditions.push(
      // 63 is "?", which would be taken for the place of a value.
      `(r.path || case r.query when '' then '' else chr(63) || r.query end ilike ?
        or r.url ilike ?)`
    )
    values.push(pattern, pattern)
  }
  if (sales_channel_id) {
    conditions.push(`r.sales_channel_id = any(?::text[])`)
    values.push(textArray(sales_channel_id))
  }
  if (reference) {
    conditions.push(
      `coalesce(r.reference, '${TYPED_ADDRESS}') = any(?::text[])`
    )
    values.push(textArray(reference))
  }
  return selection("storefront_studio_redirect r", conditions, values)
}

const redirectColumns =
  "id, path, query, reference, reference_id, url, sales_channel_id, created_at, updated_at"

/**
 * Makes others wait who are about to change any redirect: two that are saved at the
 * same time could make a circle together.
 */
async function lockRedirects(sharedContext: Context): Promise<void> {
  await lockKeys(["storefront_studio_redirects"], sharedContext)
}

/** Those with these ids, in their order. Fails when one is not there. */
async function readByIds(
  ids: string[],
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  const found = await findByIds(ids, sharedContext)
  const byId = new Map(found.map((redirect) => [redirect.id, redirect]))
  return ids.map((id) => {
    const redirect = byId.get(id)
    if (!redirect) {
      throw redirectNotFound(id)
    }
    return redirect
  })
}

async function findByIds(
  ids: string[],
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  return await read<PreviousRedirect>(
    `select ${redirectColumns} from storefront_studio_redirect
     where id = any(?::text[]) and deleted_at is null`,
    // PostgreSQL would fail on the others, and no redirect can have one.
    [textArray(ids.filter(isStorableText))],
    sharedContext
  )
}

/**
 * The redirects that these can meet, with the ones in `known`: those at their
 * addresses, and those on the way from each of them and from there on. No other one
 * can have the same address or close a circle with them.
 */
async function readInTheWay(
  internals: Internals,
  changed: (Address & Pick<StoredRedirect, "url">)[],
  known: PreviousRedirect[],
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  const { storefronts } = internals.options
  const found = new Map(known.map((redirect) => [redirect.id, redirect]))
  const asked = new Set<string>()
  let paths = [
    ...changed.map(({ path }) => path),
    ...[...changed, ...known].flatMap(({ url }) => pathsTo(url, storefronts)),
  ]
  while (paths.length > 0) {
    paths.forEach((path) => asked.add(path))
    const next = await read<PreviousRedirect>(
      `select ${redirectColumns} from storefront_studio_redirect
       where path = any(?::text[]) and deleted_at is null`,
      [textArray([...new Set(paths)])],
      sharedContext
    )
    next.forEach((redirect) => found.set(redirect.id, redirect))
    paths = next
      .flatMap(({ url }) => pathsTo(url, storefronts))
      .filter((path) => !asked.has(path))
  }
  return [...found.values()]
}
