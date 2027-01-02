import { authorize } from "@medusajs/framework/http"
import type { PolicyAction } from "@medusajs/framework/types"
import { PolicyOperation } from "@medusajs/framework/utils"
import { CONTENT_RESOURCE } from "../../constants"

/**
 * Asks for a role's permissions on content, for all of them when there are several. Lets every admin through in a store
 * without Medusa's roles. Before the check of the query or the body, as in Medusa's
 * own routes: that reads which permissions were asked for.
 */
export const mayDoContent = (
  ...operations: ("read" | "create" | "update" | "delete")[]
) =>
  authorize(
    operations.map((operation) => ({
      // To add to the list of names that Medusa's type allows, the plugin would need
      // one more dependency, `@medusajs/types`.
      resource: CONTENT_RESOURCE as PolicyAction["resource"],
      operation: PolicyOperation[operation],
    }))
  )
