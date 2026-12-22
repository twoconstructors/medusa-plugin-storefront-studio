import { z } from "@medusajs/framework/zod"
import { pageQuery } from "../../../utils/page-query"

/** PostgreSQL cannot take a NUL. */
const searchText = z
  .string()
  .refine((text) => !text.includes("\0"), "This text cannot be searched for.")

export const AdminListEntries = z.object({
  type: searchText.optional(),
  /** Looked for in the draft's title and slug. */
  q: searchText.optional(),
  ...pageQuery,
})
export type AdminListEntries = z.infer<typeof AdminListEntries>

export const AdminListVersions = z.object(pageQuery)
export type AdminListVersions = z.infer<typeof AdminListVersions>

/** For a change that sends no content, such as a publish. */
export const AdminChangeRevision = z.object({ revision: z.number().int() })
export type AdminChangeRevision = z.infer<typeof AdminChangeRevision>

/*
 * The content is checked by the workflow, which reports every problem with its
 * path. Medusa makes a plain object schema strict, so an unknown key would get
 * an answer of its own here; behind a `transform` it stays loose.
 */

export const AdminCreateEntry = z
  .looseObject({ type: z.string() })
  .transform(({ type, ...content }) => ({ type, content }))
export type AdminCreateEntry = z.infer<typeof AdminCreateEntry>

export const AdminSaveDraft = z
  .looseObject({ revision: z.number().int() })
  .transform(({ revision, ...content }) => ({ revision, content }))
export type AdminSaveDraft = z.infer<typeof AdminSaveDraft>
