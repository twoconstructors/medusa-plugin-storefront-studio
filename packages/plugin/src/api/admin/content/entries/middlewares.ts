import {
  authorizeIfNecessary,
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { contentTypes, MAX_BODY_SIZE, recordKinds } from "../../../../definitions"
import { mayDoContent } from "../../../utils/may-do"
import { RECORD_RESOURCES } from "../../../utils/may-read"
import { noStore } from "../../../utils/no-store"
import {
  AdminChangeEnd,
  AdminChangeRevision,
  AdminCreateEntry,
  AdminCreatePreviewToken,
  AdminListEntries,
  AdminListVersions,
  AdminPublishEntry,
  AdminSaveDraft,
  AdminScheduleEntry,
} from "./validators"

/**
 * A save sends the whole draft. Medusa's own limit is 100 KB. Medusa reads the
 * body before it checks the login, so this limit is open to anyone.
 */
const bodyParser = { sizeLimit: MAX_BODY_SIZE }

/**
 * Asks for a role's permission to read what a new entry describes, like Medusa's own
 * routes: the first draft has Medusa's texts, also those of a product that is not
 * published or a category that is hidden. Needs the validated body.
 */
const mayReadRecord = recordKinds.map((kind) =>
  authorizeIfNecessary<AdminCreateEntry>(
    ({ validatedBody }) => contentTypes.get(validatedBody.type)?.record === kind,
    { resource: RECORD_RESOURCES[kind], operation: PolicyOperation.read }
  )
)

export const adminEntriesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/entries",
    middlewares: [
      mayDoContent("read"),
      validateAndTransformQuery(AdminListEntries, {}),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries",
    bodyParser,
    middlewares: [
      mayDoContent("create"),
      validateAndTransformBody(AdminCreateEntry),
      ...mayReadRecord,
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/entries/:id",
    middlewares: [mayDoContent("read")],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id",
    bodyParser,
    middlewares: [
      mayDoContent("update"),
      validateAndTransformBody(AdminSaveDraft),
    ],
  },
  {
    method: ["DELETE"],
    matcher: "/admin/content/entries/:id",
    middlewares: [mayDoContent("delete")],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/duplicate",
    middlewares: [mayDoContent("create")],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/publish",
    middlewares: [
      mayDoContent("update"),
      validateAndTransformBody(AdminPublishEntry),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/schedule",
    middlewares: [
      mayDoContent("update"),
      validateAndTransformBody(AdminScheduleEntry),
    ],
  },
  {
    method: ["DELETE"],
    matcher: "/admin/content/entries/:id/schedule",
    middlewares: [mayDoContent("update")],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/unpublish",
    middlewares: [mayDoContent("update")],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/end",
    middlewares: [
      mayDoContent("update"),
      validateAndTransformBody(AdminChangeEnd),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/preview-token",
    // It only shows the draft, and changes nothing.
    middlewares: [
      mayDoContent("read"),
      noStore,
      validateAndTransformBody(AdminCreatePreviewToken),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/entries/:id/versions",
    middlewares: [
      mayDoContent("read"),
      validateAndTransformQuery(AdminListVersions, {}),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/entries/:id/versions/:number",
    middlewares: [mayDoContent("read")],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id/versions/:number/restore",
    middlewares: [
      mayDoContent("update"),
      validateAndTransformBody(AdminChangeRevision),
    ],
  },
]
