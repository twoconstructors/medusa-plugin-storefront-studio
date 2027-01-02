import type { Context } from "@medusajs/framework/types"
import { generateEntityId, MedusaError } from "@medusajs/framework/utils"
import { isStorableText } from "../../../definitions/storable-text"
import { InvalidRedirectsError } from "../errors"
import {
  findConflicts,
  ownAddress,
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
} from "../redirects"
import {
  planImport,
  summaryOf,
  type ImportedRedirect,
  type ImportPlan,
  type ImportSummary,
  type LeftOut,
} from "../redirect-import"
import type { Internals } from "./internals"
import {
  containing,
  inOneSnapshot,
  lockKeys,
  read,
  readPage_,
  selection,
  singleChannel,
  textArray,
  timeOf,
  type Selection,
} from "./sql"

/* Typed redirects. */

export async function listRedirects(
  internals: Internals,
  filters: RedirectFilters,
  page: { order: RedirectOrder; offset: number; limit: number },
  sharedContext: Context
): Promise<{ redirects: Redirect[]; count: number }> {
  const { rows, count } = await internals.inTransaction(
    (context) =>
      readPage_<RedirectRow>(
        internals,
        "r.*",
        redirectsPassing(filters),
        { ...page, order: redirectsSortedBy[page.order] },
        context
      ),
    inOneSnapshot(sharedContext)
  )
  return { redirects: rows.map(toRedirect), count }
}

export async function listRedirectIds(
  internals: Internals,
  filters: RedirectFilters,
  page: { order: RedirectOrder; offset: number; limit: number },
  sharedContext: Context
): Promise<{ ids: string[]; count: number }> {
  const { rows, count } = await internals.inTransaction(
    (context) =>
      readPage_<{ id: string }>(
        internals,
        "r.id",
        redirectsPassing(filters),
        { ...page, order: redirectsSortedBy[page.order] },
        context
      ),
    inOneSnapshot(sharedContext)
  )
  return { ids: rows.map(({ id }) => id), count }
}

export async function findRedirect(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<Redirect | undefined> {
  // PostgreSQL would fail on it, and no redirect can have it.
  if (!isStorableText(id)) {
    return undefined
  }
  const [row] = await read<RedirectRow>(
    `select * from storefront_studio_redirect
     where id = ? and deleted_at is null`,
    [id],
    sharedContext
  )
  return row && toRedirect(row)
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

export async function findRedirectFrom(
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
         and string_to_array(query, '&') <@ ${textArray(parameters)}`,
      [next.path, ...parameters],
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

export async function createRedirects(
  internals: Internals,
  input: NewRedirect[],
  sharedContext: Context
): Promise<Redirect[]> {
  const rows = await internals.inTransaction(
    (context) => createRedirects_(internals, input, context),
    sharedContext
  )
  // After the commit, which sets the times.
  return rows.map(toRedirect)
}

async function createRedirects_(
  internals: Internals,
  input: NewRedirect[],
  sharedContext: Context
): Promise<RedirectRow[]> {
  const before = await lockRedirects(sharedContext)
  const added = input.map((redirect) => ({
    id: generateEntityId(undefined, REDIRECT_ID_PREFIX),
    ...redirect,
  }))
  refuseConflicts_(internals, added, before)
  return await internals.redirects.create(added, sharedContext)
}

export async function updateRedirects(
  internals: Internals,
  changes: RedirectChange[],
  sharedContext: Context
): Promise<{ redirects: Redirect[]; previous: PreviousRedirect[] }> {
  const { rows, previous } = await internals.inTransaction(
    (context) => updateRedirects_(internals, changes, context),
    sharedContext
  )
  return { redirects: rows.map(toRedirect), previous }
}

async function updateRedirects_(
  internals: Internals,
  changes: RedirectChange[],
  sharedContext: Context
): Promise<{ rows: RedirectRow[]; previous: PreviousRedirect[] }> {
  const before = await lockRedirects(sharedContext)
  const byId = new Map(before.map((redirect) => [redirect.id, redirect]))
  if (new Set(changes.map(({ id }) => id)).size < changes.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A redirect can be changed only once at the same time."
    )
  }
  const previous = changes.map(({ id }) => {
    const redirect = byId.get(id)
    if (!redirect) {
      throw redirectNotFound(id)
    }
    return redirect
  })
  const changed = changes.map((change, index) => ({
    ...previous[index],
    ...change,
  }))
  refuseConflicts_(internals, changed, before)
  const rows = await internals.redirects.update(
    changed.map((redirect) => ({ ...redirect, updated_at: new Date() })),
    sharedContext
  )
  return { rows, previous }
}

export async function previewRedirectImport(
  internals: Internals,
  redirects: ImportedRedirect[],
  others: LeftOut[],
  sharedContext: Context
): Promise<ImportSummary> {
  const before = await readRedirects(sharedContext)
  return summaryOf(planImport_(internals, redirects, before), others)
}

export async function importRedirects(
  internals: Internals,
  redirects: ImportedRedirect[],
  others: LeftOut[],
  sharedContext: Context
): Promise<{
  summary: ImportSummary
  created: Redirect[]
  updated: Redirect[]
  previous: PreviousRedirect[]
}> {
  const { plan, created, updated, previous } = await internals.inTransaction(
    (context) => importRedirects_(internals, redirects, context),
    sharedContext
  )
  return {
    summary: summaryOf(plan, others),
    created: created.map(toRedirect),
    updated: updated.map(toRedirect),
    previous,
  }
}

async function importRedirects_(
  internals: Internals,
  redirects: ImportedRedirect[],
  sharedContext: Context
): Promise<{
  plan: ImportPlan
  created: RedirectRow[]
  updated: RedirectRow[]
  previous: PreviousRedirect[]
}> {
  const before = await lockRedirects(sharedContext)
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

export async function deleteRedirects(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  return await internals.inTransaction(
    (context) => deleteRedirects_(internals, ids, context),
    sharedContext
  )
}

async function deleteRedirects_(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  const before = await lockRedirects(sharedContext)
  const byId = new Map(before.map((redirect) => [redirect.id, redirect]))
  const deleted = [...new Set(ids)].map((id) => {
    const redirect = byId.get(id)
    if (!redirect) {
      throw redirectNotFound(id)
    }
    return redirect
  })
  await internals.redirects.delete(
    deleted.map(({ id }) => id),
    sharedContext
  )
  return deleted
}

export async function undoRedirectChange(
  internals: Internals,
  change: { left: Redirect[]; previous: PreviousRedirect[] },
  sharedContext: Context
): Promise<void> {
  await internals.inTransaction(
    (context) => undoRedirectChange_(internals, change, context),
    sharedContext
  )
}

async function undoRedirectChange_(
  internals: Internals,
  { left, previous }: { left: Redirect[]; previous: PreviousRedirect[] },
  sharedContext: Context
): Promise<void> {
  const before = await lockRedirects(sharedContext)
  const nowById = new Map(before.map((redirect) => [redirect.id, redirect]))
  const leftById = new Map(left.map((redirect) => [redirect.id, redirect]))
  const isUntouched = (id: string) =>
    timeOf(nowById.get(id)?.updated_at) === timeOf(leftById.get(id)?.updated_at)

  const previousIds = new Set(previous.map(({ id }) => id))
  const added = left.flatMap(({ id }) =>
    !previousIds.has(id) && nowById.has(id) && isUntouched(id) ? [id] : []
  )
  if (added.length > 0) {
    await internals.redirects.delete(added, sharedContext)
  }

  const wanted = previous.filter(({ id }) => isUntouched(id))
  const conflicts = new Map(
    findConflicts(wanted, before, internals.options.storefronts).map(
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
    conditions.push(`r.sales_channel_id = any(${textArray(sales_channel_id)})`)
    values.push(...sales_channel_id)
  }
  if (reference) {
    conditions.push(
      `coalesce(r.reference, '${TYPED_ADDRESS}') = any(${textArray(reference)})`
    )
    values.push(...reference)
  }
  return selection("storefront_studio_redirect r", conditions, values)
}

const redirectColumns =
  "id, path, query, reference, reference_id, url, sales_channel_id, created_at, updated_at"

/**
 * Makes others wait who are about to change any redirect, and returns all there are:
 * two that are saved at the same time could make a circle together.
 */
async function lockRedirects(
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  await lockKeys(["storefront_studio_redirects"], sharedContext)
  return await readRedirects(sharedContext)
}

async function readRedirects(
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  return await read<PreviousRedirect>(
    `select ${redirectColumns} from storefront_studio_redirect
     where deleted_at is null`,
    [],
    sharedContext
  )
}
