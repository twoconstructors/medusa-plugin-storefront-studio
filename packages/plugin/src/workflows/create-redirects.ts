import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { RedirectEvents } from "./events"
import {
  checkRedirectsStep,
  type RedirectInput,
} from "./steps/check-redirects"
import { createRedirectsStep } from "./steps/create-redirects"

export type CreateRedirectsWorkflowInput = {
  redirects: RedirectInput[]
}

/** Adds redirects from old addresses, all or none. They count at once. */
export const storefrontStudioCreateRedirectsWorkflow = createWorkflow(
  "storefront-studio-create-redirects",
  function (input: CreateRedirectsWorkflowInput) {
    const redirects = createRedirectsStep(checkRedirectsStep(input.redirects))
    const data = transform(redirects, (created) =>
      created.map(({ id }) => ({ id }))
    )
    emitEventStep({ eventName: RedirectEvents.CREATED, data })
    return new WorkflowResponse({ redirects })
  }
)
