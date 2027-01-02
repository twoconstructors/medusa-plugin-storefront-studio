import { z } from "@medusajs/framework/zod"

/** The most rows that one request can delete: as many as one import can add. */
export const MAX_BATCH = 10_000

const MAX_LIMIT = 100

/** The part of a list that is asked for, the same on every route. */
export const pageQuery = {
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(20),
}

/** The same for a list that can also give the ids alone, and then many at once. */
export const pageOrIdsQuery = {
  ...pageQuery,
  fields: z.literal("id").optional(),
  limit: z.coerce.number().int().min(1).max(MAX_BATCH).default(20),
}

/** For a `refine` of a query with `pageOrIdsQuery`: a large page has only ids. */
export const fitsInPage = ({
  fields,
  limit,
}: {
  fields?: "id"
  limit: number
}): boolean => fields === "id" || limit <= MAX_LIMIT

export const TOO_MANY = {
  path: ["limit"],
  message: `The limit can be at most ${MAX_LIMIT}, or ${MAX_BATCH} with fields=id.`,
}
