import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { contentTypes } from "../definitions"
import { isRecord } from "../definitions/is-record"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../modules/storefront-studio"
import { SCHEDULE_CHANGED } from "../modules/storefront-studio/errors"
import type { Due, Refusal } from "../modules/storefront-studio/schedule"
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

/**
 * Makes live what is due, and takes offline what has reached its end, also what was
 * due while no server ran. Two servers can run it at once: each change looks under
 * the entry's lock whether it is still to be done.
 */
export default async function runSchedule(
  container: MedusaContainer
): Promise<void> {
  const { starts } = await serviceOf(container).listDue()
  for (const due of starts) {
    await attempt(container, due, "start", () =>
      storefrontStudioPublishEntryWorkflow(container).run({
        input: {
          id: due.entry_id,
          scheduled_id: due.version_id,
          revision: due.revision,
          user_id: due.created_by,
          today: due.starts_on ?? due.due_at.slice(0, 10),
        },
      })
    )
  }
  // After the starts, because what went live late can have reached its end too.
  const { ends } = await serviceOf(container).listDue()
  for (const due of ends) {
    await attempt(container, due, "end", () =>
      storefrontStudioUnpublishEntryWorkflow(container).run({
        input: { id: due.entry_id, is_end: true },
      })
    )
  }
}

/** One that fails does not stop the others. */
async function attempt(
  container: MedusaContainer,
  due: Due,
  kind: Kind,
  change: () => Promise<unknown>
): Promise<void> {
  try {
    await change()
  } catch (error) {
    const { type, code, message, errors } = isRecord(error) ? error : {}
    if (code === SCHEDULE_CHANGED) {
      return
    }
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    const reason = typeof message === "string" ? message : String(error)
    const what = `The entry "${due.entry_id}" could not go ${kind === "start" ? "live" : "offline"} at its time`
    const isFailure = type === undefined || FAILURES.includes(type)
    if (
      isFailure &&
      Date.now() < new Date(due.due_at).getTime() + KEEP_TRYING
    ) {
      logger.error(`${what}, and is tried again in a minute: ${reason}`)
      return
    }
    logger.error(`${what}, and is not tried again: ${reason}`)
    try {
      await refuse(container, due, kind, {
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
  due: Due,
  kind: Kind,
  refusal: Refusal
): Promise<void> {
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
        title: kind === "start" ? "Not published" : "Still live",
        description: `"${name}" could not go ${kind === "start" ? "live" : "offline"} at its time. ${reasons.join(" ")}`,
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
