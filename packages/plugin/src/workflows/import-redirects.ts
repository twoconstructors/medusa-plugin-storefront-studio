import {
  createStep,
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  emitEventStep,
  notifyOnFailureStep,
  sendNotificationsStep,
} from "@medusajs/medusa/core-flows"
import type { ImportSummary } from "../modules/storefront-studio/domain/redirect-import"
import { RedirectEvents } from "./events"
import {
  importRedirectsStep,
  previewRedirectImportStep,
} from "./steps/import-redirects"
import { readRedirectFileStep } from "./steps/read-redirect-file"

export const IMPORT_REDIRECTS = "storefront-studio-import-redirects"
export const WAIT_FOR_REDIRECT_IMPORT = "wait-confirmation-redirect-import"

export type ImportRedirectsWorkflowInput = {
  filename: string
  /**
   * The text of a CSV file: the old address, the address that it leads to, and the name
   * or the id of a sales channel, or nothing for all. The first line can say so.
   */
  content: string
  /** Who gets the notification. */
  user_id: string | null
}

/** Until someone has read the summary, for an hour, as an import of products does. */
const waitForConfirmationStep = createStep(
  { name: WAIT_FOR_REDIRECT_IMPORT, async: true, timeout: 60 * 60 },
  async () => undefined
)

/**
 * Adds and changes redirects from a CSV file. It gives back what it would do, and waits
 * then for the step `WAIT_FOR_REDIRECT_IMPORT` to succeed. Lines with a mistake are left
 * out.
 */
export const storefrontStudioImportRedirectsWorkflow = createWorkflow(
  IMPORT_REDIRECTS,
  function (input: ImportRedirectsWorkflowInput) {
    const file = readRedirectFileStep(input.content)
    const preview = previewRedirectImportStep(file)
    waitForConfirmationStep()

    notifyOnFailureStep(
      transform(input, (input) => [
        notification(
          input,
          `The file ${input.filename} could not be imported. Nothing was changed.`
        ),
      ])
    )
    const done = importRedirectsStep(file)
    emitEventStep({
      eventName: RedirectEvents.CREATED,
      data: transform(done, ({ created }) => created.map(({ id }) => ({ id }))),
    })
    emitEventStep({
      eventName: RedirectEvents.UPDATED,
      data: transform(done, ({ updated }) => updated.map(({ id }) => ({ id }))),
    }).config({ name: "emit-updated-redirects" })
    sendNotificationsStep(
      transform({ input, done }, ({ input, done }) => [
        notification(input, `${input.filename}: ${textOf(done.summary)}`),
      ])
      // The redirects are there, also in a store without a place for notifications.
    ).config({ continueOnPermanentFailure: true })
    return new WorkflowResponse(
      // Without the second until it is done.
      transform({ preview, done }, ({ preview, done }) => ({
        preview,
        done: done?.summary,
      }))
    )
  }
)

/** As Medusa's own import of products tells of itself. */
const notification = (
  { user_id }: ImportRedirectsWorkflowInput,
  description: string
) => ({
  to: user_id ?? "",
  channel: "feed",
  template: "admin-ui",
  data: { title: "Redirect import", description },
})

const textOf = ({ created, updated, left_out }: ImportSummary): string =>
  `${created} added, ${updated} changed, ${left_out.length} left out.`
