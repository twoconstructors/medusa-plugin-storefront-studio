import { MedusaError } from "@medusajs/framework/utils"
import type { ContentError } from "../../../definitions"
import type { ImageEntry } from "./images"
import type { PlacementSummary } from "./placements"

/** A placement needs the entry live, or in a channel that it would leave. */
export const ENTRY_IN_USE = "entry_in_use"
/** A draft names the image, or an entry that is live. */
export const IMAGE_IN_USE = "image_in_use"
export const INVALID_CONTENT = "invalid_content"
/** What a visitor filled in a form with was refused. */
export const INVALID_FORM = "invalid_form"
/** A contact form has taken as many messages as it may in an hour. */
export const TOO_MANY_MESSAGES = "too_many_messages"
/** A redirect was refused. */
export const INVALID_REDIRECTS = "invalid_redirects"
export const INVALID_PREVIEW_TOKEN = "invalid_preview_token"
export const REVISION_CONFLICT = "revision_conflict"
/** What was scheduled was changed, cancelled or done in the meantime. */
export const SCHEDULE_CHANGED = "schedule_changed"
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

export type FormError = {
  /** The name of the field. */
  path: string
  code:
    | "invalid_email"
    | "invalid_text"
    | "invalid_type"
    | "required"
    | "too_long"
    | "unknown_field"
  message: string
}

/** A visitor's message was refused. Lists every problem. */
export class InvalidFormError extends MedusaError {
  readonly errors: FormError[]

  constructor(errors: FormError[]) {
    super(
      MedusaError.Types.INVALID_DATA,
      "Some fields are not filled in as they have to be.",
      INVALID_FORM
    )
    this.errors = errors
  }
}

/** The form is at its limit, whoever sent the other messages. */
export class TooManyMessagesError extends MedusaError {
  constructor() {
    super(
      MedusaError.Types.NOT_ALLOWED,
      "This form has received too many messages. Try again later.",
      TOO_MANY_MESSAGES
    )
  }
}

export type RedirectError = {
  /** Which of the redirects that were sent, from 0. */
  index: number
  /** The name of the key. */
  path: "path" | "url" | "reference" | "reference_id" | "sales_channel_id"
  code:
    | "address_in_use"
    | "address_too_long"
    | "circle"
    | "homepage_address"
    | "invalid_address"
    | "required"
    | Extract<
        ContentError["code"],
        | "invalid_link"
        | "unknown_category"
        | "unknown_channel"
        | "unknown_collection"
        | "unknown_entry"
        | "unknown_page"
        | "unknown_product"
      >
  message: string
}

/** Redirects were refused, all that were sent. Lists every problem. */
export class InvalidRedirectsError extends MedusaError {
  readonly errors: RedirectError[]

  constructor(errors: RedirectError[]) {
    super(
      MedusaError.Types.INVALID_DATA,
      "The redirect has errors.",
      INVALID_REDIRECTS
    )
    this.errors = errors
  }
}

/** The entry cannot go offline while it has placements. Lists them. */
export class EntryInUseError extends MedusaError {
  readonly placements: PlacementSummary[]

  constructor(placements: PlacementSummary[]) {
    super(
      MedusaError.Types.NOT_ALLOWED,
      "This is in use. Choose another entry in its place first.",
      ENTRY_IN_USE
    )
    this.placements = placements
  }
}

/** Undoing the creation of an entry would delete what someone made of it since. */
export class EntryChangedError extends MedusaError {
  constructor() {
    super(
      MedusaError.Types.NOT_ALLOWED,
      "This was saved or published since it was created."
    )
  }
}

/** The image cannot be deleted while content uses it. Lists the entries. */
export class ImageInUseError extends MedusaError {
  readonly used_in: ImageEntry[]

  constructor(usedIn: ImageEntry[]) {
    super(
      MedusaError.Types.NOT_ALLOWED,
      "This image is in use. Take it out of the content that uses it first.",
      IMAGE_IN_USE
    )
    this.used_in = usedIn
  }
}

/** The change was for a schedule, or an end, that is not there any more. */
export class ScheduleChangedError extends MedusaError {
  constructor() {
    super(
      MedusaError.Types.NOT_ALLOWED,
      "What was scheduled has changed in the meantime.",
      SCHEDULE_CHANGED
    )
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
    refused: "saved" | "published" | "scheduled" = "saved"
  ) {
    super(
      MedusaError.Types.CONFLICT,
      refused === "saved"
        ? "This was saved again after you opened it, so your change was not saved."
        : `This was saved again after you opened it, so it was not ${refused}.`,
      REVISION_CONFLICT
    )
    this.revision = current.revision
    this.saved_at = current.saved_at
    this.saved_by = current.saved_by
  }
}
