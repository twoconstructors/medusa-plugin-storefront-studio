import { z } from "@medusajs/framework/zod"

/** PostgreSQL cannot take a NUL. */
export const searchText = z
  .string()
  .refine((text) => !text.includes("\0"), "This text cannot be searched for.")

/** Each value makes the query more work. The same as the largest `limit`. */
const MAX_VALUES = 100

/**
 * A filter with one value or a list of them, which gives a list with each value
 * once. For a union of the two, Medusa would answer that a wrong value should
 * have been a list.
 */
export const oneOrSeveral = <Value>(
  value: z.ZodType<Value>,
  message: string
) =>
  z
    .union([z.string(), z.array(z.string())])
    .transform((given, context): Value[] => {
      const { success, data } = z.array(value).safeParse([given].flat())
      if (!success) {
        context.addIssue({ code: "custom", message })
        return z.NEVER
      }
      const values = [...new Set(data)]
      if (values.length > MAX_VALUES) {
        context.addIssue({
          code: "custom",
          message: `A filter takes at most ${MAX_VALUES} values.`,
        })
        return z.NEVER
      }
      return values
    })

/** A date without a time is its start in UTC. PostgreSQL has no year 0. */
const date = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })], {
    error:
      "A date is written as 2026-12-24, or with its time as 2026-12-24T10:00:00Z.",
  })
  .transform((text) => new Date(text))
  .refine(
    (value) => value.getUTCFullYear() > 0 && value.getUTCFullYear() < 10_000,
    "This date is out of range."
  )

/** A filter on a time, with the operators in Medusa's form. */
export const dateFilter = z.strictObject({
  $gte: date.optional(),
  $gt: date.optional(),
  $lte: date.optional(),
  $lt: date.optional(),
})
