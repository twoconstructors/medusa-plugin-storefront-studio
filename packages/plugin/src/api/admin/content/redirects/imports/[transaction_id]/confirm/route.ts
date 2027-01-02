import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { Modules, TransactionHandlerType } from "@medusajs/framework/utils"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  IMPORT_REDIRECTS,
  WAIT_FOR_REDIRECT_IMPORT,
} from "../../../../../../../workflows/import-redirects"

/** Imports the file that was sent before, and says what was done. */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { result } = await req.scope.resolve(Modules.WORKFLOW_ENGINE).setStepSuccess({
    idempotencyKey: {
      action: TransactionHandlerType.INVOKE,
      transactionId: req.params.transaction_id!,
      stepId: WAIT_FOR_REDIRECT_IMPORT,
      workflowId: IMPORT_REDIRECTS,
    },
    stepResponse: new StepResponse(true),
  })
  res.status(202).json({ summary: result.done })
}
