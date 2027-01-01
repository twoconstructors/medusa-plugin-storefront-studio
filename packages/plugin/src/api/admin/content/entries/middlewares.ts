import {
  authorizeIfNecessary,
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { contentTypes, MAX_BODY_SIZE } from "../../../../definitions"
import { noStore } from "../../../utils/no-store"
import {
  AdminChangeRevision,
  AdminCreateEntry,
  AdminCreatePreviewToken,
  AdminListEntries,
  AdminListVersions,
  AdminPublishEntry,
  AdminSaveDraft,
} from "./validators"

/**
 * A save sends the whole draft. Medusa's own limit is 100 KB. Medusa reads the
 * body before it checks the login, so this limit is open to anyone.
 */
const bodyParser = { sizeLimit: MAX_BODY_SIZE }

/**
 * Asks for a role's permission to read products, like Medusa's own routes: the
 * first draft of a product's description has Medusa's texts, also those of a
 * product that is not published. Needs the validated body.
 */
const mayReadRecord = authorizeIfNecessary<AdminCreateEntry>(
  ({ validatedBody }) =>
    contentTypes.get(validatedBody.type)?.record !== undefined,
  { resource: "product", operation: PolicyOperation.read }
)

export const adminEntriesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/entries",
    middlewares: [validateAndTransformQuery(AdminListEntries, {})],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries",
    bodyParser,
    middlewares: [validateAndTransformBody(AdminCreateEntry), mayReadRecord],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id",
    bodyParser,
    middlewares: [validateAndTransformBody(AdminSaveDraft)],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/publish",
    middlewares: [validateAndTransformBody(AdminPublishEntry)],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/preview-token",
    middlewares: [noStore, validateAndTransformBody(AdminCreatePreviewToken)],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/entries/:id/versions",
    middlewares: [validateAndTransformQuery(AdminListVersions, {})],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/versions/:number/restore",
    middlewares: [validateAndTransformBody(AdminChangeRevision)],
  },
]
