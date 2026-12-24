import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

/**
 * Keeps an answer out of every cache, also when it is an error. Goes first on a
 * route, because a middleware after it can refuse the request.
 */
export function noStore(
  _req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): void {
  res.setHeader("Cache-Control", "no-store")
  next()
}
