import { isGranted } from "@medusajs/framework"
import {
  getActorPermissions,
  type AuthenticatedMedusaRequest,
  type MedusaNextFunction,
  type MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { Modules, PolicyOperation } from "@medusajs/framework/utils"
import type { RecordKind } from "../../definitions"

/** What Medusa's permissions call the records that entries describe. */
export const RECORD_RESOURCES = {
  product: "product",
  collection: "product_collection",
  category: "product_category",
} as const satisfies Record<RecordKind, string>

/**
 * Whether the role may read these records of Medusa, as Medusa's own routes ask,
 * for a part of an answer. The route has checked another permission before, and
 * Medusa keeps all of the role's on the request then, or it has `loadPermissions`.
 * Always in a store without roles.
 */
export function mayRead(
  { rbac_context }: Pick<AuthenticatedMedusaRequest, "rbac_context">,
  resource: (typeof RECORD_RESOURCES)[RecordKind] | "sales_channel"
): boolean {
  return (
    !MedusaModule.isInstalled(Modules.RBAC) ||
    isGranted(
      new Set(rbac_context?.permissions),
      resource,
      PolicyOperation.read
    )
  )
}

/** For a route that anyone may ask, but whose answer depends on `mayRead`. */
export async function loadPermissions(
  req: AuthenticatedMedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
): Promise<void> {
  if (MedusaModule.isInstalled(Modules.RBAC)) {
    const permissions = await getActorPermissions({
      authContext: req.auth_context,
      container: req.scope,
      scope: req.rbac_context?.scope,
    })
    req.rbac_context = { ...req.rbac_context, permissions: [...permissions] }
  }
  next()
}
