import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { contentTypes } from "../definitions"
import { isRecord } from "../definitions/is-record"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../modules/storefront-studio"
import { SCHEDULE_CHANGED } from "../modules/storefront-studio/domain/errors"
import type { Due, Refusal } from "../modules/storefront-studio/domain/schedule"
import { storefrontStudioPublishEntryWorkflow } from "../workflows/publish-entry"
import { storefrontStudioUnpublishEntryWorkflow } from "../workflows/unpublish-entry"

/**
 * How long something that fails, and is not refused, is tried again each minute:
 * long enough for a database that restarts.
 */
const KEEP_TRYING = 10 * 60 * 1000

/** The types of errors that are no answer to what was asked. */
const FAILURES: unknown[] = ["database_error", "unexpected_state"]

/** A notification has the first ones, and the editor all. */
const MAX_REASONS = 3

type Kind = "start" | "end"

const serviceOf = (container: MedusaContainer) =>
  container.resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

/** When each change that failed did so first. Only since the server started. */
const failures = new Map<string, number>()

type Change = Due & { kind: Kind }

// With the time, because a new time is a new try.
const keyOf = ({ kind, version_id, due_at }: Change) =>
  `${kind} ${version_id} ${due_at}`

/**
 * Makes live what is due, and takes offline what has reached its end, also what was
 * due while no server ran. Two servers can run it at once: each change looks under
 * the entry's lock whether it is still to be done.
 */
export default async function runSchedule(
  container: MedusaContainer
): Promise<void> {
  const tried = new Set<string>()
  for (;;) {
    // Each time again, because what went live late can have reached its end too.
    const { starts, ends } = await serviceOf(container).listDue()
    const changes = nextChanges(starts, ends, (change) =>
      tried.has(keyOf(change))
    )
    if (changes.length === 0) {
      return
    }
    for (const change of changes) {
      tried.add(keyOf(change))
      await attempt(container, change, () => make(container, change))
    }
  }
}

/**
 * What to do now, in the order of the times. At one time, what ends comes first: its
 * address can be that of what starts. An entry with both due only goes live, which
 * replaces what was to end. What goes live can have an end that is due as well, and
 * that can be for what starts after it, so nothing after the first start is returned.
 */
function nextChanges(
  starts: Due[],
  ends: Due[],
  isTried: (change: Change) => boolean
): Change[] {
  const left = starts
    .map((due): Change => ({ ...due, kind: "start" }))
    .filter((change) => !isTried(change))
  const replaced = new Set(left.map(({ entry_id }) => entry_id))
  const changes = ends
    .map((due): Change => ({ ...due, kind: "end" }))
    .filter((change) => !isTried(change) && !replaced.has(change.entry_id))
    .concat(left)
    // A stable sort, so an end stays before a start of the same time.
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))
  const first = changes.findIndex(({ kind }) => kind === "start")
  return first < 0 ? changes : changes.slice(0, first + 1)
}

async function make(container: MedusaContainer, due: Change): Promise<void> {
  if (due.kind === "end") {
    await storefrontStudioUnpublishEntryWorkflow(container).run({
      input: { id: due.entry_id, is_end: true },
    })
    return
  }
  await storefrontStudioPublishEntryWorkflow(container).run({
    input: {
      id: due.entry_id,
      scheduled_id: due.version_id,
      revision: due.revision,
      user_id: due.created_by,
      today: due.starts_on ?? due.due_at.slice(0, 10),
    },
  })
}

/** One that fails does not stop the others. */
async function attempt(
  container: MedusaContainer,
  due: Change,
  run: () => Promise<void>
): Promise<void> {
  const { kind } = due
  const key = keyOf(due)
  try {
    await run()
    failures.delete(key)
  } catch (error) {
    const { type, code, message, errors } = isRecord(error) ? error : {}
    if (code === SCHEDULE_CHANGED) {
      failures.delete(key)
      return
    }
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    const reason = typeof message === "string" ? message : String(error)
    const what = `The entry "${due.entry_id}" could not go ${kind === "start" ? "live" : "offline"} at its time`
    const isFailure = type === undefined || FAILURES.includes(type)
    const firstFailure = failures.get(key) ?? Date.now()
    if (isFailure && Date.now() < firstFailure + KEEP_TRYING) {
      failures.set(key, firstFailure)
      logger.error(`${what}, and is tried again in a minute: ${reason}`)
      return
    }
    failures.delete(key)
    logger.error(`${what}, and is not tried again: ${reason}`)
    try {
      await refuse(container, due, {
        refused_at: new Date().toISOString(),
        code: typeof code === "string" ? code : null,
        // The text of a failure is for the log: it can have a whole query in it.
        message: isFailure ? "Something failed. The server's log says what." : reason,
        errors: Array.isArray(errors) ? errors : [],
      })
    } catch (failure) {
      logger.error(
        `The reason why the entry "${due.entry_id}" was refused could not be stored: ${messageOf(failure)}`
      )
    }
  }
}

/** Keeps the reason, and tells the admin of it as Medusa does after an import. */
async function refuse(
  container: MedusaContainer,
  due: Change,
  refusal: Refusal
): Promise<void> {
  const { kind } = due
  const service = serviceOf(container)
  if (!(await service.refuseDue(due, refusal))) {
    return
  }
  const { type, draft } = await service.retrieveEntry(due.entry_id)
  const name = draft.title || contentTypes.get(type)?.label || type
  const messages =
    refusal.errors.length > 0
      ? refusal.errors.map(({ message }) => message)
      : [refusal.message]
  const reasons = [...new Set(messages)].slice(0, MAX_REASONS)
  try {
    await container.resolve(Modules.NOTIFICATION).createNotifications({
      to: due.created_by ?? "",
      channel: "feed",
      template: "admin-ui",
      data: {
        title: `“${name}” ${kind === "start" ? "was not published" : "is still live"}`,
        // Without the time, because nobody knows in which zone it is read.
        description: `It was scheduled, and could not go ${kind === "start" ? "live" : "offline"} at its time. ${reasons.join(" ")} Open it to change that, then ${kind === "start" ? "schedule it again" : "choose a new time"}.`,
      },
      resource_type: "storefront_studio_entry",
      resource_id: due.entry_id,
    })
  } catch (error) {
    // A store can be without the provider for the admin's own notifications.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(
        `The admin got no notification that the entry "${due.entry_id}" was refused: ${messageOf(error)}`
      )
  }
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const config = {
  name: "storefront-studio-schedule",
  schedule: "* * * * *",
}
