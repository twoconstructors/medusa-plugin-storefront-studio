import { MedusaModule } from "@medusajs/framework/modules-sdk"
import type { ExecArgs, PolicyAction } from "@medusajs/framework/types"
import {
  buildPolicies,
  defineFileConfig,
  Modules,
} from "@medusajs/framework/utils"
import { createRbacPoliciesWorkflow } from "@medusajs/medusa/core-flows"
import { CONTENT_RESOURCE } from "../constants"

/**
 * Adds the permissions on content to those that Medusa's roles can have. `db:migrate`
 * runs this once. It leaves out one that a store has made by itself.
 */
export default async function createContentPolicies({
  container,
}: Pick<ExecArgs, "container">): Promise<void> {
  const policies = buildPolicies({
    // As in `mayDoContent`.
    resource: CONTENT_RESOURCE as PolicyAction["resource"],
  })
  const known = await container
    .resolve(Modules.RBAC)
    .listRbacPolicies({ key: policies.map(({ key }) => key) })
  const missing = policies.filter(
    ({ key }) => !known.some((policy) => policy.key === key)
  )
  if (missing.length > 0) {
    await createRbacPoliciesWorkflow(container).run({
      input: { policies: missing },
    })
  }
}

// Then it does not count as done, and a store that gets roles later has the
// permissions after its next `db:migrate`.
defineFileConfig({
  isDisabled: () => !MedusaModule.isInstalled(Modules.RBAC),
})
