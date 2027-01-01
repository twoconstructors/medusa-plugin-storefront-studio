import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { DescribedRecord } from "../../definitions"
import { isThere } from "./existing-records"

export function recordNotFound({ kind, id }: DescribedRecord): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    `There is no ${kind} with the id "${id}".`
  )
}

/**
 * Fails when what a new entry describes was deleted meanwhile, for after the entry
 * is stored: whoever deletes the entries of deleted records may have looked for
 * this one before that, and would not look again. `null` is for an entry that
 * describes none.
 */
export const checkRecordStep = createStep(
  "check-record",
  async (record: DescribedRecord | null, { container }) => {
    if (record !== null && !(await isThere(container, record))) {
      throw recordNotFound(record)
    }
    return new StepResponse(null)
  }
)
