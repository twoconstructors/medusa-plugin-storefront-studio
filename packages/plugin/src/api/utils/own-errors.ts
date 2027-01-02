import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { isRecord } from "../../definitions/is-record"
import {
  ENTRY_IN_USE,
  IMAGE_IN_USE,
  INVALID_CONTENT,
  INVALID_REDIRECTS,
  REVISION_CONFLICT,
  type EntryInUseError,
  type ImageInUseError,
  type InvalidContentError,
  type InvalidRedirectsError,
  type RevisionConflictError,
} from "../../modules/storefront-studio/domain/errors"
import { withRecordTitles } from "./record-titles"
import { findSavers } from "./saved-by"

/**
 * Runs a route's workflow and answers our own errors itself: Medusa's handler
 * drops their details and replaces the text of a conflict.
 */
export async function sendOwnErrors(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  run: () => Promise<void>
): Promise<void> {
  try {
    await run()
  } catch (error) {
    if (isInvalidContent(error)) {
      const { type, code, message, errors } = error
      res.status(400).json({ type, code, message, errors })
    } else if (isInvalidRedirects(error)) {
      const { type, code, message } = error
      // A route takes one redirect, so which one it is says nothing.
      const errors = error.errors.map(({ index: _, ...problem }) => problem)
      res.status(400).json({ type, code, message, errors })
    } else if (isRevisionConflict(error)) {
      const { type, code, message, revision, saved_at } = error
      const saverOf = await findSavers(req.scope, [error.saved_by])
      const saved_by = saverOf(error.saved_by)
      res
        .status(409)
        .json({ type, code, message, revision, saved_at, saved_by })
    } else if (isEntryInUse(error)) {
      const { type, code, message, placements } = error
      res.status(400).json({ type, code, message, placements })
    } else if (isImageInUse(error)) {
      const { type, code, message } = error
      const used_in = await withRecordTitles(req, error.used_in)
      res.status(400).json({ type, code, message, used_in })
    } else {
      throw error
    }
  }
}

const isEntryInUse = (error: unknown): error is EntryInUseError =>
  isRecord(error) && error.code === ENTRY_IN_USE

const isImageInUse = (error: unknown): error is ImageInUseError =>
  isRecord(error) && error.code === IMAGE_IN_USE

const isInvalidContent = (error: unknown): error is InvalidContentError =>
  isRecord(error) && error.code === INVALID_CONTENT

const isInvalidRedirects = (error: unknown): error is InvalidRedirectsError =>
  isRecord(error) && error.code === INVALID_REDIRECTS

const isRevisionConflict = (error: unknown): error is RevisionConflictError =>
  isRecord(error) && error.code === REVISION_CONFLICT
