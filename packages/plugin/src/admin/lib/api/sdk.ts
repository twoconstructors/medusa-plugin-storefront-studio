import Medusa, { FetchError } from "@medusajs/js-sdk"
import { isRecord } from "../../../definitions/is-record"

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

/** How long a request may take that is not an upload, in milliseconds. */
export const REQUEST_TIMEOUT = 60_000

/** A refused request, with all that the server said about it. */
export class DetailedError extends FetchError {
  // Medusa's own error has these from 2.24.0 only.
  readonly code: string | undefined
  readonly type: string | undefined

  constructor(
    readonly details: Record<string, unknown>,
    { status, statusText }: Pick<Response, "status" | "statusText">
  ) {
    const text = (key: string) =>
      typeof details[key] === "string" ? details[key] : undefined
    super(text("message") ?? statusText, statusText, status)
    this.code = text("code")
    this.type = text("type")
  }
}

/**
 * Sends a change, whose errors have a code and maybe details, such as the path of
 * each problem. Medusa's client drops the details, and before 2.24.0 the code too,
 * so a change goes without it, to the same address and with the same login.
 */
export const postWithDetails = <Answer>(
  path: string,
  body?: object,
  time?: number
): Promise<Answer> => sendWithDetails(path, { method: "POST", body, time })

/** The same for a delete. */
export const deleteWithDetails = <Answer = unknown>(
  path: string
): Promise<Answer> => sendWithDetails(path, { method: "DELETE" })

async function sendWithDetails<Answer>(
  path: string,
  {
    method,
    body,
    time = REQUEST_TIMEOUT,
  }: { method: "POST" | "DELETE"; body?: object; time?: number }
): Promise<Answer> {
  const headers = new Headers({
    "content-type": "application/json",
    accept: "application/json",
    ...(await loginHeaders()),
  })
  const response = await fetch(addressOf(path), {
    method,
    headers,
    credentials: AUTH_TYPE === "jwt" ? "omit" : "include",
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(time),
  })
  if (!response.ok) {
    throw new DetailedError(readJson(await response.text()) ?? {}, response)
  }
  return (await response.json()) as Answer
}

const addressOf = (path: string) => BACKEND_URL.replace(/\/$/, "") + path

/** Empty when the browser sends the login by itself, as a cookie. */
async function loginHeaders(): Promise<Record<string, string>> {
  const token = AUTH_TYPE === "jwt" ? await sdk.client.getToken() : null
  return token ? { authorization: `Bearer ${token}` } : {}
}

/**
 * How long an upload may stand still, in milliseconds, while it is sent and
 * while its answer is waited for. A slow connection can need any time in all.
 */
const UPLOAD_TIMEOUT = 60_000

/**
 * Sends a file and says how much of it is sent, from 0 to 1, which neither
 * Medusa's client nor `fetch` can do. Like `fetch`, it throws a `TypeError` when
 * there was no answer.
 */
export async function postFile<Answer>(
  path: string,
  file: File,
  {
    signal,
    onProgress,
  }: { signal: AbortSignal; onProgress: (sent: number) => void }
): Promise<Answer> {
  const headers = await loginHeaders()
  signal.throwIfAborted()
  const body = new FormData()
  body.append("file", file)

  return await new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    let timer: ReturnType<typeof setTimeout>
    const waitAgain = () => {
      clearTimeout(timer)
      timer = setTimeout(() => request.abort(), UPLOAD_TIMEOUT)
    }
    request.upload.onprogress = ({ loaded, total }) => {
      waitAgain()
      onProgress(loaded / total)
    }
    request.upload.onload = () => {
      waitAgain()
      onProgress(1)
    }
    request.onloadend = () => {
      clearTimeout(timer)
      const answer = readJson(request.responseText)
      if (request.status >= 200 && request.status < 300 && answer) {
        resolve(answer as Answer)
      } else if (request.status >= 400) {
        reject(new DetailedError(answer ?? {}, request))
      } else {
        reject(new TypeError("There was no answer to the upload."))
      }
    }
    signal.addEventListener("abort", () => request.abort())

    request.open("POST", addressOf(path))
    request.withCredentials = AUTH_TYPE !== "jwt"
    for (const [name, value] of Object.entries({
      accept: "application/json",
      ...headers,
    })) {
      request.setRequestHeader(name, value)
    }
    waitAgain()
    request.send(body)
  })
}

function readJson(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text)
    return isRecord(value) ? value : undefined
  } catch {
    return undefined
  }
}
