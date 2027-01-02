import type { Context } from "@medusajs/framework/types"
import { isStorableText } from "../../../definitions/storable-text"
import { TooManyMessagesError } from "../errors"
import {
  formMessageNotFound,
  toFormMessage,
  type FormMessage,
  type FormMessageFilters,
  type FormMessageOrder,
  type FormMessageRow,
  type NewFormMessage,
} from "../form-messages"
import type { Internals } from "./internals"
import {
  addDates,
  containing,
  inOneSnapshot,
  lockKeys,
  read,
  readPage_,
  selection,
  textArray,
  type Selection,
} from "./sql"

/* The messages of visitors. */

export async function addFormMessage(
  internals: Internals,
  input: NewFormMessage,
  sharedContext: Context
): Promise<string> {
  return await internals.inTransaction(
    (context) => addFormMessage_(internals, input, context),
    sharedContext
  )
}

async function addFormMessage_(
  internals: Internals,
  input: NewFormMessage,
  sharedContext: Context
): Promise<string> {
  await refuseTooManyMessages(
    input.block_id,
    internals.options.forms.maxPerHour,
    sharedContext
  )
  const { id } = await internals.formMessages.create(
    // In the form that a search looks for, as the visitor's texts are.
    { ...input, entry_title: input.entry_title.normalize("NFC") },
    sharedContext
  )
  return id
}

export async function listFormMessages(
  internals: Internals,
  filters: FormMessageFilters,
  page: { order: FormMessageOrder; offset: number; limit: number },
  sharedContext: Context
): Promise<{ form_messages: FormMessage[]; count: number }> {
  const { rows, count } = await internals.inTransaction(
    (context) =>
      readPage_<FormMessageRow>(
        internals,
        "m.*",
        formMessagesPassing(filters),
        { ...page, order: formMessagesSortedBy[page.order] },
        context
      ),
    inOneSnapshot(sharedContext)
  )
  return { form_messages: rows.map(toFormMessage), count }
}

export async function listFormMessageIds(
  internals: Internals,
  filters: FormMessageFilters,
  page: { order: FormMessageOrder; offset: number; limit: number },
  sharedContext: Context
): Promise<{ ids: string[]; count: number }> {
  const { rows, count } = await internals.inTransaction(
    (context) =>
      readPage_<{ id: string }>(
        internals,
        "m.id",
        formMessagesPassing(filters),
        { ...page, order: formMessagesSortedBy[page.order] },
        context
      ),
    inOneSnapshot(sharedContext)
  )
  return { ids: rows.map(({ id }) => id), count }
}

export async function findFormMessage(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<FormMessage | undefined> {
  // PostgreSQL would fail on it, and no message can have it.
  if (!isStorableText(id)) {
    return undefined
  }
  const [row] = await read<FormMessageRow>(
    `select * from storefront_studio_form_submission
     where id = ? and deleted_at is null`,
    [id],
    sharedContext
  )
  return row && toFormMessage(row)
}

export async function deleteFormMessage(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<boolean> {
  return await internals.inTransaction(
    (context) => deleteFormMessage_(internals, id, context),
    sharedContext
  )
}

async function deleteFormMessage_(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<boolean> {
  const [found] = await lockFormMessages([id], sharedContext)
  if (!found) {
    return false
  }
  await internals.formMessages.delete(id, sharedContext)
  return true
}

export async function deleteFormMessages(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<string[]> {
  return await internals.inTransaction(
    (context) => deleteFormMessages_(internals, [...new Set(ids)], context),
    sharedContext
  )
}

async function deleteFormMessages_(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<string[]> {
  const found = new Set(await lockFormMessages(ids, sharedContext))
  const gone = ids.find((id) => !found.has(id))
  if (gone !== undefined) {
    throw formMessageNotFound(gone)
  }
  await internals.formMessages.delete(ids, sharedContext)
  return ids
}

export async function deleteOldFormMessages(
  internals: Internals,
  limit: number,
  sharedContext: Context
): Promise<number> {
  return await internals.inTransaction(
    (context) => deleteOldFormMessages_(internals, limit, context),
    sharedContext
  )
}

async function deleteOldFormMessages_(
  internals: Internals,
  limit: number,
  sharedContext: Context
): Promise<number> {
  const { keepDays } = internals.options.forms
  if (keepDays === null) {
    return 0
  }
  // Leaves out what someone else is deleting now, so nobody waits for anybody.
  const old = await read<{ id: string }>(
    `select id from storefront_studio_form_submission
     where deleted_at is null and created_at < now() - ? * interval '1 day'
     order by created_at, id limit ? for update skip locked`,
    [keepDays, limit],
    sharedContext
  )
  if (old.length > 0) {
    await internals.formMessages.delete(
      old.map(({ id }) => id),
      sharedContext
    )
  }
  return old.length
}

/**
 * The ids of those messages that are there. With a lock, so that of two deletes at once
 * only one finds a message, and in one order, so that they do not block each other.
 */
async function lockFormMessages(
  ids: string[],
  sharedContext: Context
): Promise<string[]> {
  // PostgreSQL would fail on the others, and no message can have them.
  const possible = ids.filter(isStorableText)
  const rows = await read<{ id: string }>(
    `select id from storefront_studio_form_submission
     where id = any(${textArray(possible)}) and deleted_at is null
     order by id for update`,
    possible,
    sharedContext
  )
  return rows.map(({ id }) => id)
}

const formMessagesSortedBy: Record<FormMessageOrder, string> = {
  name: "lower(m.name), m.id desc",
  "-name": "lower(m.name) desc, m.id desc",
  created_at: "m.created_at, m.id desc",
  "-created_at": "m.created_at desc, m.id desc",
}

/** The messages that pass the filters, each as `m`. */
function formMessagesPassing({
  q,
  entry_id,
  sales_channel_id,
  created_at,
}: FormMessageFilters): Selection {
  const conditions: string[] = []
  const values: string[] = []
  const add = (condition: string, ...itsValues: string[]) => {
    conditions.push(condition)
    values.push(...itsValues)
  }
  if (q) {
    // As the texts are stored.
    const pattern = containing(q.normalize("NFC"))
    const columns = ["name", "email", "message", "entry_title"]
    add(
      `(${columns.map((column) => `m.${column} ilike ?`).join(" or ")})`,
      ...columns.map(() => pattern)
    )
  }
  if (entry_id) {
    add(`m.entry_id = any(${textArray(entry_id)})`, ...entry_id)
  }
  if (sales_channel_id) {
    add(
      `m.sales_channel_id = any(${textArray(sales_channel_id)})`,
      ...sales_channel_id
    )
  }
  addDates("m.created_at", created_at, add)
  return selection("storefront_studio_form_submission m", conditions, values)
}

/** One message waits for the other, or many at once would all be let in. */
async function refuseTooManyMessages(
  blockId: string,
  maxPerHour: number,
  sharedContext: Context
): Promise<void> {
  if (maxPerHour === 0) {
    return
  }
  await lockKeys([`storefront_studio_form:${blockId}`], sharedContext)
  const [{ count }] = await read<{ count: string }>(
    `select count(*) as count from storefront_studio_form_submission
     where block_id = ? and deleted_at is null
       and created_at > now() - interval '1 hour'`,
    [blockId],
    sharedContext
  )
  if (Number(count) >= maxPerHour) {
    throw new TooManyMessagesError()
  }
}
