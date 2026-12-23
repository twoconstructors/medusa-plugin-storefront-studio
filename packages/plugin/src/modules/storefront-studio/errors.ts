import { MedusaError } from "@medusajs/framework/utils"
import type { ContentError } from "../../definitions"

export const INVALID_CONTENT = "invalid_content"
export const REVISION_CONFLICT = "revision_conflict"
/** An address leads to several entries until one channel is named. */
export const SALES_CHANNEL_REQUIRED = "sales_channel_required"

/*
 * A workflow turns an error it throws into a plain object with the same
 * properties, so a caller tells these apart by `code`, not with `instanceof`.
 */

/** The content of a draft was refused. Lists every problem. */
export class InvalidContentError extends MedusaError {
  readonly errors: ContentError[]

  constructor(errors: ContentError[]) {
    super(
      MedusaError.Types.INVALID_DATA,
      "The content has errors.",
      INVALID_CONTENT
    )
    this.errors = errors
  }
}

/** The draft was saved by someone else since the caller read it. */
export class RevisionConflictError extends MedusaError {
  /** The draft's current revision. */
  readonly revision: number
  readonly saved_at: string
  /** A user's id. */
  readonly saved_by: string | null

  constructor(
    current: {
      revision: number
      saved_at: string
      saved_by: string | null
    },
    refused: "saved" | "published" = "saved"
  ) {
    super(
      MedusaError.Types.CONFLICT,
      refused === "saved"
        ? "This was saved again after you opened it, so your change was not saved."
        : "This was saved again after you opened it, so it was not published.",
      REVISION_CONFLICT
    )
    this.revision = current.revision
    this.saved_at = current.saved_at
    this.saved_by = current.saved_by
  }
}
