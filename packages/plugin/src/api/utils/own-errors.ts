import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isRecord } from "../../definitions/is-record"
import {
  INVALID_CONTENT,
  REVISION_CONFLICT,
  type InvalidContentError,
  type RevisionConflictError,
} from "../../modules/storefront-studio/errors"
import { findSavers } from "./saved-by"

/**
 * Runs a route's workflow and answers our two errors itself: Medusa's handler
 * drops their details and replaces the text of a conflict.
 */
export async function sendOwnErrors(
  req: MedusaRequest,
  res: MedusaResponse,
  run: () => Promise<void>
): Promise<void> {
  try {
    await run()
  } catch (error) {
    if (isInvalidContent(error)) {
      const { type, code, message, errors } = error
      res.status(400).json({ type, code, message, errors })
    } else if (isRevisionConflict(error)) {
      const { type, code, message, revision, saved_at } = error
      const saverOf = await findSavers(req.scope, [error.saved_by])
      const saved_by = saverOf(error.saved_by)
      res
        .status(409)
        .json({ type, code, message, revision, saved_at, saved_by })
    } else {
      throw error
    }
  }
}

const isInvalidContent = (error: unknown): error is InvalidContentError =>
  isRecord(error) && error.code === INVALID_CONTENT

const isRevisionConflict = (error: unknown): error is RevisionConflictError =>
  isRecord(error) && error.code === REVISION_CONFLICT
