import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { RedirectEvents } from "./events"
import {
  checkRedirectChangesStep,
  type RedirectInput,
} from "./steps/check-redirects"
import { updateRedirectsStep } from "./steps/update-redirects"

export type UpdateRedirectsWorkflowInput = {
  /** What is left out stays. A new target or address takes the place of the old one. */
  redirects: ({ id: string } & Partial<RedirectInput>)[]
}

/** Changes redirects, all or none. */
export const storefrontStudioUpdateRedirectsWorkflow = createWorkflow(
  "storefront-studio-update-redirects",
  function (input: UpdateRedirectsWorkflowInput) {
    const redirects = updateRedirectsStep(
      checkRedirectChangesStep(input.redirects)
    )
    const data = transform(redirects, (updated) =>
      updated.map(({ id }) => ({ id }))
    )
    emitEventStep({ eventName: RedirectEvents.UPDATED, data })
    return new WorkflowResponse({ redirects })
  }
)
