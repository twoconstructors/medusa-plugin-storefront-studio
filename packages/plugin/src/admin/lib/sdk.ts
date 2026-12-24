import Medusa, { FetchError } from "@medusajs/js-sdk"

// The store's admin build fills these in, from the store's own settings.
declare const __BACKEND_URL__: string | undefined
declare const __AUTH_TYPE__: "session" | "jwt" | undefined
declare const __JWT_TOKEN_STORAGE_KEY__: string | undefined

const BACKEND_URL = __BACKEND_URL__ ?? "/"
const AUTH_TYPE = __AUTH_TYPE__ ?? "session"

/** Signed in as the dashboard is, which keeps its client to itself. */
export const sdk = new Medusa({
  baseUrl: BACKEND_URL,
  auth: {
    type: AUTH_TYPE,
    jwtTokenStorageKey: __JWT_TOKEN_STORAGE_KEY__ || undefined,
  },
})

/** A refused request, with all that the server said about it. */
export class DetailedError extends FetchError {
  constructor(
    readonly details: Record<string, unknown>,
    { status, statusText }: Response
  ) {
    const text = (key: string) =>
      typeof details[key] === "string" ? details[key] : undefined
    super(
      text("message") ?? statusText,
      statusText,
      status,
      text("code"),
      text("type")
    )
  }
}

/**
 * Sends a change whose errors have details, such as the path of each problem.
 * Medusa's client keeps only an error's message, code and type, so this one
 * request goes without it, to the same address and with the same login.
 */
export async function postWithDetails<Answer>(
  path: string,
  body: object,
  signal?: AbortSignal
): Promise<Answer> {
  const headers = new Headers({
    "content-type": "application/json",
    accept: "application/json",
  })
  const token = AUTH_TYPE === "jwt" ? await sdk.client.getToken() : null
  if (token) {
    headers.set("authorization", `Bearer ${token}`)
  }
  const base = BACKEND_URL.replace(/\/$/, "")
  const response = await fetch(base + path, {
    method: "POST",
    headers,
    credentials: AUTH_TYPE === "jwt" ? "omit" : "include",
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok) {
    throw new DetailedError(await response.json().catch(() => ({})), response)
  }
  return await response.json()
}
