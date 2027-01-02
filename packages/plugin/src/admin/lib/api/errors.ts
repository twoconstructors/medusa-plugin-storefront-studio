import { FetchError } from "@medusajs/js-sdk"

/**
 * Whether the server said no, so that the same request would fail again. Medusa's own
 * errors have a code from 2.24.0 only, and those of `postWithDetails` always.
 */
export const isRefusal = (
  error: unknown
): error is FetchError & { code?: string } =>
  error instanceof FetchError &&
  error.status !== undefined &&
  error.status < 500

/** Whether the user's role may not do it. Medusa's own text is for developers. */
export const isForbidden = (error: unknown): boolean =>
  isRefusal(error) && error.status === 403

/** Whether what was asked for does not exist, or not any more. */
export const isMissing = (error: unknown): boolean =>
  isRefusal(error) && error.status === 404
