import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  blockTypes,
  contentTypes,
  describeBlock,
  describeDefinition,
} from "../../../../definitions"

export async function GET(
  _req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  res.json({
    content_types: [...contentTypes.values()].map(describeDefinition),
    block_types: [...blockTypes.values()].map(describeBlock),
  })
}
