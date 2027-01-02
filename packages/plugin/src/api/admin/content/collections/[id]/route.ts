import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { entryOf } from "../../records/record-entry"

/** A collection of Medusa, with a summary of its content. */
export async function GET(
  { params, scope }: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const id = params.id!
  const [collection] = await scope
    .resolve(Modules.PRODUCT)
    .listProductCollections(
      { id: [id] },
      { select: ["id", "title", "handle"], take: 1 }
    )
  if (!collection) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `There is no collection with the id ${id}.`
    )
  }
  const { title, handle } = collection
  res.json({
    collection: { id, title, handle, entry: await entryOf(scope, "collection", id) },
  })
}
