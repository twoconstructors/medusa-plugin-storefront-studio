import { z } from "@medusajs/framework/zod"

/** PostgreSQL cannot take a NUL. */
const searchText = z
  .string()
  .refine((text) => !text.includes("\0"), "This text cannot be searched for.")

export const AdminListEntries = z.object({
  type: searchText.optional(),
  /** Looked for in the draft's title and slug. */
  q: searchText.optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})
export type AdminListEntries = z.infer<typeof AdminListEntries>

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
