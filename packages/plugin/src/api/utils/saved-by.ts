import type {
  AuthenticatedMedusaRequest,
  MedusaRequest,
} from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import type {
  DraftSummary,
  EntryWith,
  VersionSummary,
} from "../../modules/storefront-studio/domain/entries"
import type { Image } from "../../modules/storefront-studio/domain/images"

export type SavedBy = { id: string; name: string } | null

/** The signed-in user. A secret API key also gets in, but it is not a person. */
export function userIdOf(req: AuthenticatedMedusaRequest): string | null {
  const { actor_id, actor_type } = req.auth_context
  return actor_type === "user" ? actor_id : null
}

/** Finds the names of users. One that no longer exists gives `null`. */
export async function findSavers(
  scope: MedusaRequest["scope"],
  userIds: (string | null)[]
): Promise<(userId: string | null) => SavedBy> {
  const ids = [...new Set(userIds.filter((id) => id !== null))]
  const users =
    ids.length > 0
      ? await scope
          .resolve(Modules.USER)
          .listUsers(
            { id: ids },
            { select: ["id", "first_name", "last_name", "email"] }
          )
      : []
  const savers = new Map(
    users.map((user) => [
      user.id,
      {
        id: user.id,
        name:
          [user.first_name, user.last_name].filter(Boolean).join(" ") ||
          user.email,
      },
    ])
  )
  return (userId) => (userId !== null && savers.get(userId)) || null
}

/** Versions as the admin routes return them, with who published each. */
export async function withPublishers<VersionForm extends VersionSummary>(
  scope: MedusaRequest["scope"],
  versions: VersionForm[]
) {
  const publisherOf = await findSavers(
    scope,
    versions.map(({ published_by }) => published_by)
  )
  return versions.map((version) => ({
    ...version,
    published_by: publisherOf(version.published_by),
  }))
}

/** An image that is read alone, as the admin routes return it. */
export async function withUploader<ImageForm extends Image>(
  scope: MedusaRequest["scope"],
  image: ImageForm
) {
  const uploaderOf = await findSavers(scope, [image.created_by])
  return { ...image, created_by: uploaderOf(image.created_by) }
}

/** Images as the admin routes return them, with who uploaded each. */
export async function withUploaders<ImageForm extends Image>(
  scope: MedusaRequest["scope"],
  images: ImageForm[]
) {
  const uploaderOf = await findSavers(
    scope,
    images.map(({ created_by }) => created_by)
  )
  return images.map((image) => ({
    ...image,
    created_by: uploaderOf(image.created_by),
  }))
}

/**
 * Entries as the admin routes return them, with who saved each draft, and who
 * scheduled what goes live later.
 */
export async function withSavers<DraftForm extends DraftSummary>(
  scope: MedusaRequest["scope"],
  entries: EntryWith<DraftForm>[]
) {
  const saverOf = await findSavers(
    scope,
    entries.flatMap(({ draft, scheduled }) => [
      draft.saved_by,
      scheduled?.scheduled_by ?? null,
    ])
  )
  return entries.map((entry) => ({
    ...entry,
    scheduled: entry.scheduled && {
      ...entry.scheduled,
      scheduled_by: saverOf(entry.scheduled.scheduled_by),
    },
    draft: { ...entry.draft, saved_by: saverOf(entry.draft.saved_by) },
  }))
}
