import { z } from "@medusajs/framework/zod"

/** The part of a list that is asked for, the same on every route. */
export const pageQuery = {
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}
