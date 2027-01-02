import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { categoryStatus, describeCategories } from "../../../../utils/link-targets"
import { entryOf } from "../../records/record-entry"

/** A product category of Medusa, with a summary of its content. */
export async function GET(
  { params, scope }: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const id = params.id!
  const [described] = await describeCategories(scope, [id])
  const [category] = await scope
    .resolve(Modules.PRODUCT)
    .listProductCategories(
      { id: [id] },
      { select: ["id", "name", "handle", "description"], take: 1 }
    )
  if (!described || !category) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `There is no category with the id ${id}.`
    )
  }
  const { name, handle, description } = category
  res.json({
    category: {
      id,
      name,
      handle,
      description,
      // Whether visitors see it, in the words of the route that describes links.
      status: categoryStatus(described),
      entry: await entryOf(scope, "category", id),
    },
  })
}
